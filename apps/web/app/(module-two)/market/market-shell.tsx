"use client";

import "./market.css";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { useWorkspaceTheme } from "../../(module-one)/dashboard/navigation";
import styles from "../../(module-one)/dashboard/dashboard.module.css";

import { MarketwatchRail } from "../../../components/marketwatch-rail";
import { PageCustomizer } from "../../../components/page-customizer";
import { AskFinverseDock } from "./ai-dock";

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
  description: string;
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
            <p className="text-on-canvas-muted text-sm leading-6">
              {description}
            </p>
          </header>
          <div className="grid items-start gap-3 xl:grid-cols-[17rem_minmax(0,1fr)]">
            <div className="order-2 min-w-0 xl:sticky xl:top-[4.5rem] xl:order-1">
              <MarketwatchRail activeSymbol={activeSymbol} />
            </div>
            <div className="order-1 min-w-0 space-y-3 xl:order-2">
              {children}
            </div>
          </div>
        </main>
      </div>
      <AskFinverseDock guest={isGuest} />
      <PageCustomizer />
    </div>
  );
}
