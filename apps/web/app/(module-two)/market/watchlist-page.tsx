"use client";

import type { OverviewResponse } from "../../../lib/market";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { Watchlist } from "./watchlist";

export default function WatchlistPage({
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
  const overview = useMarketData<OverviewResponse>(
    "/api/market/overview",
    true,
    ["market", "watchlist"],
  );
  return (
    <MarketShell
      initialTheme={initialTheme}
      isGuest={isGuest}
      eyebrow="Investments / Watchlist"
      title="Your watchlist"
      description="Keep your research notes and price targets alongside the latest quotes."
    >
      <Watchlist
        overview={overview.data}
        loading={overview.loading}
        error={overview.error}
        onChanged={overview.refresh}
      />
    </MarketShell>
  );
}
