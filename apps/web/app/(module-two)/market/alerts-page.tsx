"use client";

import { useSearchParams } from "next/navigation";
import type { AuthUser } from "../../../auth/types";
import type { OverviewResponse } from "../../../lib/market";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { AlertsManager } from "./alerts-manager";

export default function AlertsPage({
  user,
  initialTheme,
}: {
  user?: AuthUser;
  initialTheme?: WorkspaceTheme;
}) {
  const searchParams = useSearchParams();
  const overview = useMarketData<OverviewResponse>(
    "/api/market/overview",
    true,
    ["market", "watchlist"],
  );
  return (
    <MarketShell
      user={user}
      initialTheme={initialTheme}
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
