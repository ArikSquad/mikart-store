import { isIP } from "node:net";
import { createServerFn } from "@tanstack/react-start";
import {
  getCookie,
  getRequest,
  getRequestIP,
  setCookie,
  setResponseHeader,
} from "@tanstack/react-start/server";
import { z } from "zod";
import { createEmptyBasket, DISCOUNT_KINDS, MAX_CART_QUANTITY } from "@/lib/cart";
import { BASKET_COOKIE, USERNAME_COOKIE } from "@/lib/constants";
import {
  addPackage,
  applyDiscount,
  applyEstimatedBasketTax,
  getBasket,
  getBasketAuth,
  getMinecraftServerStatus,
  getPackagePurchaseError,
  getRankQuotes,
  getStorefront,
  isMissingBasket,
  removeDiscount,
  removePackage,
  toUserFacingTebexError,
  updatePackageQuantity,
} from "@/lib/tebex";
import {
  isMinecraftUsername,
  isSafeHttpUrl,
  MINECRAFT_USERNAME_PATTERN,
  normalizeString,
  sameMinecraftUsername,
} from "@/lib/validation";

const minecraftUsernameSchema = z
  .string()
  .trim()
  .regex(MINECRAFT_USERNAME_PATTERN, "Enter a valid Minecraft username.");
const packageIdSchema = z.number().int().positive();
const quantitySchema = z.number().int().min(1).max(MAX_CART_QUANTITY);

const addItemSchema = z.object({
  packageId: packageIdSchema,
  quantity: quantitySchema.default(1),
  username: minecraftUsernameSchema.nullable(),
  giftUsername: minecraftUsernameSchema.optional(),
});

const updateQuantitySchema = z.object({
  packageId: packageIdSchema,
  quantity: quantitySchema,
});

const removeItemSchema = z.object({ packageId: packageIdSchema });

const applyDiscountSchema = z.object({
  kind: z.enum(DISCOUNT_KINDS),
  code: z.string().trim().min(1, "A discount code is required.").max(128),
});

const removeDiscountSchema = z.object({
  kind: z.enum(DISCOUNT_KINDS),
  code: z.string().trim().max(128).optional(),
});

const checkoutSchema = z.object({ username: minecraftUsernameSchema });

const BASKET_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24;
const USERNAME_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function cookieOptions(maxAge: number, httpOnly: boolean) {
  return {
    httpOnly,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

function clearBasketCookie(): void {
  setCookie(BASKET_COOKIE, "", cookieOptions(0, true));
}

function getRequestOrigin(): string | undefined {
  try {
    return new URL(getRequest().url).origin;
  } catch {
    return undefined;
  }
}

function normalizeSingleIp(value: string | null | undefined): string | undefined {
  const first = value?.split(",", 1)[0]?.trim();
  if (!first) return undefined;

  const unwrapped = first.startsWith("::ffff:") ? first.slice(7) : first;
  if (isIP(unwrapped) === 4) return unwrapped;
  return isIP(first) !== 0 ? first : undefined;
}

function getShopperIpAddress(): string | undefined {
  if (process.env.VERCEL === "1") {
    const headers = getRequest().headers;
    return (
      normalizeSingleIp(headers.get("x-vercel-forwarded-for")) ??
      normalizeSingleIp(headers.get("x-real-ip")) ??
      normalizeSingleIp(getRequestIP({ xForwardedFor: true }))
    );
  }

  return normalizeSingleIp(getRequestIP());
}

function getBasketRequestContext() {
  return { ipAddress: getShopperIpAddress(), origin: getRequestOrigin() };
}

async function runCartMutation<T>(work: () => Promise<T>, fallbackMessage: string): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isMissingBasket(error)) {
      clearBasketCookie();
    }
    throw toUserFacingTebexError(error, fallbackMessage);
  }
}

export const getStorefrontServer = createServerFn({ method: "GET" }).handler(() => {
  setResponseHeader("Cache-Control", "private, no-store");
  return getStorefront(getShopperIpAddress());
});

export const getRankQuotesServer = createServerFn({ method: "POST" })
  .validator(minecraftUsernameSchema)
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return getRankQuotes(data, getBasketRequestContext());
  });

export const getServerStatusServer = createServerFn({ method: "GET" }).handler(() =>
  getMinecraftServerStatus(),
);

export const getCartServer = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const ident = normalizeString(getCookie(BASKET_COOKIE));
    if (!ident) return createEmptyBasket();

    const cart = await getBasket(ident);
    const username = normalizeString(getCookie(USERNAME_COOKIE));
    const usernameMismatch = Boolean(
      username && (!cart.username || !sameMinecraftUsername(cart.username, username)),
    );

    if (!cart.ident || usernameMismatch) {
      clearBasketCookie();
      return createEmptyBasket();
    }

    return await applyEstimatedBasketTax(cart, getShopperIpAddress());
  } catch (error) {
    console.error("[cart] getCartServer failed", {
      message: error instanceof Error ? error.message : "Unknown cart error",
      name: error instanceof Error ? error.name : "UnknownError",
    });
    throw toUserFacingTebexError(error, "Unable to load your basket. Please try again.");
  }
});

export const clearCartServer = createServerFn({ method: "POST" }).handler(() => {
  clearBasketCookie();
  return createEmptyBasket();
});

export const addCartItemServer = createServerFn({ method: "POST" })
  .validator(addItemSchema)
  .handler(async ({ data }) => {
    const username = data.username ?? normalizeString(getCookie(USERNAME_COOKIE));
    if (!isMinecraftUsername(username)) {
      throw new Error("Connect your Minecraft account first.");
    }

    const cart = await addPackage(
      getBasketRequestContext(),
      data.packageId,
      data.quantity,
      username,
      data.giftUsername,
      getCookie(BASKET_COOKIE),
    ).catch((error: unknown) => {
      throw getPackagePurchaseError(error, Boolean(data.giftUsername));
    });

    if (cart.ident) {
      setCookie(BASKET_COOKIE, cart.ident, cookieOptions(BASKET_COOKIE_MAX_AGE_SECONDS, true));
    }
    setCookie(USERNAME_COOKIE, username, cookieOptions(USERNAME_COOKIE_MAX_AGE_SECONDS, false));
    return await applyEstimatedBasketTax(cart, getShopperIpAddress());
  });

export const updateCartItemServer = createServerFn({ method: "POST" })
  .validator(updateQuantitySchema)
  .handler(({ data }) =>
    runCartMutation(async () => {
      const cart = await updatePackageQuantity(
        getCookie(BASKET_COOKIE),
        data.packageId,
        data.quantity,
      );
      if (!cart.ident) clearBasketCookie();
      return await applyEstimatedBasketTax(cart, getShopperIpAddress());
    }, "Unable to update quantity. Please try again."),
  );

export const removeCartItemServer = createServerFn({ method: "POST" })
  .validator(removeItemSchema)
  .handler(({ data }) =>
    runCartMutation(async () => {
      const cart = await removePackage(getCookie(BASKET_COOKIE), data.packageId);
      if (!cart.ident) clearBasketCookie();
      return await applyEstimatedBasketTax(cart, getShopperIpAddress());
    }, "Unable to remove this item. Please try again."),
  );

export const applyCartDiscountServer = createServerFn({ method: "POST" })
  .validator(applyDiscountSchema)
  .handler(({ data }) =>
    runCartMutation(async () => {
      const cart = await applyDiscount(getCookie(BASKET_COOKIE), data.kind, data.code);
      return await applyEstimatedBasketTax(cart, getShopperIpAddress());
    }, "Unable to apply that code. Please check it and try again."),
  );

export const removeCartDiscountServer = createServerFn({ method: "POST" })
  .validator(removeDiscountSchema)
  .handler(({ data }) =>
    runCartMutation(async () => {
      const cart = await removeDiscount(getCookie(BASKET_COOKIE), data.kind, data.code);
      if (!cart.ident) clearBasketCookie();
      return await applyEstimatedBasketTax(cart, getShopperIpAddress());
    }, "Unable to remove that code. Please try again."),
  );

export const checkoutCartServer = createServerFn({ method: "POST" })
  .validator(checkoutSchema)
  .handler(async ({ data }) => {
    const cart = await runCartMutation(
      () => getBasket(getCookie(BASKET_COOKIE)),
      "Checkout is currently unavailable. Please try again.",
    );
    if (!cart.ident || cart.packages.length === 0) {
      clearBasketCookie();
      throw new Error("Your basket is empty.");
    }
    if (cart.username && !sameMinecraftUsername(cart.username, data.username)) {
      throw new Error("This basket belongs to a different Minecraft account.");
    }
    if (!isSafeHttpUrl(cart.links.checkout)) {
      throw new Error("Checkout is currently unavailable.");
    }

    const authUrl = await runCartMutation(
      () => getBasketAuth(cart.ident, getRequestOrigin()),
      "Checkout is currently unavailable. Please try again.",
    );

    return {
      ident: cart.ident,
      checkout_url: cart.links.checkout,
      auth_url: authUrl,
    };
  });
