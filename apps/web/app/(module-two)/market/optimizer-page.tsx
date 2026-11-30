"use client";

import type { AuthUser } from "../../../auth/types";
import type { PortfolioSummary } from "../../../lib/market";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { OptimizerSection } from "./optimizer";

export default function OptimizerPage({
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
      eyebrow="Investments / Optimizer"
      title="Optimizer"
      description="Explore how changes to your holdings affect portfolio allocation."
    >
      <OptimizerSection
        holdings={summary.data?.holdings ?? []}
        loading={summary.loading}
        error={summary.error}
        onRetry={summary.refresh}
      />
    </MarketShell>
  );
}
