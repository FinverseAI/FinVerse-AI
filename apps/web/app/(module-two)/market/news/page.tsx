import { Suspense } from "react";
import type { Metadata } from "next";
import { guardProfile } from "../../../../auth/profile-guard";
import { getGuestSession } from "../../../../lib/guest";
import { readWorkspaceTheme } from "../../../../lib/workspace-theme-server";
import { NewsPage } from "./news-page";

export const metadata: Metadata = {
  title: "Market news",
  robots: { index: false, follow: false },
  description:
    "Market, earnings and economy headlines across the NIFTY 50 large-caps, with sentiment per headline.",
};

export const dynamic = "force-dynamic";

export default async function NewsRoutePage() {
  await guardProfile("market");
  return (
    <Suspense
      fallback={
        <div className="grid gap-3" role="status" aria-label="Loading news">
          <div className="fv-skeleton-text w-1/4" aria-hidden="true" />
          <div className="flex flex-wrap gap-2" aria-hidden="true">
            <div className="fv-skeleton h-9 w-24" aria-hidden="true" />
            <div className="fv-skeleton h-9 w-24" aria-hidden="true" />
            <div className="fv-skeleton h-9 w-24" aria-hidden="true" />
          </div>
          <div className="grid gap-2">
            <div className="fv-skeleton h-16 w-full" aria-hidden="true" />
            <div className="fv-skeleton h-16 w-full" aria-hidden="true" />
            <div className="fv-skeleton h-16 w-full" aria-hidden="true" />
          </div>
          <span className="sr-only">Loading market news…</span>
        </div>
      }
    >
      <NewsPage
        initialTheme={await readWorkspaceTheme()}
        isGuest={(await getGuestSession()) !== null}
      />
    </Suspense>
  );
}
