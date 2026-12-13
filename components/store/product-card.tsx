"use client";

import { type SyntheticEvent, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Check, Gift, Info, Minus, Plus, Tag, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Image } from "@/components/ui/image";
import { BedrockUsernameNotice } from "@/components/store/bedrock-username-notice";
import { useCart } from "@/components/store/cart-provider";
import { RichHtml } from "@/components/store/rich-html";
import { getMaxQuantity, getUserLimit } from "@/lib/cart";
import { getErrorMessage } from "@/lib/errors";
import { getRankQuotesServer } from "@/lib/server-functions";
import type { Package, PackageQuote } from "@/lib/types";
import { getPackageDetails } from "@/lib/package-details";
import { formatMoney } from "@/lib/utils";
import { isMinecraftUsername } from "@/lib/validation";
import * as Dialog from "@/components/ui/dialog";

const FALLBACK_PRODUCT_IMAGE = "/rank-vip.svg";

export function ProductGrid({
  products,
  quoteRanks,
}: {
  products: Package[];
  quoteRanks: boolean;
}) {
  const { username } = useCart();
  const quoteUsername = quoteRanks ? username : null;
  return <AccountProductGrid key={quoteUsername} products={products} username={quoteUsername} />;
}

function AccountProductGrid({
  products,
  username,
}: {
  products: Package[];
  username: string | null;
}) {
  const [quotes, setQuotes] = useState<Record<number, PackageQuote> | null>(null);
  useEffect(() => {
    if (!username) return;
    let active = true;
    void getRankQuotesServer({ data: username })
      .then((result) => {
        if (active) setQuotes(result);
      })
      .catch(() => {
        if (active) setQuotes({});
      });
    return () => {
      active = false;
    };
  }, [username]);

  if (products.length === 0) {
    return (
      <div className="rounded-[14px] bg-ink-900 p-8 text-center text-[#c7cad6]">
        No packages are available in this category right now.
      </div>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          index={index}
          quote={quotes?.[product.id]}
          checkingPrice={Boolean(username) && quotes === null}
        />
      ))}
    </div>
  );
}

function ProductCard({
  product,
  index,
  quote,
  checkingPrice,
}: {
  product: Package;
  index: number;
  quote: PackageQuote | undefined;
  checkingPrice: boolean;
}) {
  const { addItem, cart, pending, removeItem, updateQuantity } = useCart();
  const existing = cart.packages.find((line) => line.id === product.id);
  const userLimit = getUserLimit(product.user_limit);
  const maxQuantity = getMaxQuantity(product);
  const canManageQuantity = maxQuantity > 1;
  const details = useMemo(() => getPackageDetails(product.description), [product.description]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftUsername, setGiftUsername] = useState("");
  const bedrockRecipient = giftUsername.trim().startsWith(".");
  const [error, setError] = useState<string | null>(null);
  const [giftError, setGiftError] = useState<string | null>(null);
  const unavailable = quote?.available === false;
  const personalLine =
    existing && !existing.in_basket.gift_username && !existing.in_basket.gift_username_id
      ? existing
      : undefined;
  const price =
    personalLine?.in_basket.price ?? (quote?.available ? quote.price : product.base_price);
  const currency = personalLine
    ? cart.currency
    : quote?.available
      ? quote.currency
      : product.currency;
  const total = personalLine ? undefined : quote?.available ? quote.total : product.total_price;
  const regularPrice =
    currency === product.currency
      ? price < product.base_price
        ? product.base_price
        : price === product.base_price
          ? getOriginalPrice(product.base_price, product.discount)
          : undefined
      : undefined;
  const existingQuantity = Math.min(existing?.in_basket.quantity ?? 1, maxQuantity);

  async function runCardAction(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Cart request failed. Please try again."));
    }
  }

  async function submitGift(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const recipient = giftUsername.trim();
    setGiftError(null);
    if (!recipient || bedrockRecipient) return;
    if (!isMinecraftUsername(recipient)) {
      setGiftError("Enter a valid recipient Minecraft username.");
      return;
    }

    try {
      await addItem(product.id, 1, recipient);
      setGiftUsername("");
      setGiftOpen(false);
    } catch (actionError) {
      setGiftError(getErrorMessage(actionError, "Unable to add this gift. Please try again."));
    }
  }

  const priceDisplay =
    checkingPrice && !personalLine ? (
      <p role="status" className="mt-4 text-sm text-[#9fa4b3]">
        Checking your price…
      </p>
    ) : (
      <PriceDisplay price={price} currency={currency} total={total} regularPrice={regularPrice} />
    );

  return (
    <motion.article
      className="rounded-[14px] bg-ink-900 p-6"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04, duration: 0.22 }}
    >
      <button
        type="button"
        onClick={() => setDetailsOpen(true)}
        className="group relative w-full overflow-hidden rounded-[10px] bg-ink-800"
        aria-label={`Show ${product.name} details`}
      >
        <span className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-[10px] border-cyan-pop bg-[#123550] text-cyan-pop shadow-lg transition group-hover:bg-[#16425f]">
          <Info size={17} />
        </span>
        <Image
          src={product.image || FALLBACK_PRODUCT_IMAGE}
          alt={product.name}
          width={400}
          height={168}
          className="mx-auto h-[168px] w-full object-contain p-4"
        />
        <div className="border-t border-[#171b29] px-4 py-5">
          <h2 className="text-center font-black">{product.name}</h2>
        </div>
      </button>

      {!unavailable || personalLine ? priceDisplay : null}

      {userLimit === 1 && !existing ? (
        <p className="mt-2 text-xs font-bold text-[#9fa4b3]">Limited to one purchase per player.</p>
      ) : null}

      {existing ? (
        <div className={canManageQuantity ? "mt-4 grid grid-cols-[62px_1fr] gap-3" : "mt-4"}>
          {canManageQuantity ? (
            <div className="flex h-12 items-center rounded-[14px] border border-[#555b6f] bg-ink-800 text-white">
              <button
                type="button"
                className="grid h-12 w-8 place-items-center text-[#c9cdd9] disabled:opacity-40"
                disabled={pending || existingQuantity <= 1}
                onClick={() =>
                  runCardAction(() => updateQuantity(product.id, existingQuantity - 1))
                }
                aria-label="Decrease quantity"
              >
                <Minus size={13} />
              </button>
              <span className="flex-1 text-center text-sm font-black">{existingQuantity}</span>
              <button
                type="button"
                className="grid h-12 w-8 place-items-center text-[#c9cdd9] disabled:opacity-40"
                disabled={pending || existingQuantity >= maxQuantity}
                onClick={() =>
                  runCardAction(() => updateQuantity(product.id, existingQuantity + 1))
                }
                aria-label="Increase quantity"
              >
                <Plus size={13} />
              </button>
            </div>
          ) : null}
          <Button
            variant="red"
            className="w-full"
            disabled={pending}
            onClick={() => runCardAction(() => removeItem(product.id))}
          >
            <Trash2 size={16} className="fill-[#ff3838]" />
            Remove
          </Button>
        </div>
      ) : (
        <>
          <Button
            className="mt-4 w-full"
            disabled={pending || checkingPrice || unavailable}
            onClick={() => runCardAction(() => addItem(product.id, 1))}
          >
            <Plus size={16} className="fill-cyan-pop" />
            {unavailable ? "Unavailable for your account" : "Purchase"}
          </Button>
          {unavailable ? (
            <p className="mt-2 text-xs font-bold text-[#9fa4b3]">
              You may already own this package or have reached its purchase limit.
            </p>
          ) : null}
          {!product.disable_gifting ? (
            <Button
              variant="orange"
              className="mt-3 w-full"
              disabled={pending}
              onClick={() => {
                setGiftError(null);
                setGiftOpen(true);
              }}
            >
              <Gift size={16} />
              Gift package
            </Button>
          ) : null}
        </>
      )}

      {error ? (
        <p role="alert" className="mt-3 text-xs font-bold text-[#ff7777]">
          {error}
        </p>
      ) : null}

      <motion.div layout className="mt-4 space-y-2 text-[15px] text-[#c7cad6]">
        {details.features.map((feature, featureIndex) => (
          <div key={`${featureIndex}-${feature.text}`} className="flex gap-3">
            <span
              className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
                feature.positive ? "bg-[#42e95d] text-ink-950" : "bg-[#9ea2ad] text-ink-950"
              }`}
            >
              {feature.positive ? <Check size={14} /> : <X size={13} />}
            </span>
            <span>{feature.text}</span>
          </div>
        ))}
      </motion.div>

      <Dialog.Root open={detailsOpen} onOpenChange={setDetailsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 grid max-h-[86vh] w-[calc(100vw-32px)] max-w-[900px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[14px] bg-ink-900 shadow-2xl md:grid-cols-[280px_1fr]">
            <div className="bg-ink-850 p-5">
              <div className="overflow-hidden rounded-[10px] bg-ink-800">
                <Image
                  src={product.image || FALLBACK_PRODUCT_IMAGE}
                  alt={product.name}
                  width={400}
                  height={190}
                  className="mx-auto h-[190px] w-full object-contain p-4"
                />
                <div className="border-t border-[#171b29] px-4 py-4">
                  <h2 className="text-center font-black">{product.name}</h2>
                </div>
              </div>
              {!unavailable || personalLine ? priceDisplay : null}
            </div>
            <div className="store-scrollbar overflow-y-auto p-5 md:p-6">
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <Dialog.Title className="text-2xl font-black">{product.name}</Dialog.Title>
                  <Dialog.Description className="mt-2 text-sm text-[#b9bdca]">
                    Package information and included perks.
                  </Dialog.Description>
                </div>
                <Dialog.Close asChild>
                  <Button variant="ghost" size="icon" aria-label="Close item details">
                    <X size={20} />
                  </Button>
                </Dialog.Close>
              </div>
              <RichHtml html={details.detailsHtml} className="rounded-[12px] bg-ink-800 p-4" />
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={giftOpen} onOpenChange={setGiftOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-32px)] max-w-130 -translate-x-1/2 -translate-y-1/2 rounded-[14px] bg-ink-900 p-5 shadow-2xl md:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <Dialog.Title className="text-2xl font-black">Gift package</Dialog.Title>
                <Dialog.Description className="mt-2 text-sm text-[#b9bdca]">
                  Add this package to the basket for another Minecraft username.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label="Close gift modal">
                  <X size={20} />
                </Button>
              </Dialog.Close>
            </div>
            <form className="mt-5 rounded-[14px] bg-ink-850 p-4" onSubmit={submitGift}>
              <label htmlFor={`gift-username-${product.id}`} className="sr-only">
                Recipient Minecraft username
              </label>
              <input
                id={`gift-username-${product.id}`}
                type="text"
                value={giftUsername}
                onChange={(event) => {
                  setGiftUsername(event.target.value);
                  setGiftError(null);
                }}
                placeholder="Recipient username"
                autoComplete="off"
                required
                minLength={3}
                maxLength={16}
                pattern="[A-Za-z0-9_]{3,16}"
                aria-invalid={bedrockRecipient || Boolean(giftError)}
                aria-describedby={
                  bedrockRecipient || giftError ? `gift-username-error-${product.id}` : undefined
                }
                className="min-h-12 w-full rounded-xl border border-transparent bg-ink-800 px-4 font-black text-white outline-none ring-orange-pop/0 transition placeholder:text-[#9da3b4] focus:ring-2"
              />
              {bedrockRecipient ? (
                <BedrockUsernameNotice id={`gift-username-error-${product.id}`} />
              ) : null}
              <Button
                variant="orange"
                className="mt-3 w-full"
                type="submit"
                disabled={pending || bedrockRecipient || !giftUsername.trim()}
              >
                <Gift size={16} />
                Add gift
              </Button>
              {giftError && !bedrockRecipient ? (
                <p
                  id={`gift-username-error-${product.id}`}
                  role="alert"
                  className="mt-3 text-xs font-bold text-[#ff7777]"
                >
                  {giftError}
                </p>
              ) : null}
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </motion.article>
  );
}

function PriceDisplay({
  price,
  currency,
  total,
  regularPrice,
}: {
  price: number;
  currency: string;
  total: number | undefined;
  regularPrice: number | undefined;
}) {
  const currentPrice = formatMoney(price, currency);
  const usualPrice = regularPrice === undefined ? undefined : formatMoney(regularPrice, currency);
  const savings =
    regularPrice !== undefined && regularPrice > price && usualPrice !== currentPrice
      ? formatMoney(regularPrice - price, currency)
      : undefined;
  const taxInclusivePrice = total !== undefined && total > price ? total : undefined;

  return (
    <div className="mt-4 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-black">{currentPrice}</p>
        {savings ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#153f2b] px-2 py-1 text-sm font-black text-[#42e95d]">
            <Tag size={14} aria-hidden="true" />
            Save {savings}
          </span>
        ) : null}
      </div>
      {savings ? (
        <p className="text-xs font-bold text-[#9fa4b3]">
          Regular price <del>{usualPrice}</del>
        </p>
      ) : null}
      {taxInclusivePrice !== undefined ? (
        <p className="text-xs font-bold text-[#9fa4b3]">
          {formatMoney(taxInclusivePrice, currency)} including sales tax / VAT
        </p>
      ) : null}
    </div>
  );
}

function getOriginalPrice(price: number, discount: number): number | undefined {
  if (!Number.isFinite(discount) || discount <= 0 || discount >= 100) return undefined;

  const originalPrice = price / (1 - discount / 100);
  return Number.isFinite(originalPrice) && originalPrice > price
    ? Number(originalPrice.toFixed(2))
    : undefined;
}
