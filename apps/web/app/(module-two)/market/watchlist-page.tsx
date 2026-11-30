"use client";

import type { AuthUser } from "../../../auth/types";
import type { OverviewResponse } from "../../../lib/market";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { Watchlist } from "./watchlist";

export default function WatchlistPage({
  user,
  initialTheme,
}: {
  user?: AuthUser;
  initialTheme?: WorkspaceTheme;
}) {
  const overview = useMarketData<OverviewResponse>(
    "/api/market/overview",
    true,
    ["market", "watchlist"],
  );
  return (
    <MarketShell
      user={user}
      initialTheme={initialTheme}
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
