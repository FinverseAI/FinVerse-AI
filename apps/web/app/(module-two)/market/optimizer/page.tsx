import type { Metadata } from "next";
import { guardProfile } from "../../../../auth/profile-guard";
import { getGuestSession } from "../../../../lib/guest";
import { readWorkspaceTheme } from "../../../../lib/workspace-theme-server";
import OptimizerPage from "../optimizer-page";

export const metadata: Metadata = {
  title: "Optimizer",
  robots: { index: false, follow: false },
  description:
    "A guided Markowitz optimisation over your holdings: risk profile, efficient frontier, suggested mix, saved as a note.",
};

export const dynamic = "force-dynamic";

export default async function OptimizerRoutePage() {
  await guardProfile("market");
  return (
    <OptimizerPage
      initialTheme={await readWorkspaceTheme()}
      isGuest={(await getGuestSession()) !== null}
    />
  );
}
