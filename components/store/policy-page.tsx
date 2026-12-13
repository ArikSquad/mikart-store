import { StoreShell } from "@/components/store/store-shell";
import type { Storefront } from "@/lib/types";

export function PolicyPage({
  data,
  title,
  html,
}: {
  data: Storefront;
  title: string;
  html: string;
}) {
  return (
    <StoreShell data={data} activeSlug="terms">
      <article className="rounded-2xl bg-ink-900 p-6">
        <h1 className="text-2xl font-black">{title}</h1>
        <div
          className="mt-4 overflow-x-auto break-words leading-6 text-[#c7cad6] [&_a]:text-cyan-pop [&_a]:underline [&_h2]:mt-6 [&_h2]:text-xl [&_h3]:mt-5 [&_h3]:text-lg [&_:is(h2,h3,strong)]:font-bold [&_:is(h2,h3,strong)]:text-white [&_li]:mt-2 [&_ol]:list-[revert] [&_p]:mt-3 [&_table]:mt-4 [&_:is(td,th)]:border [&_:is(td,th)]:border-ink-700 [&_:is(td,th)]:p-2 [&_ul]:list-disc [&_:is(ol,ul)]:pl-6"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </article>
    </StoreShell>
  );
}
