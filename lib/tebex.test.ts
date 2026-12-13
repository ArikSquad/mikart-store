import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import {
  clearStorefrontCache,
  createBasket,
  estimateBasketSalesTax,
  getRankQuotes,
  getStorefront,
  parseBasketResponse,
  removeDiscount,
  removePackage,
  TebexError,
  toUserFacingTebexError,
  updatePackageQuantity,
} from "@/lib/tebex";

const originalFetch = globalThis.fetch;
const originalToken = process.env.TEBEX_PUBLIC_TOKEN;
const originalPrivateKey = process.env.TEBEX_PRIVATE_KEY;
const basketContext = { ipAddress: "2001:db8::1", origin: "https://store.example.com" };

function restoreEnv(): void {
  clearStorefrontCache();
  globalThis.fetch = originalFetch;
  if (originalToken === undefined) delete process.env.TEBEX_PUBLIC_TOKEN;
  else process.env.TEBEX_PUBLIC_TOKEN = originalToken;
  if (originalPrivateKey === undefined) delete process.env.TEBEX_PRIVATE_KEY;
  else process.env.TEBEX_PRIVATE_KEY = originalPrivateKey;
}

afterEach(restoreEnv);

function basketFixture(overrides: Record<string, unknown> = {}) {
  return {
    ident: "basket-1",
    complete: false,
    id: 123,
    country: "DE",
    ip: "127.0.0.1",
    username_id: null,
    username: null,
    cancel_url: "https://example.com",
    complete_url: null,
    complete_auto_redirect: true,
    base_price: 0,
    sales_tax: 0,
    total_price: 0,
    email: null,
    currency: "EUR",
    packages: [],
    coupons: [],
    giftcards: [],
    creator_code: null,
    ...overrides,
  };
}

describe("Tebex basket response parsing", () => {
  test("normalizes the documented envelope and field variants", () => {
    const basket = parseBasketResponse({
      data: basketFixture({
        packages: [
          {
            id: 10,
            name: "VIP",
            description: "VIP rank",
            in_basket: { quantity: 1, price: 5 },
          },
        ],
        coupons: [{ code: "SAVE10" }],
        giftcards: [{ card_number: 1234 }],
      }),
      links: { checkout: "https://checkout.example/basket-1" },
    });

    assert.equal(basket.id, "123");
    assert.deepEqual(basket.coupons, [{ coupon_code: "SAVE10" }]);
    assert.deepEqual(basket.giftcards, [{ card_number: "1234" }]);
    const packageInBasket = basket.packages[0];
    assert.ok(packageInBasket);
    assert.equal(packageInBasket.image, null);
    assert.equal(packageInBasket.in_basket.gift_username, null);
    assert.equal(basket.links.checkout, "https://checkout.example/basket-1");
  });

  test("accepts the bare basket returned by package mutations", () => {
    const basket = parseBasketResponse(
      basketFixture({
        id: "basket-id",
        links: { checkout: "https://checkout.example/basket-1" },
      }),
    );

    assert.equal(basket.ident, "basket-1");
    assert.equal(basket.id, "basket-id");
  });

  test("accepts a null links value from a newly created basket", () => {
    const basket = parseBasketResponse({ data: basketFixture({ links: null }) }, "create-basket");

    assert.deepEqual(basket.links, {});
  });

  test("accepts Tebex's empty links array from a newly created basket", () => {
    const basket = parseBasketResponse({ data: basketFixture({ links: [] }) }, "create-basket");

    assert.deepEqual(basket.links, {});
  });

  test("rejects non-empty links arrays", () => {
    assert.throws(
      () =>
        parseBasketResponse(
          { data: basketFixture({ links: [{ checkout: "https://checkout.example/basket-1" }] }) },
          "create-basket",
        ),
      (error: unknown) => error instanceof TebexError && error.status === 502,
    );
  });

  test("rejects malformed responses with a server error", () => {
    assert.throws(
      () => parseBasketResponse({ data: { ident: "missing-required-fields" } }),
      (error: unknown) =>
        error instanceof TebexError &&
        error.status === 502 &&
        error.message === "Tebex returned an invalid basket.",
    );
  });
});

describe("Tebex storefront and basket flows", () => {
  test("creates a basket with the shopper IP and Headless Basic Auth", async () => {
    const captured = { url: "", body: undefined as Record<string, unknown> | undefined };

    process.env.TEBEX_PUBLIC_TOKEN = "test-public-token";
    process.env.TEBEX_PRIVATE_KEY = "test-private-key";
    globalThis.fetch = (input, init) => {
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        `Basic ${Buffer.from("test-public-token:test-private-key").toString("base64")}`,
      );
      captured.url =
        input instanceof Request ? input.url : input instanceof URL ? input.href : input;
      if (typeof init?.body !== "string") throw new Error("Expected a JSON request body.");
      captured.body = JSON.parse(init.body) as Record<string, unknown>;
      return Promise.resolve(
        new Response(JSON.stringify({ data: basketFixture({ username: "Notch", links: [] }) }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    };

    const basket = await createBasket(basketContext, "Notch");

    assert.equal(basket.ident, "basket-1");
    assert.equal(captured.url, "https://headless.tebex.io/api/accounts/test-public-token/baskets");
    const requestBody = captured.body;
    assert.ok(requestBody);
    assert.equal(requestBody.username, "Notch");
    assert.equal(requestBody.ip_address, basketContext.ipAddress);
  });

  test("identifies missing configuration and refuses to create a basket without an IP", async () => {
    globalThis.fetch = () => assert.fail("Invalid configuration should not send a request");
    delete process.env.TEBEX_PRIVATE_KEY;

    await assert.rejects(createBasket(basketContext, "Notch"), { status: 500 });

    process.env.TEBEX_PRIVATE_KEY = "test-private-key";
    for (const ipAddress of [undefined, "192.0.2.1, 192.0.2.2"]) {
      await assert.rejects(createBasket({ ...basketContext, ipAddress }, "Notch"), { status: 400 });
    }
  });

  test("includes the required ip_address in authenticated loopback basket requests", async () => {
    let capturedBody: Record<string, unknown> | undefined;
    process.env.TEBEX_PUBLIC_TOKEN = "test-public-token";
    process.env.TEBEX_PRIVATE_KEY = "test-private-key";
    globalThis.fetch = (_input, init) => {
      if (typeof init?.body !== "string") throw new Error("Expected a JSON request body.");
      capturedBody = JSON.parse(init.body) as Record<string, unknown>;
      return Promise.resolve(Response.json({ data: basketFixture({ links: [] }) }));
    };

    await createBasket({ ipAddress: "127.0.0.1", origin: basketContext.origin }, "Notch");
    assert.ok(capturedBody);
    assert.equal(capturedBody.ip_address, "127.0.0.1");
  });

  test("fetches and caches storefront tax pricing per shopper IP", async () => {
    const requestedUrls: string[] = [];
    process.env.TEBEX_PUBLIC_TOKEN = "test-public-token";
    process.env.TEBEX_PRIVATE_KEY = "test-private-key";

    globalThis.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("/sidebar")) {
        return Promise.resolve(Response.json({ data: [] }));
      }
      requestedUrls.push(parsed.search);

      const authHeader = new Headers(init?.headers).get("Authorization");
      const ipParam = parsed.searchParams.get("ipAddress");
      if (ipParam) {
        assert.equal(
          authHeader,
          `Basic ${Buffer.from("test-public-token:test-private-key").toString("base64")}`,
        );
      }

      const salesTax = ipParam === "85.76.0.1" ? 2.55 : 0;
      return Promise.resolve(
        Response.json({
          data: [
            {
              id: 1,
              name: "Ranks",
              slug: "ranks",
              description: "",
              packages: [
                {
                  id: 10,
                  name: "VIP",
                  description: "",
                  disable_gifting: false,
                  disable_quantity: true,
                  currency: "EUR",
                  base_price: 10,
                  sales_tax: salesTax,
                  total_price: 10 + salesTax,
                  discount: 0,
                  image: null,
                },
              ],
            },
          ],
        }),
      );
    };

    const fiStorefront = await getStorefront("85.76.0.1");
    const fiCached = await getStorefront("85.76.0.1");
    const usStorefront = await getStorefront("54.239.28.85");
    const localStorefront = await getStorefront("127.0.0.1");

    assert.equal(fiStorefront.categories[0]?.packages?.[0]?.total_price, 12.55);
    assert.equal(fiCached.categories[0]?.packages?.[0]?.total_price, 12.55);
    assert.equal(usStorefront.categories[0]?.packages?.[0]?.total_price, 10);
    assert.equal(localStorefront.categories[0]?.packages?.[0]?.total_price, 10);
    assert.deepEqual(requestedUrls, [
      "?includePackages=1&ipAddress=85.76.0.1",
      "?includePackages=1&ipAddress=54.239.28.85",
      "?includePackages=1",
    ]);
  });

  test("falls back to default storefront categories if Tebex rejects ipAddress", async () => {
    const requestedUrls: string[] = [];
    process.env.TEBEX_PUBLIC_TOKEN = "test-public-token";
    process.env.TEBEX_PRIVATE_KEY = "test-private-key";

    globalThis.fetch = (input) => {
      const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("/sidebar")) {
        return Promise.resolve(Response.json({ data: [] }));
      }
      requestedUrls.push(parsed.search);
      if (parsed.searchParams.has("ipAddress")) {
        return Promise.resolve(Response.json({ detail: "Unsupported" }, { status: 422 }));
      }
      return Promise.resolve(Response.json({ data: [] }));
    };

    const storefront = await getStorefront("85.76.0.1");
    assert.deepEqual(storefront.categories, []);
    assert.deepEqual(requestedUrls, [
      "?includePackages=1&ipAddress=85.76.0.1",
      "?includePackages=1",
    ]);
  });

  test("skips unsupported sidebar modules and finds currency across categories", async () => {
    process.env.TEBEX_PUBLIC_TOKEN = "test-public-token";
    globalThis.fetch = (input) => {
      const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
      const path = new URL(url).pathname;
      if (path.endsWith("/categories")) {
        return Promise.resolve(
          Response.json({
            data: [
              { id: 1, name: "Empty", slug: "empty", description: "", packages: [] },
              {
                id: 2,
                name: "Crates",
                slug: "crates",
                description: "",
                packages: [
                  {
                    id: 20,
                    name: "Ocean Key",
                    description: "",
                    disable_gifting: false,
                    disable_quantity: false,
                    currency: "USD",
                    base_price: 4,
                    total_price: 4,
                    discount: 0,
                    image: null,
                  },
                ],
              },
            ],
          }),
        );
      }
      return Promise.resolve(
        Response.json({
          data: [
            { id: 1, type: "unknown_future_module", data: { foo: "bar" } },
            { id: 2, type: "textbox", data: { header: "News", text: "<p>Hi</p>" } },
          ],
        }),
      );
    };

    const storefront = await getStorefront();
    assert.equal(storefront.currency, "USD");
    assert.equal(storefront.modules.length, 1);
    assert.equal(storefront.modules[0]?.type, "textbox");
  });

  test("quotes ranks in separate baskets and distinguishes ineligibility from a failed quote", async () => {
    const packages = [10, 11, 12].map((id) => ({
      id,
      name: "Rank",
      description: "",
      image: null,
      base_price: 10,
      total_price: 12,
      currency: "EUR",
      discount: 0,
      disable_gifting: false,
      disable_quantity: true,
    }));
    const postedBaskets = new Set<string>();
    let basketsCreated = 0;

    process.env.TEBEX_PUBLIC_TOKEN = "test-public-token";
    process.env.TEBEX_PRIVATE_KEY = "test-private-key";
    globalThis.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
      const path = new URL(url).pathname;
      if (path.endsWith("/categories")) {
        return Promise.resolve(
          Response.json({
            data: [{ id: 1, name: "Ranks", slug: "ranks", description: "", packages }],
          }),
        );
      }
      if (path.endsWith("/sidebar")) return Promise.resolve(Response.json({ data: [] }));
      if (typeof init?.body !== "string") throw new Error("Expected a JSON request body.");
      const payload = JSON.parse(init.body) as Record<string, unknown>;
      if (path.endsWith("/baskets")) {
        assert.equal(payload.username, "Notch");
        assert.equal(payload.ip_address, basketContext.ipAddress);
        return Promise.resolve(
          Response.json({ data: basketFixture({ ident: `quote-${++basketsCreated}` }) }),
        );
      }

      assert.match(path, /^\/api\/baskets\/quote-\d+\/packages$/);
      postedBaskets.add(path);
      assert.equal(payload.quantity, 1);
      if (payload.package_id === "11") {
        return Promise.resolve(
          Response.json({ detail: "The product isn't purchasable" }, { status: 400 }),
        );
      }
      if (payload.package_id === "12") {
        return Promise.resolve(Response.json({}, { status: 503 }));
      }
      assert.equal(payload.package_id, "10");

      return Promise.resolve(
        Response.json({
          data: basketFixture({
            base_price: 3,
            sales_tax: 0.6,
            total_price: 3.6,
            packages: [{ ...packages[0], in_basket: { quantity: 1, price: 3 } }],
          }),
        }),
      );
    };

    assert.deepEqual(await getRankQuotes("Notch", basketContext), {
      10: { available: true, price: 3, total: 3.6, currency: "EUR" },
      11: { available: false },
    });
    assert.equal(basketsCreated, 3);
    assert.equal(postedBaskets.size, 3);
  });

  test("handles discount removal and expired baskets gracefully", async () => {
    const requests: { path: string; body: string }[] = [];

    process.env.TEBEX_PUBLIC_TOKEN = "test-public-token";
    globalThis.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
      const path = new URL(url).pathname;
      if (typeof init?.body === "string") {
        requests.push({ path, body: init.body });
      }
      if (path.includes("/missing/")) {
        return Promise.resolve(Response.json({ detail: "Basket not found" }, { status: 404 }));
      }
      return Promise.resolve(Response.json({ data: basketFixture() }));
    };

    await removeDiscount("basket-1", "coupon", "SAVE10");
    await removeDiscount("basket-1", "creator");
    assert.deepEqual(requests, [
      {
        path: "/api/accounts/test-public-token/baskets/basket-1/coupons/remove",
        body: JSON.stringify({ coupon_code: "SAVE10" }),
      },
      {
        path: "/api/accounts/test-public-token/baskets/basket-1/creator-codes/remove",
        body: JSON.stringify({}),
      },
    ]);

    const removedMissing = await removePackage("missing", 10);
    assert.equal(removedMissing.ident, "");

    await assert.rejects(
      () => updatePackageQuantity("missing", 10, 2),
      (error: unknown) => error instanceof TebexError && error.status === 404,
    );

    assert.equal(
      toUserFacingTebexError(new TebexError(400, "Tebex 400: Invalid coupon"), "Fallback").message,
      "Invalid coupon",
    );
    assert.equal(
      toUserFacingTebexError(new TebexError(502, "Tebex returned an invalid basket."), "Fallback")
        .message,
      "Fallback",
    );
  });

  test("estimates basket sales tax from catalog pricing when Tebex omits basket tax", () => {
    const categories = [
      {
        id: 1,
        name: "Ranks",
        description: "",
        slug: "ranks",
        packages: [
          {
            id: 10,
            name: "VIP Rank",
            description: "",
            disable_gifting: false,
            disable_quantity: true,
            currency: "EUR",
            base_price: 2.69,
            sales_tax: 0.69,
            total_price: 3.38,
            discount: 0,
            image: null,
          },
        ],
      },
    ];

    const exactBasket = parseBasketResponse({
      data: basketFixture({
        base_price: 2.69,
        sales_tax: 0,
        total_price: 2.69,
        packages: [
          {
            id: 10,
            name: "VIP Rank",
            description: "",
            in_basket: { quantity: 1, price: 2.69 },
          },
        ],
      }),
    });
    const estimatedExact = estimateBasketSalesTax(exactBasket, categories);
    assert.equal(estimatedExact.sales_tax, 0.69);
    assert.equal(estimatedExact.total_price, 3.38);

    const proratedBasket = parseBasketResponse({
      data: basketFixture({
        base_price: 10,
        sales_tax: 0,
        total_price: 10,
        packages: [
          {
            id: 10,
            name: "VIP Rank",
            description: "",
            in_basket: { quantity: 1, price: 10 },
          },
        ],
      }),
    });
    const estimatedProrated = estimateBasketSalesTax(proratedBasket, categories);
    assert.equal(estimatedProrated.sales_tax, 2.57);
    assert.equal(estimatedProrated.total_price, 12.57);

    const authoritativeBasket = parseBasketResponse({
      data: basketFixture({
        base_price: 2.69,
        sales_tax: 0.5,
        total_price: 3.19,
        packages: [
          {
            id: 10,
            name: "VIP Rank",
            description: "",
            in_basket: { quantity: 1, price: 2.69 },
          },
        ],
      }),
    });
    assert.deepEqual(estimateBasketSalesTax(authoritativeBasket, categories), authoritativeBasket);
  });

  test("estimates rank quote totals when Tebex omits sales_tax in basket quotes", async () => {
    process.env.TEBEX_PUBLIC_TOKEN = "test-public-token";
    process.env.TEBEX_PRIVATE_KEY = "test-private-key";
    globalThis.fetch = (input) => {
      const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
      const path = new URL(url).pathname;
      if (path.endsWith("/categories")) {
        return Promise.resolve(
          Response.json({
            data: [
              {
                id: 1,
                name: "Ranks",
                slug: "ranks",
                description: "",
                packages: [
                  {
                    id: 10,
                    name: "VIP",
                    description: "",
                    image: null,
                    base_price: 2.69,
                    sales_tax: 0.69,
                    total_price: 3.38,
                    currency: "EUR",
                    discount: 0,
                    disable_gifting: false,
                    disable_quantity: true,
                  },
                ],
              },
            ],
          }),
        );
      }
      if (path.endsWith("/sidebar")) return Promise.resolve(Response.json({ data: [] }));
      if (path.endsWith("/baskets")) {
        return Promise.resolve(Response.json({ data: basketFixture({ ident: "quote-1" }) }));
      }

      return Promise.resolve(
        Response.json({
          data: basketFixture({
            base_price: 2.69,
            sales_tax: 0,
            total_price: 2.69,
            packages: [
              {
                id: 10,
                name: "VIP",
                description: "",
                in_basket: { quantity: 1, price: 2.69 },
              },
            ],
          }),
        }),
      );
    };

    assert.deepEqual(await getRankQuotes("Notch", basketContext), {
      10: { available: true, price: 2.69, total: 3.38, currency: "EUR" },
    });
  });
});
