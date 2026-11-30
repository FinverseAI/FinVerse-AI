"use client";

import type { PortfolioSummary } from "../../../lib/market";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { OptimizerSection } from "./optimizer";

export default function OptimizerPage({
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
  const summary = useMarketData<PortfolioSummary>(
    "/api/market/portfolio/summary",
    true,
    ["holdings", "portfolio", "market"],
  );
  return (
    <MarketShell
      initialTheme={initialTheme}
      isGuest={isGuest}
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
