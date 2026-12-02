"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { AuthUser } from "../../auth/types";
import { cents, type ProfileResponse } from "../../lib/profile";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import { Money, formatINR } from "../../lib/money";
import { PanelHeading } from "../(module-one)/dashboard/ui";
import AppShell from "../(module-one)/dashboard/app-shell";
import { goalPace, nextMilestone } from "../../lib/planning";
import { FvDialog } from "../../components/fv-dialog";
import { LiquidGauge, ProofStrip } from "../../components/fv-money";
import FinancialProfileForm from "../(module-one)/onboarding/financial-profile-form";

/**
 * Goals index (item 76): every goal as a progress card linking to its
 * detail page — pace, projected date, next milestone. Phase 3: summary
 * strip, liquid-fill gauges, big serif saved figures, and a real
 * Add-goal dialog (the profile form's goal step, which is where goals
 * are saved) instead of a link away.
 */
export default function GoalsView({
  user,
  profileData,
  initialTheme = "light",
  initialAdd = false,
}: {
  user?: AuthUser;
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
  /** Phase 3 deep-link (?add=goal): open the Add-goal form on load. */
  initialAdd?: boolean;
}) {
  const router = useRouter();
  const goals = profileData.goals;
  const [addOpen, setAddOpen] = useState(initialAdd);
  const [saving, setSaving] = useState(false);
  // Summary strip — every figure derives from the goals on this page.
  const summary = useMemo(() => {
    const paces = goals.map((goal) => goalPace(goal));
    const totalSaved = paces.reduce((sum, pace) => sum + pace.saved, 0);
    const monthlyPace = paces.reduce(
      (sum, pace) => sum + (pace.remaining > 0 ? pace.monthlyPace : 0),
      0,
    );
    const onTrack = paces.filter(
      (pace) => pace.verdict === "on track" || pace.verdict === "ahead",
    ).length;
    const unfinished = goals.filter(
      (goal) =>
        cents(goal.saved_amount ?? "0") < cents(goal.target_amount ?? "0"),
    );
    const nextTarget = [...unfinished].sort((a, b) =>
      a.target_date.localeCompare(b.target_date),
    )[0];
    return { totalSaved, monthlyPace, onTrack, nextTarget };
  }, [goals]);
  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      title="Goals"
      subtitle="Every savings goal, its pace, and the next milestone. Goal money is reserved — it is never counted as spendable balance."
      action={
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="fv-on-volt inline-flex h-9 items-center rounded-full bg-fv-volt px-3 text-xs font-bold"
        >
          Add goal
        </button>
      }
    >
      <section
        id="goals-overview"
        data-fv-card="Goals at a glance"
        className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink sm:p-6"
        aria-label="Goals at a glance"
      >
        <ProofStrip
          items={[
            {
              label: "Total saved",
              value: formatINR(summary.totalSaved),
            },
            {
              label: "Monthly pace",
              value: formatINR(summary.monthlyPace),
              sub: "a month across unfinished goals",
            },
            {
              label: "On track",
              value: `${summary.onTrack} of ${goals.length}`,
              sub:
                goals.length === 0
                  ? "No goals yet"
                  : "goals on track or reached",
            },
            {
              label: "Next target",
              value: summary.nextTarget
                ? formatINR(Number(summary.nextTarget.target_amount))
                : "—",
              sub: summary.nextTarget
                ? `${summary.nextTarget.name} · ${new Date(`${summary.nextTarget.target_date}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
                : "All goals reached",
            },
          ]}
        />
      </section>
      {goals.length === 0 ? (
        <div className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink">
          <p className="text-sm text-fv-ink">No savings goals yet.</p>
          <p className="mt-2 text-sm text-fv-muted">
            Add your first goal — set a target amount and date, and FinVerse
            tracks your pace.
          </p>
        </div>
      ) : (
        <div
          id="goals-grid"
          data-fv-card="Savings goals"
          className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"
        >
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
                className="block rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink transition-colors hover:border-fv-ink/40"
                aria-label={`${goal.name}, ${Math.floor(pace.percent)}% saved`}
              >
                <div className="flex items-start justify-between gap-3">
                  <PanelHeading icon="pig" title={goal.name} />
                  <span className="shrink-0 rounded-full border border-fv-hairline px-2 py-0.5 font-mono text-[11px] tracking-[0.08em] text-fv-muted uppercase">
                    {goal.priority} priority
                  </span>
                </div>
                <div className="mt-4 flex items-center gap-4">
                  <LiquidGauge
                    percent={pace.percent}
                    label={`${goal.name} savings progress`}
                    size={96}
                  />
                  <div className="min-w-0">
                    <p className="font-fv-serif text-3xl leading-none tabular-nums">
                      {<Money value={pace.saved} animate />}
                    </p>
                    <p className="mt-1.5 text-xs leading-5 text-fv-muted">
                      of {<Money value={pace.target} animate />} ·{" "}
                      {new Date(
                        `${goal.target_date}T12:00:00`,
                      ).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                </div>
                <p className="mt-4 text-xs leading-5 text-fv-muted">
                  {pace.remaining > 0
                    ? `${formatINR(pace.monthlyPace)} a month to reach it on time`
                    : "Goal reached"}
                  {projectedLabel && pace.remaining > 0
                    ? ` · on this pace, done by ${projectedLabel}`
                    : ""}
                </p>
                {next && (
                  <p className="mt-1 text-xs text-fv-muted">
                    Next milestone: {next.percent}% at{" "}
                    {<Money value={next.amount} animate />}
                  </p>
                )}
              </a>
            );
          })}
        </div>
      )}
      {addOpen && (
        <FvDialog
          eyebrow="Goals"
          title="Add savings goal"
          busy={saving}
          onClose={() => {
            if (!saving) setAddOpen(false);
          }}
        >
          <FinancialProfileForm
            initialData={profileData}
            onSavingChange={setSaving}
            initialStep={2}
            onCancel={() => setAddOpen(false)}
            onSaved={() => {
              setAddOpen(false);
              router.refresh();
            }}
          />
        </FvDialog>
      )}
    </AppShell>
  );
}
