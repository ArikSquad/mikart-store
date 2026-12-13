import type { Basket, BasketPackage, Package, PackageQuote, UserLimit } from "@/lib/types";

export const MAX_CART_QUANTITY = 64;
export const EMPTY_BASKET_CURRENCY = "EUR";

export const DISCOUNT_KINDS = ["coupon", "giftcard", "creator"] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];

export type PackagePricing = {
  price: number;
  currency: string;
  total: number | undefined;
  regularPrice: number | undefined;
};

type QuantityLimitedItem = {
  disable_quantity?: boolean | undefined;
  user_limit?: UserLimit | undefined;
};

export function isDiscountKind(value: unknown): value is DiscountKind {
  return typeof value === "string" && DISCOUNT_KINDS.some((kind) => kind === value);
}

export function getMaxQuantity(item: QuantityLimitedItem): number {
  if (item.disable_quantity) return 1;

  const userLimit = getUserLimit(item.user_limit);
  return userLimit ? Math.min(userLimit, MAX_CART_QUANTITY) : MAX_CART_QUANTITY;
}

export function getUserLimit(value: UserLimit | undefined): number | undefined {
  const limit = typeof value === "number" ? value : value?.limit;
  return typeof limit === "number" && Number.isSafeInteger(limit) && limit > 0 ? limit : undefined;
}

export function getPackagePricing(
  product: Package,
  quote: PackageQuote | undefined,
  personalLine: BasketPackage | undefined,
  cartCurrency: string,
): PackagePricing {
  if (!personalLine && quote?.available) {
    return {
      price: quote.price,
      currency: quote.currency,
      total: quote.total,
      regularPrice:
        quote.currency === product.currency && quote.price < product.base_price
          ? product.base_price
          : undefined,
    };
  }

  const discountedCatalogPrice = Math.max(
    0,
    Number((product.base_price - product.discount).toFixed(2)),
  );
  const hasCatalogDiscount =
    Number.isFinite(product.discount) &&
    product.discount > 0 &&
    discountedCatalogPrice < product.base_price;

  const catalogPrice = hasCatalogDiscount ? discountedCatalogPrice : product.base_price;

  if (personalLine) {
    const price = personalLine.in_basket.price;
    const matchesQuote =
      quote?.available && quote.currency === cartCurrency && quote.price === price;
    const matchesCatalog = cartCurrency === product.currency && catalogPrice === price;
    return {
      price,
      currency: cartCurrency,
      total: matchesQuote ? quote.total : matchesCatalog ? product.total_price : undefined,
      regularPrice:
        cartCurrency === product.currency && personalLine.in_basket.price < product.base_price
          ? product.base_price
          : undefined,
    };
  }

  return {
    price: catalogPrice,
    currency: product.currency,
    total: product.total_price,
    regularPrice: hasCatalogDiscount ? product.base_price : undefined,
  };
}

export function createEmptyBasket(): Basket {
  return {
    ident: "",
    complete: false,
    id: "",
    country: "",
    ip: "",
    username_id: null,
    username: null,
    cancel_url: "",
    complete_url: null,
    complete_auto_redirect: false,
    coupons: [],
    giftcards: [],
    creator_code: null,
    base_price: 0,
    sales_tax: 0,
    total_price: 0,
    email: null,
    currency: EMPTY_BASKET_CURRENCY,
    packages: [],
    links: {},
  };
}
