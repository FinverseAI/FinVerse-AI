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
import { goalMilestones } from "../../lib/goal-milestones";
import { FvDialog } from "../../components/fv-dialog";
import { LiquidGauge, ProofStrip } from "../../components/fv-money";
import AddGoalForm from "./add-goal-form";

/**
 * Goals index (item 76): every goal as a progress card linking to its
 * detail page — pace, projected date, next milestone. Phase 3: summary
 * strip, liquid-fill gauges, big serif saved figures, and a real
 * Add-goal dialog (POST /api/goals, the standalone endpoint) instead
 * of a link away.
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
          className="fv-on-volt inline-flex h-9 items-center rounded-full bg-fv-volt px-3 text-sm font-bold"
        >
          Add goal
        </button>
      }
    >
      {/* Editorial bands (2 Dec 2026): §01 overview is the cream band
          — the ProofStrip card flattens onto it. */}
      <div className="fv-band fv-band--cream">
        <section
          id="goals-overview"
          data-fv-card="Goals at a glance"
          className="text-fv-ink"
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
      </div>

      {/* Editorial bands (2 Dec 2026): §02 goals is the sage band —
          the grid card flattens onto it, and each goal link flattens
          into a row: hairline dividers between rows, a subtle ink
          hover instead of the old border hover. Gauge, figures,
          milestone bar, "Goal reached" pill and next-milestone text
          are all unchanged. */}
      <div className="fv-band fv-band--sage">
        {goals.length === 0 ? (
          <div className="text-fv-ink">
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
                  className="block border-b border-fv-hairline p-5 text-fv-ink transition-colors hover:bg-fv-ink/[0.04]"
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
                  <p className="mt-4 text-sm leading-5 text-fv-muted">
                    {pace.remaining > 0
                      ? `${formatINR(pace.monthlyPace)} a month to reach it on time`
                      : "Goal reached"}
                    {projectedLabel && pace.remaining > 0
                      ? ` · on this pace, done by ${projectedLabel}`
                      : ""}
                  </p>
                  {/* Pace verdict (missing-functionality audit, 4 Dec
                      2026): the true ahead/behind against the
                      straight-line plan from the goal's start date.
                      Without a start date the old verdict stands, and
                      its behind gap is the ₹ still needed after a
                      passed deadline — hence the two behind wordings. */}
                  <p className="mt-1 text-sm leading-5 text-fv-muted">
                    {pace.remaining <= 0
                      ? "Reached — ahead of the plan."
                      : pace.verdict === "ahead" && pace.paceGap > 0
                        ? `Ahead of plan by ${formatINR(pace.paceGap)}`
                        : pace.verdict === "behind" && pace.paceGap < 0
                          ? `Behind plan by ${formatINR(-pace.paceGap)}`
                          : pace.verdict === "behind"
                            ? `Behind by ${formatINR(pace.paceGap)} — the target date has passed`
                            : "On track"}
                  </p>
                  {/* Milestone bar (2 Dec 2026): the same 25/50/75%
                    ticks as the dashboard GoalProgress bar, plus a
                    volt-glow completion state at 100% — glow and a
                    checkmark, no confetti. */}
                  <div
                    className="mt-4"
                    role="progressbar"
                    aria-label={`${goal.name} milestones`}
                    aria-valuenow={Math.min(100, Math.floor(pace.percent))}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className="relative h-1.5 rounded-full bg-fv-ink/15">
                      <div
                        className="h-full rounded-full bg-fv-ink transition-[width] duration-300"
                        style={{
                          width: `${Math.min(100, pace.percent)}%`,
                          boxShadow:
                            pace.percent >= 100
                              ? "0 0 12px var(--color-fv-volt)"
                              : undefined,
                        }}
                      />
                      {goalMilestones(
                        Math.min(100, Math.floor(pace.percent)),
                      ).map((milestone) => (
                        <i
                          key={milestone.at}
                          className={`absolute top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                            milestone.reached ? "bg-fv-ink" : "bg-fv-ink/35"
                          }`}
                          style={{ left: `${milestone.at}%` }}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <div
                      className="mt-1 flex justify-between text-[11px] text-fv-muted"
                      aria-hidden="true"
                    >
                      <span>25%</span>
                      <span>50%</span>
                      <span>75%</span>
                    </div>
                  </div>
                  {pace.percent >= 100 && (
                    <p className="fv-on-volt mt-2 inline-flex items-center gap-1 rounded-full bg-fv-volt px-2 py-0.5 text-[11px] font-semibold">
                      ✓ Goal reached
                    </p>
                  )}
                  {next && (
                    <p className="mt-1 text-sm text-fv-muted">
                      Next milestone: {next.percent}% at{" "}
                      {<Money value={next.amount} animate />}
                    </p>
                  )}
                </a>
              );
            })}
          </div>
        )}
      </div>
      {addOpen && (
        <FvDialog
          eyebrow="Goals"
          title="Add savings goal"
          busy={saving}
          onClose={() => {
            if (!saving) setAddOpen(false);
          }}
        >
          <AddGoalForm
            onSavingChange={setSaving}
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
