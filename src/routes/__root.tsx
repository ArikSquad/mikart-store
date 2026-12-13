import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import type { ReactNode } from "react";
import {
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useRouter,
} from "@tanstack/react-router";
import styles from "@/app/globals.css?url";
import { CartDrawer } from "@/components/store/cart-drawer";
import { CartProvider } from "@/components/store/cart-provider";
import { Button } from "@/components/ui/button";
import { STORE_NAME } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: STORE_NAME },
      {
        name: "description",
        content: "Webstore for MikArt Europe's Minecraft Server.",
      },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFound,
  errorComponent: RootError,
});

function RootComponent() {
  return (
    <RootDocument>
      <CartProvider>
        <Outlet />
        <CartDrawer />
      </CartProvider>
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-ink-800 p-6 text-white">
      <section className="rounded-[14px] bg-ink-900 p-8 text-center">
        <p className="text-sm font-black uppercase text-cyan-pop">404</p>
        <h1 className="mt-2 text-3xl font-black">Page not found</h1>
        <Button asChild className="mt-6">
          <Link to="/">Back home</Link>
        </Button>
      </section>
    </main>
  );
}

function RootError({ error }: { error: unknown }) {
  const router = useRouter();
  const message = getErrorMessage(error, "The store is temporarily unavailable. Please try again.");

  return (
    <main className="grid min-h-screen place-items-center bg-ink-800 p-6 text-white">
      <section className="w-full max-w-[520px] rounded-[14px] bg-ink-900 p-8 text-center">
        <p className="text-sm font-black uppercase text-orange-pop">Store unavailable</p>
        <h1 className="mt-2 text-3xl font-black">Something went wrong</h1>
        <p className="mt-3 text-sm text-[#c7cad6]">{message}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button type="button" onClick={() => void router.invalidate()}>
            Try again
          </Button>
          <Button asChild variant="orange">
            <Link to="/">Back home</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
