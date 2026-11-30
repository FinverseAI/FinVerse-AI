import type { Metadata } from "next";
import { guardProfile } from "../../auth/profile-guard";
import { readWorkspaceTheme } from "../../lib/workspace-theme-server";
import GoalsView from "./goals-view";

export const metadata: Metadata = {
  title: "Goals",
  robots: { index: false, follow: false },
  description: "Your savings goals, their pace, and their next milestones.",
};

export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const result = await guardProfile("dashboard");
  const theme = await readWorkspaceTheme();
  return (
    <GoalsView
      user={result!.user}
      profileData={result!.data}
      initialTheme={theme}
    />
  );
}
