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
        <p role="status" className="dash-panel">
          Loading alerts…
        </p>
      }
    >
      <AlertsPage
        initialTheme={await readWorkspaceTheme()}
        isGuest={(await getGuestSession()) !== null}
      />
    </Suspense>
  );
}
