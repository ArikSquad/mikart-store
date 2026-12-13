import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  BadgeDollarSign,
  Box,
  Crown,
  Gift,
  Home,
  Newspaper,
  PlayCircle,
  Server,
  Star,
  Target,
  Users,
} from "lucide-react";
import { RichHtml } from "@/components/store/rich-html";
import { Image } from "@/components/ui/image";
import { MC_HEADS_BASE_URL, MINECRAFT_ADD_SERVER_URL } from "@/lib/constants";
import { getServerStatusServer } from "@/lib/server-functions";
import type { Category, MinecraftServerStatus, Module } from "@/lib/types";
import { cn, formatMoney, getCategorySlug } from "@/lib/utils";

type SidebarProps = {
  categories: Category[];
  modules: Module[];
  currency: string;
  activeSlug: string;
};

export function Sidebar({ categories, modules, currency, activeSlug }: SidebarProps) {
  return (
    <aside className="hidden h-fit w-[392px] shrink-0 rounded-none bg-ink-900 px-6 py-8 lg:block lg:rounded-[18px] xl:px-8">
      <ServerButton />
      <Link
        to="/"
        className="mx-auto mt-8 block h-[250px] w-[250px] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-pop"
        aria-label="MikArt home"
      >
        <Image
          src="/logo.png"
          alt="MikArt"
          width={250}
          height={250}
          className="h-full w-full rounded-md object-cover"
        />
      </Link>

      <nav className="mt-6 space-y-2" aria-label="Store categories">
        <Link
          to="/"
          aria-current={activeSlug === "home" ? "page" : undefined}
          className={cn(
            "flex h-[60px] items-center gap-5 rounded-[14px] px-6 text-[15px] font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-pop",
            activeSlug === "home"
              ? "border-2 border-cyan-pop bg-[#123550] text-cyan-pop"
              : "text-[#d9dbe3] hover:bg-ink-850 hover:text-white",
          )}
        >
          <Home
            size={19}
            className={activeSlug === "home" ? "fill-cyan-pop/25" : "text-[#9fa4b3]"}
            strokeWidth={3}
          />
          Home
        </Link>
        {categories.map((category) => {
          const slug = getCategorySlug(category);
          if (slug === "home") return null;

          const Icon = slug.includes("crate") ? Box : slug.includes("rank") ? Crown : Newspaper;
          const active = activeSlug === slug;
          return (
            <Link
              key={category.id}
              to="/category/$slug"
              params={{ slug }}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-[60px] items-center gap-5 rounded-[14px] px-6 text-[15px] font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-pop",
                active
                  ? "border-2 border-cyan-pop bg-[#123550] text-cyan-pop"
                  : "text-[#d9dbe3] hover:bg-ink-850 hover:text-white",
              )}
            >
              <Icon
                size={19}
                className={active ? "fill-cyan-pop/25" : "text-[#9fa4b3]"}
                strokeWidth={3}
              />
              {category.name}
            </Link>
          );
        })}
      </nav>

      <div className="mt-8 space-y-6">
        {modules.map((module) => (
          <SidebarModuleCard key={module.id} module={module} currency={currency} />
        ))}
      </div>
    </aside>
  );
}

function SidebarModuleCard({ module, currency }: { module: Module; currency: string }) {
  if (module.type === "top_customer") {
    const avatarId = encodeURIComponent(module.data.username_id || module.data.username);
    return (
      <section className="rounded-[14px] bg-ink-800 p-6">
        <h2 className="flex items-center gap-3 text-xl font-black">
          <Star size={24} className="fill-white" />
          {module.data.header}
        </h2>
        <div className="mt-4 flex items-center gap-4">
          <div className="grid h-[136px] w-20 place-items-center overflow-hidden rounded-[12px] bg-ink-950">
            <Image
              src={`${MC_HEADS_BASE_URL}/body/${avatarId}/96`}
              alt=""
              width={80}
              height={112}
              className="h-[112px] object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-lg font-black">{module.data.username}</p>
            <p className="text-[15px] text-[#c3c6d2]">
              {module.data.total !== undefined && module.data.total > 0
                ? `Paid ${formatMoney(module.data.total, currency)} this year.`
                : "Paid the most this year."}
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (module.type === "recent_payments") {
    const payments = module.data.payments.slice(0, 5);
    return (
      <section className="rounded-[14px] bg-ink-800 p-6">
        <h2 className="flex items-center gap-3 text-xl font-black">
          <Users size={24} />
          {module.data.header}
        </h2>
        {payments.length === 0 ? (
          <p className="mt-3 text-sm text-[#c3c6d2]">No recent payments yet.</p>
        ) : (
          <div className="mt-4 flex gap-2">
            {payments.map((payment, index) => {
              const avatarId = encodeURIComponent(payment.username_id || payment.username);
              const avatarUrl = `${MC_HEADS_BASE_URL}/avatar/${avatarId}/48`;
              return (
                <div
                  key={`${payment.username_id}-${payment.username}-${payment.created_at ?? "payment"}-${index}`}
                  className="group relative"
                >
                  <Image
                    src={avatarUrl}
                    alt={payment.username}
                    width={40}
                    height={40}
                    className="h-10 w-10 rounded-[8px] bg-ink-950 transition group-hover:-translate-y-1 group-hover:rotate-[-5deg]"
                  />
                  <div className="pointer-events-none absolute bottom-[52px] left-1/2 z-20 hidden min-w-[230px] -translate-x-1/2 items-center gap-3 rounded-[12px] bg-ink-900 p-3 shadow-2xl group-hover:flex">
                    <Image
                      src={avatarUrl}
                      alt=""
                      width={40}
                      height={40}
                      className="h-10 w-10 rounded-[8px]"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-black">{payment.username}</p>
                      {payment.price != null ? (
                        <p className="text-xs text-[#aeb3c4]">
                          {formatMoney(payment.price, payment.currency ?? currency)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  if (module.type === "textbox") {
    return (
      <section className="rounded-[14px] bg-ink-800 p-6">
        <h2 className="mb-3 flex items-center gap-3 text-xl font-black">
          <Newspaper size={22} />
          {module.data.header}
        </h2>
        <RichHtml html={module.data.text} />
      </section>
    );
  }

  if (module.type === "featured_package") {
    return (
      <section className="rounded-[14px] bg-ink-800 p-6">
        <h2 className="mb-4 flex items-center gap-3 text-xl font-black">
          <BadgeDollarSign size={22} />
          {module.data.header}
        </h2>
        {module.data.package.image ? (
          <Image
            src={module.data.package.image}
            alt=""
            width={350}
            height={96}
            className="mb-4 h-24 w-full rounded-[10px] bg-ink-950 object-contain"
          />
        ) : null}
        <p className="font-black">{module.data.package.name}</p>
        <p className="mt-1 text-sm text-[#c3c6d2]">
          {formatMoney(module.data.package.total_price, module.data.package.currency)}
        </p>
      </section>
    );
  }

  if (module.type === "server_status") {
    return (
      <section className="rounded-[14px] bg-ink-800 p-6">
        <h2 className="flex items-center gap-3 text-xl font-black">
          <Server size={22} />
          {module.data.header}
        </h2>
        <p
          className={cn(
            "mt-3 font-black",
            module.data.online ? "text-[#42e95d]" : "text-[#ff4545]",
          )}
        >
          {module.data.online ? "Online" : "Offline"}
        </p>
        {module.data.players ? (
          <p className="text-sm text-[#c3c6d2]">
            {module.data.players.online}/{module.data.players.max} players
          </p>
        ) : null}
      </section>
    );
  }

  if (module.type === "giftcard_balance") {
    return (
      <section className="rounded-[14px] bg-ink-800 p-6">
        <h2 className="flex items-center gap-3 text-xl font-black">
          <Gift size={22} />
          {module.data.header}
        </h2>
        <p className="mt-3 text-sm text-[#c3c6d2]">Apply a gift card from the basket drawer.</p>
      </section>
    );
  }

  return <GoalModule module={module} />;
}

function GoalModule({
  module,
}: {
  module: Extract<Module, { type: "payment_goal" | "community_goal" }>;
}) {
  const percent = Number.isFinite(module.data.percentage)
    ? Math.min(100, Math.max(0, module.data.percentage))
    : 0;
  const displayPercent = Math.round(percent * 10) / 10;

  return (
    <section className="rounded-[14px] bg-ink-800 p-6">
      <h2 className="flex items-center gap-3 text-xl font-black">
        <Target size={22} />
        {module.data.header}
      </h2>
      <div className="mt-4 h-3 overflow-hidden rounded-full bg-ink-950">
        <div
          className={cn(
            "h-full rounded-full bg-cyan-pop",
            module.data.bar_style === "striped" && "goal-bar-striped",
            module.data.bar_style === "striped" && module.data.bar_animated && "goal-bar-animated",
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-2 text-sm font-black text-cyan-pop">{displayPercent}% complete</p>
    </section>
  );
}

function ServerButton() {
  const [status, setStatus] = useState<MinecraftServerStatus | null>(null);

  useEffect(() => {
    let active = true;

    async function loadStatus(): Promise<void> {
      try {
        const payload = await getServerStatusServer();
        if (active) setStatus(payload);
      } catch {
        if (active) setStatus({ online: false, players: 0 });
      }
    }

    void loadStatus();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadStatus();
      }
    }, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const serverLabel =
    status === null ? "Checking..." : status.online ? `${status.players} Online` : "Offline";

  return (
    <a
      href={MINECRAFT_ADD_SERVER_URL}
      className="mx-auto flex h-[70px] max-w-[345px] flex-col items-center justify-center rounded-[16px] border-2 border-orange-pop bg-[#302525] text-orange-pop transition hover:bg-[#3a2a23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-pop"
    >
      <span className="inline-flex items-center gap-2 text-[15px] font-black">
        <PlayCircle size={17} className="fill-orange-pop" />
        Play Now
      </span>
      <span className="mt-1 rounded-[8px] bg-[#493020] px-3 py-0.5 text-[11px] font-black uppercase">
        {serverLabel}
      </span>
    </a>
  );
}
