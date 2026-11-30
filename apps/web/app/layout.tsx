import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { webOrigin } from "../lib/env";
import { PreferencesProvider } from "../lib/density";
import { ToastProvider } from "../lib/toast";
import { AppShell } from "../components/app-shell";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
});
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

export const viewport: Viewport = { themeColor: "#141518" };

/** Apply the stored theme/density before first paint (no flash). */
function ThemeInitScript() {
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: `(function(){try{var t=document.cookie.match(/(?:^|; )finverse-dashboard-theme=([^;]*)/);var theme=t?t[1]:localStorage.getItem("finverse-theme");if(theme==="light"||theme==="dark")document.documentElement.dataset.theme=theme;var d=localStorage.getItem("finverse-density");if(d==="compact"||d==="comfortable")document.documentElement.dataset.density=d;}catch(e){}})();`,
      }}
    />
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <ThemeInitScript />
        <PreferencesProvider>
          <ToastProvider>
            <AppShell />
            {children}
          </ToastProvider>
        </PreferencesProvider>
      </body>
    </html>
  );
}
