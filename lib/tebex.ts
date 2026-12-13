import { isIP } from "node:net";
import { z } from "zod";
import {
  createEmptyBasket,
  EMPTY_BASKET_CURRENCY,
  MAX_CART_QUANTITY,
  type DiscountKind,
} from "@/lib/cart";
import { SERVER_HOST } from "@/lib/constants";
import { parseJsonObject, type JsonObject } from "@/lib/json";
import { basketSchema, categorySchema, moduleSchema } from "@/lib/schemas";
import type { Basket, MinecraftServerStatus, PackageQuote, Storefront } from "@/lib/types";
import { getCategorySlug } from "@/lib/utils";
import {
  isSafeHttpUrl,
  normalizeString,
  parsePositiveInteger,
  sameMinecraftUsername,
} from "@/lib/validation";

const TEBEX_API_BASE = "https://headless.tebex.io/api";
const MINECRAFT_STATUS_API_BASE = "https://api.mcstatus.io/v2/status/java";
const DEFAULT_SITE_ORIGIN = "http://localhost:3000";
const TEBEX_REQUEST_TIMEOUT_MS = 10_000;
const EXTERNAL_REQUEST_TIMEOUT_MS = 5_000;
const STOREFRONT_CACHE_TTL_MS = 60_000;

const tebexErrorDetailsSchema = z.looseObject({
  title: z.unknown().optional(),
  detail: z.unknown().optional(),
  message: z.unknown().optional(),
  error: z.unknown().optional(),
});
const categoriesResponseSchema = z
  .object({ data: categorySchema.array() })
  .transform(({ data }) => data);
const modulesEnvelopeSchema = z.object({ data: z.array(z.unknown()) });
const minecraftProfileSchema = z.object({ id: z.string().min(1) });
const authUrlSchema = z.object({ url: z.string() });
const minecraftStatusResponseSchema = z.looseObject({
  online: z.boolean().catch(false),
  players: z.unknown().optional(),
});
const minecraftPlayersSchema = z.looseObject({
  online: z.unknown().optional(),
  max: z.unknown().optional(),
});

type PackageAddPayload = {
  package_id: string;
  quantity: number;
  target_username_id?: string;
  target_username?: string;
};

type DiscountPayload = { coupon_code: string } | { card_number: string } | { creator_code: string };

type RemoveDiscountPayload =
  { coupon_code: string } | { card_number: string } | Record<string, never>;

const DISCOUNT_ENDPOINTS: Record<DiscountKind, string> = {
  coupon: "coupons",
  giftcard: "giftcards",
  creator: "creator-codes",
};

let storefrontCache: { data: Storefront; expiresAt: number } | null = null;
let storefrontRequest: Promise<Storefront> | null = null;

export class TebexError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "TebexError";
  }
}

export function clearStorefrontCache(): void {
  storefrontCache = null;
  storefrontRequest = null;
}

export function isMissingBasket(error: unknown): error is TebexError {
  return error instanceof TebexError && error.status === 404;
}

export function toUserFacingTebexError(error: unknown, fallback: string): Error {
  if (!(error instanceof TebexError)) {
    return error instanceof Error ? error : new Error(fallback);
  }

  if (error.status >= 400 && error.status < 500) {
    const stripped = error.message.replace(/^Tebex \d+:\s*/, "").trim();
    return new Error(stripped && stripped !== "Request failed" ? stripped : fallback);
  }

  return new Error(fallback);
}

function getTebexToken(): string {
  const token = process.env.TEBEX_PUBLIC_TOKEN?.trim();
  if (!token) {
    console.error("[tebex] Missing TEBEX_PUBLIC_TOKEN");
    throw new TebexError(500, "The store is not configured for payments.");
  }
  return token;
}

function sanitizeTebexPath(path: string): string {
  return path.replace(/^\/accounts\/[^/]+/, "/accounts/:token");
}

async function tebexFetch(path: string, init?: RequestInit): Promise<unknown> {
  const requestHeaders = new Headers(init?.headers);
  requestHeaders.set("Accept", "application/json");
  if (init?.body !== undefined && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }

  const method = (init?.method ?? "GET").toUpperCase();
  let response: Response;

  try {
    response = await fetch(`${TEBEX_API_BASE}${path}`, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(TEBEX_REQUEST_TIMEOUT_MS),
      headers: requestHeaders,
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    console.error("[tebex] Request failed", {
      endpoint: sanitizeTebexPath(path),
      method,
      reason: error instanceof Error ? error.message : "Unknown request error",
    });
    throw new TebexError(
      timedOut ? 504 : 503,
      timedOut
        ? "Tebex took too long to respond. Please try again."
        : "Tebex is temporarily unavailable. Please try again.",
    );
  }

  const body = await readResponseBody(response);

  if (!response.ok) {
    const details = getTebexErrorDetails(body);
    if (response.status !== 404) {
      console.warn("[tebex] API request rejected", {
        endpoint: sanitizeTebexPath(path),
        method,
        status: response.status,
        hasDetails: Boolean(details),
      });
    }
    throw new TebexError(
      response.status,
      `Tebex ${response.status}: ${details || "Request failed"}`,
    );
  }

  return body;
}

async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;

  try {
    const body: unknown = JSON.parse(text);
    return body;
  } catch {
    return text;
  }
}

function getTebexErrorDetails(body: unknown): string {
  const result = tebexErrorDetailsSchema.safeParse(body);
  if (!result.success) return "";

  return [result.data.title, result.data.detail, result.data.message, result.data.error]
    .map((value) => {
      if (typeof value === "string" && value.trim()) return value.trim();
      return typeof value === "number" ? String(value) : null;
    })
    .filter((value): value is string => value !== null)
    .join(": ");
}

function extractBasketPayload(body: unknown): JsonObject | null {
  const response = parseJsonObject(body);
  if (!response) return null;

  if (Object.hasOwn(response, "data")) {
    const data = parseJsonObject(response.data);
    if (!data) return null;

    const topLevelLinks = parseJsonObject(response.links);
    const nestedLinks = parseJsonObject(data.links);

    return {
      ...data,
      ...(topLevelLinks || nestedLinks
        ? {
            links: {
              ...(topLevelLinks ?? {}),
              ...(nestedLinks ?? {}),
            },
          }
        : {}),
    };
  }

  return response;
}

function normalizeBasketCoupon(value: unknown): unknown {
  const coupon = parseJsonObject(value);
  if (!coupon || coupon.coupon_code !== undefined) return value;
  if (typeof coupon.code !== "string") return value;

  return {
    ...coupon,
    coupon_code: coupon.code,
  };
}

function normalizeBasketGiftCard(value: unknown): unknown {
  const giftCard = parseJsonObject(value);
  if (!giftCard) return value;
  if (typeof giftCard.card_number !== "number" || !Number.isFinite(giftCard.card_number)) {
    return value;
  }

  return {
    ...giftCard,
    card_number: String(giftCard.card_number),
  };
}

function normalizeBasketPackage(value: unknown): unknown {
  const packageData = parseJsonObject(value);
  if (!packageData) return value;

  const normalized = {
    ...packageData,
    ...(packageData.image === undefined ? { image: null } : {}),
  };

  const inBasket = parseJsonObject(packageData.in_basket);
  if (!inBasket) return normalized;

  return {
    ...normalized,
    in_basket: {
      ...inBasket,
      ...(inBasket.gift_username_id === undefined ? { gift_username_id: null } : {}),
      ...(inBasket.gift_username === undefined ? { gift_username: null } : {}),
    },
  };
}

function normalizeBasketLinks(value: unknown): unknown {
  if (value === undefined || value === null) return {};

  // Tebex currently returns an empty array for links on a newly-created,
  // empty basket. Once a package is added, it returns the documented object.
  return Array.isArray(value) && value.length === 0 ? {} : value;
}

function normalizeBasketPayload(payload: JsonObject): JsonObject {
  const normalized: JsonObject = {
    ...payload,
    ...(typeof payload.id === "number" && Number.isFinite(payload.id)
      ? { id: String(payload.id) }
      : {}),
    ...(payload.complete_url === undefined ? { complete_url: null } : {}),
    ...(payload.username_id === undefined ? { username_id: null } : {}),
    ...(payload.username === undefined ? { username: null } : {}),
    ...(payload.email === undefined ? { email: null } : {}),
    ...(payload.packages === undefined ? { packages: [] } : {}),
    ...(payload.coupons === undefined ? { coupons: [] } : {}),
    ...(payload.giftcards === undefined ? { giftcards: [] } : {}),
    ...(payload.creator_code === undefined ? { creator_code: null } : {}),
    links: normalizeBasketLinks(payload.links),
  };

  return {
    ...normalized,
    ...(Array.isArray(normalized.packages)
      ? { packages: normalized.packages.map(normalizeBasketPackage) }
      : {}),
    ...(Array.isArray(normalized.coupons)
      ? { coupons: normalized.coupons.map(normalizeBasketCoupon) }
      : {}),
    ...(Array.isArray(normalized.giftcards)
      ? { giftcards: normalized.giftcards.map(normalizeBasketGiftCard) }
      : {}),
  };
}

function accountPath(path: string): string {
  return `/accounts/${encodeURIComponent(getTebexToken())}${path}`;
}

function basketPath(ident: string, path = ""): string {
  return `/baskets/${encodeURIComponent(ident)}${path}`;
}

function accountBasketPath(ident: string, path = ""): string {
  return accountPath(basketPath(ident, path));
}

function requireBasketIdent(basket: Basket): Basket {
  if (!basket.ident) {
    console.error("[tebex] Basket response did not include an identifier");
    throw new TebexError(502, "Tebex returned a basket without an identifier.");
  }

  return basket;
}

function resolveSiteOrigin(requestOrigin?: string): string {
  const configuredUrl =
    process.env.PUBLIC_SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  for (const candidate of [configuredUrl, requestOrigin]) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid origin candidate and fall back.
    }
  }

  return DEFAULT_SITE_ORIGIN;
}

export function parseBasketResponse(body: unknown, endpoint = "basket"): Basket {
  const payload = extractBasketPayload(body);
  const result = basketSchema.safeParse(payload ? normalizeBasketPayload(payload) : payload);
  if (!result.success) {
    console.error("[tebex] Invalid basket response", {
      endpoint,
      fields: result.error.issues.map((issue) => ({
        code: issue.code,
        path: issue.path.join("."),
      })),
      keys: payload ? Object.keys(payload) : [],
    });
    throw new TebexError(502, "Tebex returned an invalid basket.");
  }
  return result.data;
}

export async function getStorefront(): Promise<Storefront> {
  if (storefrontCache && storefrontCache.expiresAt > Date.now()) {
    return storefrontCache.data;
  }
  if (storefrontRequest) return storefrontRequest;

  const request = loadStorefront()
    .then((data) => {
      storefrontCache = { data, expiresAt: Date.now() + STOREFRONT_CACHE_TTL_MS };
      return data;
    })
    .finally(() => {
      storefrontRequest = null;
    });
  storefrontRequest = request;
  return request;
}

async function loadStorefront(): Promise<Storefront> {
  const [categoriesBody, sidebarBody] = await Promise.all([
    tebexFetch(accountPath("/categories?includePackages=1")),
    tebexFetch(accountPath("/sidebar")),
  ]);

  const categories = categoriesResponseSchema.safeParse(categoriesBody);
  const modulesEnvelope = modulesEnvelopeSchema.safeParse(sidebarBody);
  if (!categories.success || !modulesEnvelope.success) {
    throw new TebexError(502, "Tebex returned an invalid storefront.");
  }

  const modules = modulesEnvelope.data.data.flatMap((entry) => {
    const parsed = moduleSchema.safeParse(entry);
    if (!parsed.success) {
      console.warn("[tebex] Ignoring unsupported sidebar module", {
        issues: parsed.error.issues.map((issue) => issue.path.join(".")),
      });
      return [];
    }
    return [parsed.data];
  });

  const currency =
    categories.data.flatMap((category) => category.packages ?? [])[0]?.currency ??
    EMPTY_BASKET_CURRENCY;

  return {
    categories: categories.data,
    modules,
    currency,
  };
}

export async function getBasket(ident?: string | null): Promise<Basket> {
  const normalizedIdent = normalizeString(ident);
  if (!normalizedIdent) return createEmptyBasket();

  try {
    const result = await tebexFetch(accountBasketPath(normalizedIdent));
    const basket = parseBasketResponse(result, "get-basket");

    return basket.complete ? createEmptyBasket() : basket;
  } catch (error) {
    if (isMissingBasket(error)) return createEmptyBasket();
    throw error;
  }
}

interface BasketRequestContext {
  ipAddress: string | undefined;
  origin: string | undefined;
}

export async function createBasket(
  { ipAddress, origin }: BasketRequestContext,
  username?: string,
): Promise<Basket> {
  const privateKey = process.env.TEBEX_PRIVATE_KEY?.trim();
  if (!privateKey) {
    console.error("[tebex] Missing TEBEX_PRIVATE_KEY");
    throw new TebexError(500, "The store is not configured for payments.");
  }
  if (!ipAddress || !isIP(ipAddress)) {
    throw new TebexError(400, "Unable to determine your IP address for checkout.");
  }

  const siteOrigin = resolveSiteOrigin(origin);
  const normalizedUsername = normalizeString(username);
  const token = getTebexToken();
  const credentials = Buffer.from(`${token}:${privateKey}`, "utf8").toString("base64");

  const result = await tebexFetch(accountPath("/baskets"), {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}` },
    redirect: "error",
    body: JSON.stringify({
      complete_url: `${siteOrigin}/thank-you`,
      cancel_url: siteOrigin,
      complete_auto_redirect: true,
      ip_address: ipAddress,
      ...(normalizedUsername ? { username: normalizedUsername } : {}),
    }),
  });

  return requireBasketIdent(parseBasketResponse(result, "create-basket"));
}

async function getMinecraftUsernameId(username: string): Promise<string | null> {
  try {
    const response = await fetch(
      `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(username)}`,
      {
        signal: AbortSignal.timeout(EXTERNAL_REQUEST_TIMEOUT_MS),
        headers: { Accept: "application/json" },
      },
    );
    if (!response.ok) return null;

    const profile = minecraftProfileSchema.safeParse(await readResponseBody(response));
    return profile.success ? profile.data.id : null;
  } catch {
    return null;
  }
}

function validatePackageRequest(productId: number, quantity: number): void {
  if (parsePositiveInteger(productId) === null) {
    throw new TebexError(400, "packageId must be a positive integer.");
  }

  if (parsePositiveInteger(quantity, MAX_CART_QUANTITY) === null) {
    throw new TebexError(400, `quantity must be an integer between 1 and ${MAX_CART_QUANTITY}.`);
  }
}

async function createPackageAddPayload(
  productId: number,
  quantity: number,
  giftUsername?: string,
  useUsernameFallback = false,
): Promise<PackageAddPayload> {
  const payload: PackageAddPayload = {
    package_id: String(productId),
    quantity,
  };

  const normalizedGiftUsername = normalizeString(giftUsername);
  if (!normalizedGiftUsername) return payload;

  const targetUsernameId = useUsernameFallback
    ? null
    : await getMinecraftUsernameId(normalizedGiftUsername);
  if (targetUsernameId) {
    payload.target_username_id = targetUsernameId;
  } else {
    payload.target_username = normalizedGiftUsername;
  }

  return payload;
}

async function postPackageToBasket(
  basketIdent: string,
  productId: number,
  quantity: number,
  giftUsername?: string,
): Promise<unknown> {
  const initialPayload = await createPackageAddPayload(productId, quantity, giftUsername);

  try {
    return await tebexFetch(basketPath(basketIdent, "/packages"), {
      method: "POST",
      body: JSON.stringify(initialPayload),
    });
  } catch (error) {
    const canRetryWithUsername =
      Boolean(giftUsername) &&
      error instanceof TebexError &&
      error.status === 400 &&
      "target_username_id" in initialPayload;

    if (!canRetryWithUsername) throw error;

    return await tebexFetch(basketPath(basketIdent, "/packages"), {
      method: "POST",
      body: JSON.stringify(await createPackageAddPayload(productId, quantity, giftUsername, true)),
    });
  }
}

function isPackageUnavailable(error: unknown): boolean {
  return (
    error instanceof TebexError &&
    error.status === 400 &&
    /(?:isn['’]t|is not) purchasable/i.test(error.message)
  );
}

export async function getRankQuotes(
  username: string,
  context: BasketRequestContext,
): Promise<Record<number, PackageQuote>> {
  const { categories } = await getStorefront();
  const ranks = categories.find((category) => getCategorySlug(category) === "ranks");
  const rankPackages = ranks?.packages ?? [];
  if (rankPackages.length === 0) return {};

  const quotes: Record<number, PackageQuote> = {};

  await Promise.all(
    rankPackages.map(async ({ id }) => {
      try {
        // Each quote needs an empty basket so other items cannot affect its price.
        const basket = await createBasket(context, username);
        let response: unknown;
        try {
          response = await postPackageToBasket(basket.ident, id, 1);
        } catch (error) {
          if (!isPackageUnavailable(error)) throw error;
          quotes[id] = { available: false };
          return;
        }

        const quote = parseBasketResponse(response, "quote-package");
        const line = quote.packages.find((item) => item.id === id);
        if (line) {
          quotes[id] = {
            available: true,
            price: line.in_basket.price,
            total: quote.total_price,
            currency: quote.currency,
          };
        }
      } catch {
        // Leave the catalog price visible if Tebex cannot provide a quote.
      }
    }),
  );

  return quotes;
}

export function getPackagePurchaseError(error: unknown, isGift: boolean): Error {
  if (!isPackageUnavailable(error)) {
    return toUserFacingTebexError(error, "Unable to update your basket. Please try again.");
  }

  return new Error(
    isGift
      ? "This package is unavailable for that recipient. They may already own it or have reached its purchase limit."
      : "This package is unavailable for your Minecraft account. You may already own it or have reached its purchase limit.",
  );
}

export async function addPackage(
  context: BasketRequestContext,
  productId: number,
  quantity: number,
  username?: string,
  giftUsername?: string,
  ident?: string | null,
): Promise<Basket> {
  validatePackageRequest(productId, quantity);

  const normalizedUsername = normalizeString(username);
  const existingIdent = normalizeString(ident);
  const basket = existingIdent
    ? await getBasket(existingIdent)
    : await createBasket(context, normalizedUsername || undefined);

  const basketMatchesUsername = normalizedUsername
    ? Boolean(basket.username && sameMinecraftUsername(basket.username, normalizedUsername))
    : !basket.username;

  const activeBasket =
    basket.ident && basketMatchesUsername
      ? basket
      : await createBasket(context, normalizedUsername || undefined);

  try {
    const response = await postPackageToBasket(
      activeBasket.ident,
      productId,
      quantity,
      giftUsername,
    );
    return response
      ? parseBasketResponse(response, "add-package")
      : await getBasket(activeBasket.ident);
  } catch (error) {
    if (!isMissingBasket(error)) throw error;

    const freshBasket = await createBasket(context, normalizedUsername || undefined);
    const response = await postPackageToBasket(
      freshBasket.ident,
      productId,
      quantity,
      giftUsername,
    );
    return response
      ? parseBasketResponse(response, "add-package")
      : await getBasket(freshBasket.ident);
  }
}

export async function updatePackageQuantity(
  ident: string | null | undefined,
  productId: number,
  quantity: number,
): Promise<Basket> {
  validatePackageRequest(productId, quantity);

  const normalizedIdent = normalizeString(ident);
  if (!normalizedIdent) {
    throw new TebexError(404, "Your basket has expired. Please add items again.");
  }

  try {
    await tebexFetch(
      basketPath(normalizedIdent, `/packages/${encodeURIComponent(String(productId))}`),
      {
        method: "PUT",
        body: JSON.stringify({ quantity }),
      },
    );
    return await getBasket(normalizedIdent);
  } catch (error) {
    if (isMissingBasket(error)) {
      throw new TebexError(404, "Your basket has expired. Please add items again.");
    }
    throw error;
  }
}

export async function removePackage(
  ident: string | null | undefined,
  productId: number,
): Promise<Basket> {
  if (parsePositiveInteger(productId) === null) {
    throw new TebexError(400, "packageId must be a positive integer.");
  }

  const normalizedIdent = normalizeString(ident);
  if (!normalizedIdent) return createEmptyBasket();

  try {
    await tebexFetch(basketPath(normalizedIdent, "/packages/remove"), {
      method: "POST",
      body: JSON.stringify({ package_id: String(productId) }),
    });
    return await getBasket(normalizedIdent);
  } catch (error) {
    if (isMissingBasket(error)) return createEmptyBasket();
    throw error;
  }
}

function createDiscountPayload(kind: DiscountKind, code: string): DiscountPayload {
  switch (kind) {
    case "coupon":
      return { coupon_code: code };
    case "giftcard":
      return { card_number: code };
    case "creator":
      return { creator_code: code };
  }
}

function createRemoveDiscountPayload(kind: DiscountKind, code?: string): RemoveDiscountPayload {
  switch (kind) {
    case "coupon":
      return { coupon_code: normalizeString(code) };
    case "giftcard":
      return { card_number: normalizeString(code) };
    case "creator":
      return {};
  }
}

export async function applyDiscount(
  ident: string | null | undefined,
  kind: DiscountKind,
  code: string,
): Promise<Basket> {
  const normalizedIdent = normalizeString(ident);
  if (!normalizedIdent) throw new TebexError(400, "Your basket is empty.");

  const normalizedCode = normalizeString(code);
  if (!normalizedCode) throw new TebexError(400, "A discount code is required.");

  try {
    await tebexFetch(accountBasketPath(normalizedIdent, `/${DISCOUNT_ENDPOINTS[kind]}`), {
      method: "POST",
      body: JSON.stringify(createDiscountPayload(kind, normalizedCode)),
    });
    return await getBasket(normalizedIdent);
  } catch (error) {
    if (isMissingBasket(error)) {
      throw new TebexError(404, "Your basket has expired. Please add items again.");
    }
    throw error;
  }
}

export async function removeDiscount(
  ident: string | null | undefined,
  kind: DiscountKind,
  code?: string,
): Promise<Basket> {
  const normalizedIdent = normalizeString(ident);
  if (!normalizedIdent) return createEmptyBasket();

  const normalizedCode = normalizeString(code);
  if (kind !== "creator" && !normalizedCode) {
    throw new TebexError(400, "A discount code is required.");
  }

  try {
    await tebexFetch(accountBasketPath(normalizedIdent, `/${DISCOUNT_ENDPOINTS[kind]}/remove`), {
      method: "POST",
      body: JSON.stringify(createRemoveDiscountPayload(kind, normalizedCode)),
    });
    return await getBasket(normalizedIdent);
  } catch (error) {
    if (isMissingBasket(error)) return createEmptyBasket();
    throw error;
  }
}

export async function getBasketAuth(ident: string, origin?: string): Promise<string | null> {
  const normalizedIdent = normalizeString(ident);
  if (!normalizedIdent) throw new TebexError(400, "A basket is required for checkout.");

  const siteOrigin = resolveSiteOrigin(origin);
  const auth = await tebexFetch(
    accountBasketPath(normalizedIdent, `/auth?returnUrl=${encodeURIComponent(siteOrigin)}`),
  );
  const firstAuthUrl = authUrlSchema.safeParse(Array.isArray(auth) ? auth[0] : null);
  return firstAuthUrl.success && isSafeHttpUrl(firstAuthUrl.data.url)
    ? firstAuthUrl.data.url
    : null;
}

export async function getMinecraftServerStatus(
  hostname = SERVER_HOST,
): Promise<MinecraftServerStatus> {
  try {
    const response = await fetch(`${MINECRAFT_STATUS_API_BASE}/${encodeURIComponent(hostname)}`, {
      signal: AbortSignal.timeout(EXTERNAL_REQUEST_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error("Server status request failed");

    const data = minecraftStatusResponseSchema.safeParse(await readResponseBody(response));
    if (!data.success) throw new Error("Invalid server status response");

    const playersResult = minecraftPlayersSchema.safeParse(data.data.players);
    const players = playersResult.success ? playersResult.data : null;

    const maxPlayers = toOptionalNonNegativeNumber(players?.max);
    return {
      online: data.data.online,
      players: toNonNegativeNumber(players?.online),
      ...(maxPlayers === undefined ? {} : { max_players: maxPlayers }),
    };
  } catch {
    return { online: false, players: 0 };
  }
}

function toNonNegativeNumber(value: unknown): number {
  const number = toOptionalNonNegativeNumber(value);
  return number ?? 0;
}

function toOptionalNonNegativeNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}
