"use client";

import type { ScreenResponse } from "../../../lib/rag";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { ScreenerSection } from "./screener";

export default function ScreenerPage({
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
  const snapshot = useMarketData<ScreenResponse>("/api/rag/screen", true, [
    "market",
  ]);
  return (
    <MarketShell
      initialTheme={initialTheme}
      isGuest={isGuest}
      eyebrow="Investments / Screener"
      title="Smart screener"
      description="Find stocks by valuation, momentum and moving-average trend."
    >
      <ScreenerSection
        snapshot={snapshot.data}
        snapshotError={snapshot.error}
        onRetry={snapshot.refresh}
      />
    </MarketShell>
  );
}
