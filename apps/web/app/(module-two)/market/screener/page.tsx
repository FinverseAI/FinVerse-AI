import { Suspense } from "react";
import type { Metadata } from "next";
import { guardProfile } from "../../../../auth/profile-guard";
import { getGuestSession } from "../../../../lib/guest";
import { readWorkspaceTheme } from "../../../../lib/workspace-theme-server";
import ScreenerPage from "../screener-page";

export const metadata: Metadata = {
  title: "Smart Screener",
  robots: { index: false, follow: false },
  description:
    "Screen Indian equities by valuation, momentum, dividend yield and sector. Filters live in the URL.",
};

export const dynamic = "force-dynamic";

export default async function ScreenerRoutePage() {
  await guardProfile("market");
  return (
    <Suspense
      fallback={
        <p role="status" className="dash-panel">
          Loading screener…
        </p>
      }
    >
      <ScreenerPage
        initialTheme={await readWorkspaceTheme()}
        isGuest={(await getGuestSession()) !== null}
      />
    </Suspense>
  );
}
