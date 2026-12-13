import { useEffect, useState } from "react";
import { useCart } from "@/components/store/cart-provider";
import { ProductCard } from "@/components/store/product-card";
import { getRankQuotesServer } from "@/lib/server-functions";
import type { Package, PackageQuote } from "@/lib/types";

type ProductGridProps = {
  products: Package[];
  quoteRanks: boolean;
};

export function ProductGrid({ products, quoteRanks }: ProductGridProps) {
  const { username } = useCart();
  const quoteUsername = quoteRanks ? username : null;
  return (
    <AccountProductGrid
      key={quoteUsername ?? "anonymous"}
      products={products}
      username={quoteUsername}
    />
  );
}

type AccountProductGridProps = {
  products: Package[];
  username: string | null;
};

function AccountProductGrid({ products, username }: AccountProductGridProps) {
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
