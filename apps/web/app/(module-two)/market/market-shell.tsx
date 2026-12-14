"use client";

import "./market.css";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { useWorkspaceTheme } from "../../(module-one)/dashboard/navigation";
import styles from "../../(module-one)/dashboard/dashboard.module.css";

import { MarketwatchRail } from "../../../components/marketwatch-rail";
import { useGuest } from "../../../components/guest";
import { MarketDemoContext } from "./market-demo";

/**
 * Market shell — Phase 1: the floating pill nav (root AppShell)
 * replaces the sidebar, so this shell is now just the page header over
 * the market content (with the watchlist rail alongside it). Sign-out
 * lives in the header account menu. The theme still seeds from the
 * server cookie and follows the header toggle (navigation.tsx).
 */
export function MarketShell({
  initialTheme = "light",
  eyebrow,
  title,
  description,
  isGuest,
  children,
}: {
  initialTheme?: WorkspaceTheme;
  eyebrow: string;
  title: string;
  /** Optional header subtitle; omitted on /market and /market/portfolio. */
  description?: string;
  /**
   * Phase 6: server-known guest session, passed down from the market
   * pages — the Ask FinVerse dock shows its guest banner from this
   * flag (the guest cookie is httpOnly, so the dock cannot read it
   * itself). The way Phase 5 did for the dashboard Ask panel.
   */
  isGuest?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  // Stock detail highlights its symbol in the rail; other pages pass none.
  const activeSymbol = pathname?.startsWith("/market/stock/")
    ? decodeURIComponent(pathname.split("/")[3] ?? "")
    : undefined;
  const { theme } = useWorkspaceTheme(initialTheme);
  // Pages that know the guest session pass it; the rest fall back to
  // the server's own guest check, so every market page labels demo
  // prices honestly.
  const guestCheck = useGuest();
  const demo = isGuest === true || guestCheck;

  return (
    <div
      data-theme={theme}
      className={`${styles.root} dashboard market-workspace min-h-screen bg-dash-bg font-sans text-on-canvas`}
    >
      <a
        href="#market-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-20 focus:z-50 focus:rounded-lg focus:bg-dash-accent focus:p-3 focus:text-dash-bg"
      >
        Skip to market
      </a>
      <div className={styles.trackerBody}>
        <main id="market-content" className={`${styles.trackerMain} space-y-3`}>
          <header className="market-intro">
            <p className="finance-panel-title">{eyebrow}</p>
            <h1>{title}</h1>
            {description && (
              <p className="text-on-canvas-muted text-sm leading-6">
                {description}
              </p>
            )}
          </header>
          {demo && (
            <p
              role="status"
              className="rounded-xl border border-fv-hairline bg-fv-sage px-3 py-2 text-sm leading-6 text-fv-ink"
            >
              <span className="font-semibold">Demo prices.</span> These are
              sample figures for the guest demo, not live market data. Create an
              account to see live, 15-minute-delayed prices.
            </p>
          )}
          <div className="grid items-start gap-3 xl:grid-cols-[17rem_minmax(0,1fr)]">
            <div className="order-2 min-w-0 xl:sticky xl:top-32 xl:order-1">
              <MarketwatchRail activeSymbol={activeSymbol} />
            </div>
            <div className="order-1 min-w-0 space-y-3 xl:order-2">
              <MarketDemoContext.Provider value={demo}>
                {children}
              </MarketDemoContext.Provider>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
