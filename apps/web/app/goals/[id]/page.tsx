import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { guardProfile } from "../../../auth/profile-guard";
import { readWorkspaceTheme } from "../../../lib/workspace-theme-server";
import GoalView from "./goal-view";
import { isMockPaymentsEnabled } from "../../../lib/mock-payments";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const result = await guardProfile("dashboard");
  const { id } = await params;
  const goal = result!.data.goals.find((item) => item.id === id);
  return {
    title: goal ? goal.name : "Goal",
    robots: { index: false, follow: false },
    description: goal
      ? `Contributions, pace and projected completion for ${goal.name}.`
      : "Savings goal.",
  };
}

export default async function GoalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const result = await guardProfile("dashboard");
  const theme = await readWorkspaceTheme();
  const { id } = await params;
  const goal = result!.data.goals.find((item) => item.id === id);
  if (!goal) notFound();
  return (
    <GoalView
      user={result!.user}
      goal={goal}
      initialTheme={theme}
      mockPaymentsEnabled={isMockPaymentsEnabled()}
    />
  );
}
