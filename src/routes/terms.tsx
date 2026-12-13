import { createFileRoute } from "@tanstack/react-router";
import { PolicyPage } from "@/components/store/policy-page";
import { STORE_NAME } from "@/lib/constants";
import { getStorefrontServer } from "@/lib/server-functions";
import { getTebexPolicyServer } from "@/lib/tebex-policies";

const title = "Tebex Terms & Conditions";

export const Route = createFileRoute("/terms")({
  loader: async () => {
    const [data, html] = await Promise.all([
      getStorefrontServer(),
      getTebexPolicyServer({ data: "terms" }),
    ]);
    return { data, html };
  },
  head: () => ({ meta: [{ title: `${title} — ${STORE_NAME}` }] }),
  component: LegalPage,
});

function LegalPage() {
  const { data, html } = Route.useLoaderData();
  return <PolicyPage data={data} html={html} title={title} />;
}
