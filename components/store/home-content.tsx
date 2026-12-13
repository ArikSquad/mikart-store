import { Link } from "@tanstack/react-router";
import { FileText, ShieldAlert, UserCheck } from "lucide-react";
import { SERVER_HOST, STORE_NAME } from "@/lib/constants";

export function HomeContent() {
  return (
    <div className="space-y-6">
      <section className="rounded-[14px] bg-ink-900 p-6 md:p-8">
        <p className="text-sm font-black uppercase text-cyan-pop">Welcome to</p>
        <h1 className="mt-1 text-4xl font-black tracking-normal">{STORE_NAME}</h1>
        <p className="mt-7 max-w-[880px] leading-7 text-[#c7cad6]">
          Welcome to our store, where you can find upgrades to support the server. We truly
          appreciate your help.
        </p>
        <h2 className="mt-6 text-2xl font-black">About MikArt Europe</h2>
        <p className="mt-3 max-w-[880px] leading-7 text-[#c7cad6]">
          We are a small team from Europe that hosts and codes projects for everybody to enjoy. All
          these projects, servers and code are only possible because of the community&apos;s help!
        </p>
        <p className="mt-4 text-[#c7cad6]">
          Join the Minecraft server using the IP{" "}
          <span className="rounded-[6px] bg-[#123550] px-2 py-1 font-mono text-cyan-pop">
            {SERVER_HOST}
          </span>
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="flex flex-col rounded-[14px] bg-ink-900 p-6">
          <h2 className="flex items-center gap-3 text-xl font-black text-[#ff3838]">
            <ShieldAlert size={22} className="fill-[#ff3838]/20" />
            Refund Policy
          </h2>
          <p className="mt-4 mb-6 leading-6 text-[#c7cad6]">
            All payments are <strong className="text-white">final</strong> and{" "}
            <strong className="text-white">non-refundable</strong>. Attempting a chargeback or
            opening a PayPal dispute will result in permanent and irreversible banishment from all
            of our servers, and other stores.
          </p>
          <Link
            to="/terms"
            className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-current bg-[#ff3838]/10 px-4 font-bold text-[#ff3838] transition hover:bg-[#ff3838]/20 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <FileText size={16} aria-hidden="true" />
            Terms &amp; Conditions
          </Link>
        </section>

        <section className="flex flex-col rounded-[14px] bg-ink-900 p-6">
          <h2 className="flex items-center gap-3 text-xl font-black text-cyan-pop">
            <UserCheck size={22} className="fill-cyan-pop/20" />
            Privacy Policy
          </h2>
          <p className="mt-4 mb-6 leading-6 text-[#c7cad6]">
            Your browser remembers your Minecraft username and basket for your next visit. Tebex
            handles checkout and payments over a{" "}
            <strong className="text-white">secure, encrypted connection</strong>.
          </p>
          <Link
            to="/terms/privacy"
            className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-current bg-cyan-pop/10 px-4 font-bold text-cyan-pop transition hover:bg-cyan-pop/20 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <FileText size={16} aria-hidden="true" />
            Privacy Policy
          </Link>
        </section>
      </div>
    </div>
  );
}
