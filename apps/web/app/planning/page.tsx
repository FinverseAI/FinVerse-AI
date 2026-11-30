import type { Metadata } from "next";
import { guardProfile } from "../../auth/profile-guard";
import { readWorkspaceTheme } from "../../lib/workspace-theme-server";
import PlanningView from "./planning-view";

export const metadata: Metadata = {
  title: "Planning",
  robots: { index: false, follow: false },
  description:
    "One monthly plan: your surplus split across emergency fund, goals, debt and investments.",
};

export const dynamic = "force-dynamic";

export default async function PlanningPage() {
  const result = await guardProfile("dashboard");
  const theme = await readWorkspaceTheme();
  return (
    <PlanningView
      user={result!.user}
      profileData={result!.data}
      initialTheme={theme}
    />
  );
}
