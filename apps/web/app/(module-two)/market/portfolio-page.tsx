"use client";

import type { AuthUser } from "../../../auth/types";
import type { PortfolioSummary } from "../../../lib/market";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { PortfolioSection } from "./portfolio";

export default function PortfolioPage({
  user,
  initialTheme,
}: {
  user?: AuthUser;
  initialTheme?: WorkspaceTheme;
}) {
  const summary = useMarketData<PortfolioSummary>(
    "/api/market/portfolio/summary",
    true,
    ["holdings", "portfolio", "market"],
  );
  return (
    <MarketShell
      user={user}
      initialTheme={initialTheme}
      eyebrow="Investments / Portfolio"
      title="Your portfolio"
      description="Track the value, returns and exposure of your holdings."
    >
      <PortfolioSection
        summary={summary.data}
        loading={summary.loading}
        error={summary.error}
        onRetry={summary.refresh}
      />
    </MarketShell>
  );
}
