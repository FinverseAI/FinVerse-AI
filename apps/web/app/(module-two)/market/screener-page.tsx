"use client";

import type { AuthUser } from "../../../auth/types";
import type { ScreenResponse } from "../../../lib/rag";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { MarketShell } from "./market-shell";
import { useMarketData } from "./market-data";
import { ScreenerSection } from "./screener";

export default function ScreenerPage({
  user,
  initialTheme,
}: {
  user?: AuthUser;
  initialTheme?: WorkspaceTheme;
}) {
  const snapshot = useMarketData<ScreenResponse>("/api/rag/screen", true, [
    "market",
  ]);
  return (
    <MarketShell
      user={user}
      initialTheme={initialTheme}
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
