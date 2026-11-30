import type { Metadata } from "next";
import { guardProfile } from "../../auth/profile-guard";
import { readWorkspaceTheme } from "../../lib/workspace-theme-server";
import ReadinessView from "./readiness-view";

export const metadata: Metadata = {
  title: "Investment readiness",
  robots: { index: false, follow: false },
  description:
    "Your deterministic readiness score, its five factors, and what would move it.",
};

export const dynamic = "force-dynamic";

export default async function ReadinessPage() {
  const result = await guardProfile("dashboard");
  const theme = await readWorkspaceTheme();
  return (
    <ReadinessView
      user={result!.user}
      profileData={result!.data}
      initialTheme={theme}
    />
  );
}
