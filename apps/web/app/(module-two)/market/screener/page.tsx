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
        <div className="grid gap-3" role="status" aria-label="Loading screener">
          <div className="fv-skeleton-text w-1/4" aria-hidden="true" />
          <div className="flex flex-wrap gap-2" aria-hidden="true">
            <div className="fv-skeleton h-9 w-32" />
            <div className="fv-skeleton h-9 w-32" />
            <div className="fv-skeleton h-9 w-32" />
          </div>
          <div className="grid gap-2">
            <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
            <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
            <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
            <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
            <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
          </div>
          <span className="sr-only">Loading screener…</span>
        </div>
      }
    >
      <ScreenerPage
        initialTheme={await readWorkspaceTheme()}
        isGuest={(await getGuestSession()) !== null}
      />
    </Suspense>
  );
}
