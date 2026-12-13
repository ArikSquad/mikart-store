import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createEmptyBasket, getMaxQuantity, getPackagePricing, isDiscountKind } from "@/lib/cart";
import { isBasket, isCheckoutResponse } from "@/lib/guards";
import { getPackageDetails } from "@/lib/package-details";
import { storefrontSchema } from "@/lib/schemas";
import type { Package } from "@/lib/types";
import { formatMoney, getCategorySlug } from "@/lib/utils";
import { isBedrockUsername, isSafeHttpUrl, parsePositiveInteger } from "@/lib/validation";

const samplePackage: Package = {
  id: 10,
  name: "VIP",
  description: "VIP rank",
  disable_gifting: false,
  disable_quantity: true,
  currency: "EUR",
  base_price: 10,
  sales_tax: 2,
  total_price: 12,
  discount: 0,
  image: null,
};

describe("cart helpers", () => {
  test("honors package limits and the global quantity cap", () => {
    assert.equal(getMaxQuantity({ disable_quantity: true }), 1);
    assert.equal(getMaxQuantity({ user_limit: { limit: 3 } }), 3);
    assert.equal(getMaxQuantity({ user_limit: 100 }), 64);
    assert.equal(getMaxQuantity({}), 64);
  });

  test("accepts only supported discount kinds", () => {
    assert.equal(isDiscountKind("coupon"), true);
    assert.equal(isDiscountKind("giftcard"), true);
    assert.equal(isDiscountKind("creator"), true);
    assert.equal(isDiscountKind("not-a-code"), false);
    assert.equal(isDiscountKind(null), false);
  });

  test("computes catalog pricing using Tebex monetary discounts and rank quotes", () => {
    assert.deepEqual(getPackagePricing(samplePackage, undefined, undefined, "EUR"), {
      price: 10,
      currency: "EUR",
      total: 12,
      regularPrice: undefined,
    });

    assert.deepEqual(
      getPackagePricing(
        { ...samplePackage, discount: 2.5, total_price: 9 },
        undefined,
        undefined,
        "EUR",
      ),
      {
        price: 7.5,
        currency: "EUR",
        total: 9,
        regularPrice: 10,
      },
    );

    assert.deepEqual(
      getPackagePricing(
        samplePackage,
        { available: true, price: 4, total: 4.8, currency: "EUR" },
        undefined,
        "EUR",
      ),
      {
        price: 4,
        currency: "EUR",
        total: 4.8,
        regularPrice: 10,
      },
    );
  });
});

describe("formatting and validation", () => {
  test("parses bounded positive integers without coercing invalid values", () => {
    assert.equal(parsePositiveInteger(4), 4);
    assert.equal(parsePositiveInteger("4", 4), 4);
    assert.equal(parsePositiveInteger(0), null);
    assert.equal(parsePositiveInteger(-1), null);
    assert.equal(parsePositiveInteger(1.5), null);
    assert.equal(parsePositiveInteger("", 4), null);
    assert.equal(parsePositiveInteger("1e2", 200), null);
    assert.equal(parsePositiveInteger(5, 4), null);
  });

  test("formats money consistently including negative amounts", () => {
    assert.equal(formatMoney(5, "eur"), "5.00 EUR");
    assert.equal(formatMoney(-5, "USD"), "-5.00 USD");
    assert.equal(formatMoney(Number.NaN, "invalid"), "0.00 EUR");
  });

  test("resolves category slugs and validates usernames and checkout URLs", () => {
    assert.equal(getCategorySlug({ id: 1, name: "Ranks", slug: "ranks" }), "ranks");
    assert.equal(getCategorySlug({ id: 2, name: "Crate Keys", slug: null }), "crate-keys");
    assert.equal(getCategorySlug({ id: 3, name: "★★★", slug: null }), "3");
    assert.equal(isBedrockUsername(" .Bedrock"), true);
    assert.equal(isBedrockUsername("Notch"), false);
    assert.equal(isSafeHttpUrl("https://checkout.tebex.io/abc"), true);
    assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
    assert.equal(isSafeHttpUrl("/relative"), false);
  });
});

describe("API response guards", () => {
  test("accept the local empty basket shape and reject malformed responses", () => {
    assert.equal(isBasket(createEmptyBasket()), true);
    assert.equal(isBasket({ ...createEmptyBasket(), creator_code: 42 }), false);
    assert.equal(
      isCheckoutResponse({
        ident: "basket-1",
        checkout_url: "https://checkout.tebex.io/basket-1",
        auth_url: null,
      }),
      true,
    );
    assert.equal(isCheckoutResponse({ ident: 42 }), false);
  });

  test("validates and narrows storefront payloads", () => {
    const result = storefrontSchema.safeParse({
      categories: [
        {
          id: 1,
          name: "Ranks",
          description: "Store ranks",
          packages: [
            {
              id: 10,
              name: "VIP",
              description: "VIP rank",
              disable_gifting: false,
              disable_quantity: true,
              currency: "EUR",
              base_price: 5,
              total_price: 5,
              discount: 0,
              image: null,
              ignored_remote_field: "not serialized",
            },
          ],
          slug: "ranks",
        },
      ],
      modules: [],
      currency: "EUR",
    });

    assert.equal(result.success, true);
    const category = result.data.categories[0];
    assert.ok(category?.packages);
    const product = category.packages[0];
    assert.ok(product);
    assert.equal("ignored_remote_field" in product, false);
    assert.equal(storefrontSchema.safeParse({ categories: "invalid", modules: [] }).success, false);
  });
});

describe("package details", () => {
  test("extracts feature rows and sanitizes the remaining description", () => {
    const details = getPackageDetails(
      "<table><tr><td>yes</td><td>Fast commands</td></tr><tr><td>no</td><td>Bad behavior</td></tr></table><h3>Perks</h3><p>More <strong>details</strong>.</p><script>alert(1)</script>",
    );

    assert.deepEqual(details.features, [
      { positive: true, text: "Fast commands" },
      { positive: false, text: "Bad behavior" },
    ]);
    assert.match(details.detailsHtml, /<h3>Perks<\/h3>/);
    assert.match(details.detailsHtml, /More <strong>details<\/strong>\./);
    assert.doesNotMatch(details.detailsHtml, /script/);
  });
});
