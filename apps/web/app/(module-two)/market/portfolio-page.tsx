"use client";

import type { PortfolioSummary } from "../../../lib/market";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { PortfolioSection } from "./portfolio";

export default function PortfolioPage({
  initialTheme,
  isGuest,
  initialDialog = null,
}: {
  initialTheme?: WorkspaceTheme;
  /**
   * Phase 6: server-known guest session (the cookie is httpOnly, so
   * the client cannot detect it) — the Ask FinVerse dock shows its
   * guest banner from this flag, the way Phase 5 did for the
   * dashboard Ask panel.
   */
  isGuest?: boolean;
  /** Item 6 (command palette deep-link): "holding" opens the add-holding form. */
  initialDialog?: string | null;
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
      eyebrow="Investments / Portfolio"
      title="Your portfolio"
      description="Track the value, returns and exposure of your holdings."
    >
      <PortfolioSection
        summary={summary.data}
        loading={summary.loading}
        error={summary.error}
        onRetry={summary.refresh}
        initialShowAdd={initialDialog === "holding"}
        isGuest={isGuest}
      />
    </MarketShell>
  );
}
