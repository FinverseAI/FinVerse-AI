import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import "./globals.css";
import { webOrigin } from "../lib/env";
import { PreferencesProvider } from "../lib/density";
import { ToastProvider } from "../lib/toast";
import { AppShell } from "../components/app-shell";
import PageTransition from "../components/page-transition";
import { ServiceWorkerRegistration } from "../components/service-worker";
import { AiChatProvider, GlobalAiChat } from "../components/global-ai-chat";

const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  metadataBase: new URL(webOrigin()),
  title: {
    default: "FinVerse | Personal finance and stock intelligence",
    template: "%s | FinVerse",
  },
  description:
    "Budget in rupees, research Indian stocks, and ask FinVerse AI for explanations backed by your records and market data.",
  // Week 6: installed-app name and icon on iPhone and iPad.
  appleWebApp: { capable: true, title: "FinVerse", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  openGraph: {
    title: "FinVerse | Personal finance and stock intelligence",
    description:
      "Budget in rupees, research Indian stocks, and ask FinVerse AI for explanations backed by your records and market data.",
    siteName: "FinVerse",
    type: "website",
    locale: "en_IN",
  },
  twitter: {
    card: "summary",
    title: "FinVerse | Personal finance and stock intelligence",
    description:
      "Manage your money, research Indian stocks, and ask FinVerse AI what’s behind the numbers.",
  },
};

export const viewport: Viewport = { themeColor: "#FAF6EC" };

/**
 * Apply the stored theme/density before first paint (no flash).
 * Phase 1 — Forest & Volt: LIGHT is the default canvas. The stored
 * preference wins (System resolves against the OS here); a dashboard
 * cookie left by an earlier session is honoured next; with neither,
 * the page starts light.
 */
function ThemeInitScript({ nonce }: { nonce: string | undefined }) {
  return (
    <script
      nonce={nonce}
      dangerouslySetInnerHTML={{
        __html: `(function(){try{var pref=localStorage.getItem("finverse-theme");var theme;if(pref==="light"||pref==="dark")theme=pref;else if(pref==="system")theme=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";else{var t=document.cookie.match(/(?:^|; )finverse-dashboard-theme=([^;]*)/);theme=t&&t[1]==="dark"?"dark":"light";}document.documentElement.dataset.theme=theme;var d=localStorage.getItem("finverse-density");if(d==="compact"||d==="comfortable")document.documentElement.dataset.density=d;}catch(e){}})();`,
      }}
    />
  );
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // P3: the per-request CSP nonce from proxy.ts. Reading a request
  // header makes every page render per request, which a nonce needs
  // (a page built ahead of time has no request to take a nonce from).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // Phase 6: suppressHydrationWarning — the before-paint theme
    // script above sets data-theme/data-density on <html> from
    // localStorage/the theme cookie before React hydrates, so the
    // client DOM legitimately carries attributes the server HTML
    // never rendered. React owns nothing here; the script is the
    // source of truth, and without the suppression every page logs
    // a hydration-mismatch warning for that one attribute.
    <html lang="en" suppressHydrationWarning>
      <body className={geistMono.variable}>
        <ThemeInitScript nonce={nonce} />
        <ServiceWorkerRegistration />
        <PreferencesProvider>
          <ToastProvider>
            {/* Fix 7 — the global AI chat: the provider owns the
              sidebar's open state; the right-edge tag (rendered by
              GlobalAiChat) is its only entry point, on every route. */}
            <AiChatProvider>
              <AppShell />
              {/* Fix 10 — Awwwards page transition: every route
                change enters with a short fade + rise. The wrapper
                is a plain div — no layout styles — so the shell and
                the pages lay out exactly as before. */}
              <PageTransition>{children}</PageTransition>
              <GlobalAiChat />
            </AiChatProvider>
          </ToastProvider>
        </PreferencesProvider>
      </body>
    </html>
  );
}
