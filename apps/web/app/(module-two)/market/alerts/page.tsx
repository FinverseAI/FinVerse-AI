import { Suspense } from "react";
import type { Metadata } from "next";
import { guardProfile } from "../../../../auth/profile-guard";
import { getGuestSession } from "../../../../lib/guest";
import { readWorkspaceTheme } from "../../../../lib/workspace-theme-server";
import AlertsPage from "../alerts-page";

export const metadata: Metadata = {
  title: "Price Alerts",
  robots: { index: false, follow: false },
  description:
    "Create and manage price alerts. Alerts are evaluated on overview loads and on demand — there is no background scheduler yet.",
};

export const dynamic = "force-dynamic";

export default async function AlertsRoutePage() {
  await guardProfile("market");
  return (
    <Suspense
      fallback={
        <div className="grid gap-3" role="status" aria-label="Loading alerts">
          <div className="fv-skeleton-text w-1/4" aria-hidden="true" />
          <div className="fv-skeleton h-12 w-full" aria-hidden="true" />
          <div className="grid gap-2">
            <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
            <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
            <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
          </div>
          <span className="sr-only">Loading alerts…</span>
        </div>
      }
    >
      <AlertsPage
        initialTheme={await readWorkspaceTheme()}
        isGuest={(await getGuestSession()) !== null}
      />
    </Suspense>
  );
}
