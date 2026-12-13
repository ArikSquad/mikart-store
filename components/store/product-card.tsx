import { type SyntheticEvent, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Check, Gift, Info, Minus, Plus, Tag, Trash2, X } from "lucide-react";
import { BedrockUsernameNotice } from "@/components/store/bedrock-username-notice";
import { useCart } from "@/components/store/cart-provider";
import { RichHtml } from "@/components/store/rich-html";
import { Button } from "@/components/ui/button";
import * as Dialog from "@/components/ui/dialog";
import { Image } from "@/components/ui/image";
import { getMaxQuantity, getPackagePricing, getUserLimit } from "@/lib/cart";
import { FALLBACK_PRODUCT_IMAGE } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { getPackageDetails } from "@/lib/package-details";
import type { Package, PackageQuote } from "@/lib/types";
import { formatMoney } from "@/lib/utils";
import {
  isBedrockUsername,
  isMinecraftUsername,
  MINECRAFT_USERNAME_HTML_PATTERN,
} from "@/lib/validation";

type ProductCardProps = {
  product: Package;
  index: number;
  quote: PackageQuote | undefined;
  checkingPrice: boolean;
};

export function ProductCard({ product, index, quote, checkingPrice }: ProductCardProps) {
  const { addItem, cart, pending, removeItem, updateQuantity } = useCart();
  const existing = cart.packages.find((line) => line.id === product.id);
  const userLimit = getUserLimit(product.user_limit);
  const maxQuantity = getMaxQuantity(product);
  const canManageQuantity = maxQuantity > 1;
  const details = useMemo(() => getPackageDetails(product.description), [product.description]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unavailable = quote?.available === false;
  const giftRecipient = existing?.in_basket.gift_username;
  const personalLine =
    existing && !giftRecipient && !existing.in_basket.gift_username_id ? existing : undefined;
  const pricing = getPackagePricing(product, quote, personalLine, cart.currency);
  const existingQuantity = Math.min(existing?.in_basket.quantity ?? 1, maxQuantity);
  const showPrice = !unavailable || Boolean(personalLine);

  async function runCardAction(action: () => Promise<void>): Promise<void> {
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(getErrorMessage(actionError, "Cart request failed. Please try again."));
    }
  }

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
        className="group relative w-full overflow-hidden rounded-[10px] bg-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-pop"
        aria-label={`Show ${product.name} details`}
      >
        <span className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-cyan-pop bg-[#123550] text-cyan-pop shadow-lg transition group-hover:bg-[#16425f]">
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

      {showPrice ? (
        <ProductPriceStatus
          checkingPrice={checkingPrice && !personalLine}
          price={pricing.price}
          currency={pricing.currency}
          total={pricing.total}
          regularPrice={pricing.regularPrice}
        />
      ) : null}

      {userLimit === 1 && !existing ? (
        <p className="mt-2 text-xs font-bold text-[#9fa4b3]">Limited to one purchase per player.</p>
      ) : null}

      {existing ? (
        <>
          {giftRecipient ? (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-orange-pop">
              <Gift size={13} aria-hidden="true" />
              Gifted to {giftRecipient}
            </p>
          ) : null}
          <div className={canManageQuantity ? "mt-4 grid grid-cols-[106px_1fr] gap-3" : "mt-4"}>
            {canManageQuantity ? (
              <div className="flex h-12 items-center rounded-[14px] border border-[#555b6f] bg-ink-800 text-white">
                <button
                  type="button"
                  className="grid h-12 w-8 place-items-center rounded-l-[14px] text-[#c9cdd9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-pop disabled:opacity-40"
                  disabled={pending || existingQuantity <= 1}
                  onClick={() =>
                    void runCardAction(() => updateQuantity(product.id, existingQuantity - 1))
                  }
                  aria-label={`Decrease ${product.name} quantity`}
                >
                  <Minus size={13} />
                </button>
                <span className="flex-1 text-center text-sm font-black">{existingQuantity}</span>
                <button
                  type="button"
                  className="grid h-12 w-8 place-items-center rounded-r-[14px] text-[#c9cdd9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-pop disabled:opacity-40"
                  disabled={pending || existingQuantity >= maxQuantity}
                  onClick={() =>
                    void runCardAction(() => updateQuantity(product.id, existingQuantity + 1))
                  }
                  aria-label={`Increase ${product.name} quantity`}
                >
                  <Plus size={13} />
                </button>
              </div>
            ) : null}
            <Button
              variant="red"
              className="w-full"
              disabled={pending}
              onClick={() => void runCardAction(() => removeItem(product.id))}
            >
              <Trash2 size={16} className="fill-[#ff3838]" />
              Remove
            </Button>
          </div>
        </>
      ) : (
        <>
          <Button
            className="mt-4 w-full"
            disabled={pending || checkingPrice || unavailable}
            onClick={() => void runCardAction(() => addItem(product.id, 1))}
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
              onClick={() => setGiftOpen(true)}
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

      {details.features.length > 0 ? (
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
      ) : null}

      <ProductDetailsDialog
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        product={product}
        detailsHtml={details.detailsHtml}
        showPrice={showPrice}
        checkingPrice={checkingPrice && !personalLine}
        pricing={pricing}
      />

      <GiftPackageDialog
        open={giftOpen}
        onOpenChange={setGiftOpen}
        productId={product.id}
        pending={pending}
        onGift={(recipient) => addItem(product.id, 1, recipient)}
      />
    </motion.article>
  );
}

type ProductPriceStatusProps = {
  checkingPrice: boolean;
  price: number;
  currency: string;
  total: number | undefined;
  regularPrice: number | undefined;
};

function ProductPriceStatus({
  checkingPrice,
  price,
  currency,
  total,
  regularPrice,
}: ProductPriceStatusProps) {
  if (checkingPrice) {
    return (
      <p role="status" className="mt-4 text-sm text-[#9fa4b3]">
        Checking your price…
      </p>
    );
  }

  return (
    <PriceDisplay price={price} currency={currency} total={total} regularPrice={regularPrice} />
  );
}

type PriceDisplayProps = {
  price: number;
  currency: string;
  total: number | undefined;
  regularPrice: number | undefined;
};

function PriceDisplay({ price, currency, total, regularPrice }: PriceDisplayProps) {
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

type ProductDetailsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: Package;
  detailsHtml: string;
  showPrice: boolean;
  checkingPrice: boolean;
  pricing: {
    price: number;
    currency: string;
    total: number | undefined;
    regularPrice: number | undefined;
  };
};

function ProductDetailsDialog({
  open,
  onOpenChange,
  product,
  detailsHtml,
  showPrice,
  checkingPrice,
  pricing,
}: ProductDetailsDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 grid max-h-[86vh] w-[calc(100vw-32px)] max-w-[900px] -translate-x-1/2 -translate-y-1/2 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-[14px] bg-ink-900 shadow-2xl md:grid-cols-[280px_1fr] md:grid-rows-1">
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
            {showPrice ? (
              <ProductPriceStatus
                checkingPrice={checkingPrice}
                price={pricing.price}
                currency={pricing.currency}
                total={pricing.total}
                regularPrice={pricing.regularPrice}
              />
            ) : null}
          </div>
          <div className="store-scrollbar min-h-0 overflow-y-auto p-5 md:p-6">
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
            {detailsHtml ? (
              <RichHtml html={detailsHtml} className="rounded-[12px] bg-ink-800 p-4" />
            ) : (
              <p className="rounded-[12px] bg-ink-800 p-4 text-sm text-[#b9bdca]">
                No additional details provided for this package.
              </p>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type GiftPackageDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: number;
  pending: boolean;
  onGift: (recipient: string) => Promise<void>;
};

function GiftPackageDialog({
  open,
  onOpenChange,
  productId,
  pending,
  onGift,
}: GiftPackageDialogProps) {
  const [giftUsername, setGiftUsername] = useState("");
  const [giftError, setGiftError] = useState<string | null>(null);
  const bedrockRecipient = isBedrockUsername(giftUsername);

  function handleOpenChange(nextOpen: boolean): void {
    if (!nextOpen) {
      setGiftUsername("");
      setGiftError(null);
    }
    onOpenChange(nextOpen);
  }

  async function submitGift(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const recipient = giftUsername.trim();
    setGiftError(null);
    if (bedrockRecipient) return;
    if (!isMinecraftUsername(recipient)) {
      setGiftError(
        "Enter a valid recipient Minecraft username (3–16 letters, numbers, or underscores).",
      );
      return;
    }

    try {
      await onGift(recipient);
      handleOpenChange(false);
    } catch (actionError) {
      setGiftError(getErrorMessage(actionError, "Unable to add this gift. Please try again."));
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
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
          <form noValidate className="mt-5 rounded-[14px] bg-ink-850 p-4" onSubmit={submitGift}>
            <label htmlFor={`gift-username-${productId}`} className="sr-only">
              Recipient Minecraft username
            </label>
            <input
              id={`gift-username-${productId}`}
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
              pattern={MINECRAFT_USERNAME_HTML_PATTERN}
              aria-invalid={bedrockRecipient || Boolean(giftError)}
              aria-describedby={
                bedrockRecipient || giftError ? `gift-username-error-${productId}` : undefined
              }
              className="min-h-12 w-full rounded-xl border border-transparent bg-ink-800 px-4 font-black text-white outline-none transition placeholder:text-[#9da3b4] focus:ring-2 focus:ring-orange-pop"
            />
            {bedrockRecipient ? (
              <BedrockUsernameNotice id={`gift-username-error-${productId}`} />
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
                id={`gift-username-error-${productId}`}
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
  );
}
