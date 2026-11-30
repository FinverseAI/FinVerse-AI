"use client";

import { useSearchParams } from "next/navigation";
import type { OverviewResponse } from "../../../lib/market";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { AlertsManager } from "./alerts-manager";

export default function AlertsPage({
  initialTheme,
  isGuest,
}: {
  initialTheme?: WorkspaceTheme;
  /**
   * Phase 6: server-known guest session (the cookie is httpOnly, so
   * the client cannot detect it) — the Ask FinVerse dock shows its
   * guest banner from this flag, the way Phase 5 did for the
   * dashboard Ask panel.
   */
  isGuest?: boolean;
}) {
  const searchParams = useSearchParams();
  const overview = useMarketData<OverviewResponse>(
    "/api/market/overview",
    true,
    ["market", "watchlist"],
  );
  return (
    <MarketShell
      initialTheme={initialTheme}
      isGuest={isGuest}
      eyebrow="Investments / Price alerts"
      title="Price alerts"
      description="Create and manage price alerts, and see which ones have fired."
    >
      <AlertsManager
        overview={overview.data}
        loading={overview.loading}
        error={overview.error}
        onChanged={overview.refresh}
        initialSymbol={searchParams.get("symbol")}
      />
    </MarketShell>
  );
}
