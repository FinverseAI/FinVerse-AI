import type { Metadata } from "next";
import { guardProfile } from "../../auth/profile-guard";
import { readWorkspaceTheme } from "../../lib/workspace-theme-server";
import DebtsView from "./debts-view";

export const metadata: Metadata = {
  title: "Debts",
  robots: { index: false, follow: false },
  description:
    "Every loan and credit balance, what you still owe, and your payoff progress. Recording a payment never moves real money.",
};

export const dynamic = "force-dynamic";

export default async function DebtsPage() {
  const result = await guardProfile("dashboard");
  const theme = await readWorkspaceTheme();
  return <DebtsView user={result!.user} initialTheme={theme} />;
}
