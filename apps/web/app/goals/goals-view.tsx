"use client";

import Link from "next/link";
import type { AuthUser } from "../../auth/types";
import { type ProfileResponse } from "../../lib/profile";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import { Money, formatINR } from "../../lib/money";
import { PanelHeading } from "../(module-one)/dashboard/ui";
import AppShell from "../(module-one)/dashboard/app-shell";
import { goalPace, nextMilestone } from "../../lib/planning";

/**
 * Goals index (item 76): every goal as a progress card linking to its
 * detail page — pace, projected date, next milestone.
 */
export default function GoalsView({
  user,
  profileData,
  initialTheme = "dark",
}: {
  user?: AuthUser;
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
}) {
  const goals = profileData.goals;
  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      active="goals"
      title="Goals"
      subtitle="Every savings goal, its pace, and the next milestone."
      action={
        <Link className="dash-primary h-9 px-3" href="/dashboard">
          Add a goal from the dashboard
        </Link>
      }
    >
      {goals.length === 0 ? (
        <div className="dash-panel p-5">
          <p className="text-sm text-dash-text">No savings goals yet.</p>
          <p className="mt-2 text-sm text-dash-muted">
            Add your first goal from the dashboard — set a target amount and
            date, and FinVerse tracks your pace.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {goals.map((goal) => {
            const pace = goalPace(goal);
            const next = nextMilestone(goal);
            const projectedLabel = pace.projectedDate
              ? new Date(`${pace.projectedDate}T12:00:00`).toLocaleDateString(
                  "en-IN",
                  {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  },
                )
              : null;
            return (
              <a
                key={goal.id ?? goal.name}
                href={
                  goal.id ? `/goals/${encodeURIComponent(goal.id)}` : "/goals"
                }
                className="dash-panel block p-5 hover:border-dash-accent"
                aria-label={`${goal.name}, ${Math.floor(pace.percent)}% saved`}
              >
                <PanelHeading icon="pig" title={goal.name} />
                <p className="mt-3 font-mono text-2xl font-semibold">
                  {Math.floor(pace.percent)}%
                </p>
                <p className="mt-1 text-sm text-dash-muted">
                  Saved {<Money value={pace.saved} />} of{" "}
                  {<Money value={pace.target} />}
                </p>
                <div
                  className="progress-track mt-3 h-2 overflow-hidden rounded-full"
                  role="progressbar"
                  aria-label={`${goal.name} savings progress`}
                  aria-valuenow={Math.min(
                    100,
                    Math.max(0, Math.floor(pace.percent)),
                  )}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-dash-accent"
                    style={{ width: `${Math.min(100, pace.percent)}%` }}
                  />
                </div>
                <p className="mt-3 text-xs leading-5 text-dash-muted">
                  {pace.remaining > 0
                    ? `${formatINR(pace.monthlyPace)} a month to reach it on time`
                    : "Goal reached"}
                  {projectedLabel && pace.remaining > 0
                    ? ` · on this pace, done by ${projectedLabel}`
                    : ""}
                </p>
                {next && (
                  <p className="mt-1 text-xs text-dash-muted">
                    Next milestone: {next.percent}% at{" "}
                    {<Money value={next.amount} />}
                  </p>
                )}
                <p className="mt-1 text-xs text-dash-muted">
                  Target date:{" "}
                  {new Date(`${goal.target_date}T12:00:00`).toLocaleDateString(
                    "en-IN",
                    {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    },
                  )}{" "}
                  · {goal.priority} priority
                </p>
              </a>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
