import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import { Account } from "@/components/layout/account";
import { GuestHeader } from "@/components/layout/guest-header";
import { Footer } from "@/components/layout/footer";
import { SearchBox } from "@/components/layout/global-search";
import { Logo } from "@/components/layout/logo";
import { SessionWatch } from "@/components/layout/session-watch";
import { MenuButton, NavLinks, TabBar } from "@/components/layout/nav";
import { ToastProvider } from "@/components/ui/toast";
import { authMode } from "@/lib/env";
import { SITE } from "@/lib/site";
import { authTheme } from "@/components/account/auth-theme";
import { LocalSetup } from "@/components/layout/local-setup";
import { hasSession } from "@/server/auth/session";
import { setupAllowed, setupStatus } from "@/server/local-setup";
import "./globals.css";

// Every page reads the database, so nothing is prerendered at build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: `${SITE.name}: ${SITE.tagline}`, template: `%s | ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  authors: [{ name: SITE.developer.name, url: SITE.developer.portfolio }],
  icons: { icon: "/icon.svg", apple: "/brand/apple-touch-icon.png" },
  openGraph: { type: "website", siteName: SITE.name, title: `${SITE.name}: ${SITE.tagline}`, description: SITE.description },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#101312", colorScheme: "dark" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const setup = setupAllowed() ? await setupStatus() : null;
  if (setup?.needed) {
    return (
      <html lang="en">
        <body><LocalSetup initial={setup} /></body>
      </html>
    );
  }
  const mode = authMode();
  // Without an account there is the landing page, sign-in and the credits. With no sign-in set up at all, the site stays open.
  const member = mode === "off" || (await hasSession());
  const skip = (
    <a href="#main" className="sr-only z-[70] rounded-control bg-lime px-4 py-3 font-semibold text-lime-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
      Skip to content
    </a>
  );
  const shell = !member ? (
    <ToastProvider>
      {skip}
      <GuestHeader />
      <main id="main" tabIndex={-1} className="min-h-[70dvh] outline-none">
        {children}
      </main>
      <Footer guest />
    </ToastProvider>
  ) : (
    <ToastProvider>
      {skip}
      <div className="xl:grid xl:grid-cols-[14rem_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh flex-col gap-5 overflow-y-auto border-r border-line px-3 py-4 xl:flex">
          <div className="px-2">
            <Logo />
          </div>
          <nav aria-label="Main">
            <NavLinks />
          </nav>
        </aside>
        <div className="min-w-0">
          <header className="sticky top-0 z-40 border-b border-line bg-canvas">
            <div className="wrap flex min-h-16 flex-wrap items-center gap-x-3 gap-y-0 py-2 md:flex-nowrap">
              <div className="hidden md:block xl:hidden">
                <MenuButton variant="icon" />
              </div>
              <div className="mr-auto xl:hidden">
                <Logo />
              </div>
              <SearchBox className="order-last w-full pb-1 pt-1 md:order-none md:w-full md:max-w-md xl:mr-auto" />
              <Suspense fallback={<div className="size-9" />}>
                <Account />
              </Suspense>
            </div>
          </header>
          <main id="main" tabIndex={-1} className="min-h-[70dvh] outline-none">
            {children}
          </main>
          <Footer />
        </div>
      </div>
      <TabBar />
    </ToastProvider>
  );
  const Provider = mode === "clerk" ? (await import("@clerk/nextjs")).ClerkProvider : null;
  return (
    <html lang="en">
      <body>{Provider ? <Provider dynamic signInUrl="/sign-in" signUpUrl="/sign-up" appearance={authTheme}><SessionWatch member={member} />{shell}</Provider> : shell}</body>
    </html>
  );
}
