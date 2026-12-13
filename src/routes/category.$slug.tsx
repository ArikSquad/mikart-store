import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ProductGrid } from "@/components/store/product-grid";
import { RichHtml } from "@/components/store/rich-html";
import { StoreSkeleton } from "@/components/store/skeletons";
import { StoreShell } from "@/components/store/store-shell";
import { Button } from "@/components/ui/button";
import { STORE_NAME } from "@/lib/constants";
import { getStorefrontServer } from "@/lib/server-functions";
import { getCategorySlug } from "@/lib/utils";

export const Route = createFileRoute("/category/$slug")({
  loader: async ({ params }) => {
    const data = await getStorefrontServer();
    const category = data.categories.find((item) => getCategorySlug(item) === params.slug);
    if (!category) throw notFound();
    return { data, category };
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData ? `${loaderData.category.name} — ${STORE_NAME}` : STORE_NAME,
      },
    ],
  }),
  pendingComponent: CategoryPending,
  notFoundComponent: CategoryNotFound,
  component: CategoryPage,
});

function CategoryPage() {
  const { data, category } = Route.useLoaderData();
  const { slug } = Route.useParams();

  return (
    <StoreShell data={data} activeSlug={slug}>
      <div className="space-y-6">
        <section className="rounded-[14px] bg-ink-900 p-6">
          <h1 className="text-3xl font-black">{category.name}</h1>
          <RichHtml html={category.description} className="mt-2" />
        </section>
        <ProductGrid products={category.packages ?? []} quoteRanks={slug === "ranks"} />
      </div>
    </StoreShell>
  );
}

function CategoryPending() {
  return (
    <div className="min-h-screen bg-ink-800 px-4 py-8 md:px-6">
      <div className="mx-auto max-w-[984px] space-y-6">
        <div className="h-28 animate-pulse rounded-[14px] bg-ink-900" />
        <StoreSkeleton />
      </div>
    </div>
  );
}

function CategoryNotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-ink-800 p-6 text-white">
      <section className="rounded-[14px] bg-ink-900 p-8 text-center">
        <p className="text-sm font-black uppercase text-cyan-pop">404</p>
        <h1 className="mt-2 text-3xl font-black">Category not found</h1>
        <Button asChild className="mt-6">
          <Link to="/">Back home</Link>
        </Button>
      </section>
    </main>
  );
}
