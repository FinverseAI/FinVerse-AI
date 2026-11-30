"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AuthUser } from "../../../auth/types";
import { cents, type FinancialGoal } from "../../../lib/profile";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { todayIst } from "../../../lib/market";
import { Money, formatINR } from "../../../lib/money";
import { PanelHeading, ProgressBar } from "../../(module-one)/dashboard/ui";
import AppShell from "../../(module-one)/dashboard/app-shell";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";
import { notifyChanged } from "../../../lib/activity-sync";
import {
  crossedMilestone,
  goalPace,
  nextMilestone,
} from "../../../lib/planning";

type GoalContribution = {
  id: string;
  amount: number;
  date: string;
  note: string | null;
};

/**
 * Goal detail page (items 76–77): contributions history, pace vs
 * plan, skip-a-month impact, and a projected completion date that
 * updates with every contribution. Milestones get one quiet line,
 * once — never confetti, never a modal.
 */
export default function GoalView({
  user,
  goal,
  initialTheme = "dark",
}: {
  user?: AuthUser;
  goal: FinancialGoal;
  initialTheme?: WorkspaceTheme;
}) {
  const [contributions, setContributions] = useState<GoalContribution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(cents(goal.saved_amount ?? "0") / 100);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIst());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [deletingId, setDeletingId] = useState("");

  const liveGoal: FinancialGoal = {
    ...goal,
    saved_amount: (Math.round(saved * 100) / 100).toFixed(2),
  };
  const pace = goalPace(liveGoal);
  const next = nextMilestone(liveGoal);
  const crossed = crossedMilestone(liveGoal);
  const milestoneKey =
    goal.id && crossed ? `finverse-milestone-seen-${goal.id}-${crossed}` : null;
  const [milestoneDismissed, setMilestoneDismissed] = useState(() => {
    if (!milestoneKey || typeof localStorage === "undefined") return false;
    try {
      return localStorage.getItem(milestoneKey) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let cancelled = false;
    activityRequest<GoalContribution[]>(
      `/api/goals/${encodeURIComponent(goal.id!)}/contributions`,
    )
      .then((data) => {
        if (!cancelled) setContributions(data);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(activityError(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [goal.id]);

  async function addContribution(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const value = Number(amount);
    if (!(value > 0)) {
      setSaveError("Enter an amount above ₹0.");
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const created = await activityRequest<GoalContribution>(
        `/api/goals/${encodeURIComponent(goal.id!)}/contributions`,
        {
          method: "POST",
          body: JSON.stringify({
            amount: value,
            date,
            note: note.trim() || undefined,
          }),
        },
      );
      setContributions((current) => [created, ...current]);
      setSaved((current) => current + value);
      setNotice(`Added ${formatINR(value)} to ${goal.name}.`);
      setAmount("");
      setNote("");
      notifyChanged(["goals", "dashboard"]);
    } catch (caught: unknown) {
      setSaveError(activityError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function removeContribution(contribution: GoalContribution) {
    if (deletingId) return;
    setDeletingId(contribution.id);
    setSaveError("");
    try {
      await activityRequest(
        `/api/goals/${encodeURIComponent(goal.id!)}/contributions/${encodeURIComponent(contribution.id)}`,
        { method: "DELETE" },
      );
      setContributions((current) =>
        current.filter((item) => item.id !== contribution.id),
      );
      setSaved((current) => Math.max(0, current - contribution.amount));
      setNotice("Contribution removed.");
      notifyChanged(["goals", "dashboard"]);
    } catch (caught: unknown) {
      setSaveError(activityError(caught));
    } finally {
      setDeletingId("");
    }
  }

  const deadlineLabel = new Date(
    `${goal.target_date}T12:00:00`,
  ).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const projectedLabel = pace.projectedDate
    ? new Date(`${pace.projectedDate}T12:00:00`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;
  const skipLabel = pace.skipOneMonthDate
    ? new Date(`${pace.skipOneMonthDate}T12:00:00`).toLocaleDateString(
        "en-IN",
        { day: "numeric", month: "long", year: "numeric" },
      )
    : null;

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      active="goals"
      title={goal.name}
      subtitle={`${goal.priority} priority · target ${formatINR(Number(goal.target_amount))} by ${deadlineLabel}`}
      action={
        <Link className="dash-small-button" href="/goals">
          All goals
        </Link>
      }
    >
      {crossed !== null && milestoneKey && !milestoneDismissed && (
        <p className="flex flex-wrap items-center gap-2 rounded-lg border border-dash-border bg-dash-surface px-3 py-2 text-sm">
          <span aria-hidden="true">✓</span>
          <span>
            {goal.name} hit {crossed}% — {<Money value={saved} />} of{" "}
            {<Money value={Number(goal.target_amount)} />}.
          </span>
          <button
            type="button"
            className="dash-small-button"
            onClick={() => {
              try {
                localStorage.setItem(milestoneKey, "1");
              } catch {
                // Ignore storage failures.
              }
              setMilestoneDismissed(true);
            }}
          >
            Dismiss
          </button>
        </p>
      )}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <section className="dash-panel p-5" aria-label="Goal progress">
          <PanelHeading icon="pig" title="Progress" />
          <p className="mt-4 font-mono text-4xl font-semibold">
            {Math.floor(pace.percent)}%
          </p>
          <p className="mt-1 text-sm text-dash-muted">
            Saved {<Money value={pace.saved} />} of{" "}
            {<Money value={pace.target} />} · {<Money value={pace.remaining} />}{" "}
            to go
          </p>
          <div className="mt-3">
            <ProgressBar
              value={pace.percent}
              label={`${goal.name} savings progress`}
              tone="accent"
            />
          </div>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-dash-muted">Pace vs plan</dt>
              <dd>
                {pace.verdict === "ahead"
                  ? "Goal reached"
                  : pace.verdict === "behind"
                    ? `Behind by ${formatINR(pace.paceGap)} — the target date has passed`
                    : `On track — ${formatINR(pace.monthlyPace)} a month reaches it on time`}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-dash-muted">Projected completion</dt>
              <dd>{projectedLabel ?? "Add savings to project a date"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-dash-muted">If you skip a month</dt>
              <dd>
                {skipLabel && projectedLabel && skipLabel !== projectedLabel
                  ? `Done by ${skipLabel} instead of ${projectedLabel}`
                  : "No change — the goal is already funded, or no pace is set yet"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-dash-muted">Next milestone</dt>
              <dd>
                {next
                  ? `${next.percent}% at ${formatINR(next.amount)}`
                  : "All milestones reached"}
              </dd>
            </div>
          </dl>
          <form
            className="mt-5 space-y-3 border-t border-dash-border pt-4"
            onSubmit={addContribution}
          >
            <h3 className="text-sm font-medium">Add savings</h3>
            <div className="flex flex-wrap gap-3">
              <label className="text-xs text-dash-muted">
                Amount (₹)
                <input
                  className="dash-input mt-1 block w-32 font-mono"
                  type="number"
                  min={0.01}
                  step={0.01}
                  required
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                />
              </label>
              <label className="text-xs text-dash-muted">
                Date
                <input
                  className="dash-input mt-1 block"
                  type="date"
                  required
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              <label className="text-xs text-dash-muted">
                Note (optional)
                <input
                  className="dash-input mt-1 block w-48"
                  value={note}
                  maxLength={140}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="e.g. Salary day"
                />
              </label>
            </div>
            {saveError && (
              <p role="alert" className="text-xs leading-6 text-dash-red">
                {saveError}
              </p>
            )}
            {notice && (
              <p role="status" className="text-xs leading-6 text-dash-muted">
                {notice}
              </p>
            )}
            <button className="dash-primary" disabled={saving}>
              {saving ? "Saving…" : "Add savings"}
            </button>
          </form>
        </section>

        <section
          className="dash-panel p-5"
          aria-label="Contribution history"
          aria-busy={loading}
        >
          <PanelHeading icon="file" title="Contributions" />
          {loading ? (
            <p role="status" className="mt-3 text-sm text-dash-muted">
              Loading contributions…
            </p>
          ) : error ? (
            <p role="alert" className="mt-3 text-sm text-dash-red">
              {error}
            </p>
          ) : contributions.length === 0 ? (
            <p className="mt-3 text-sm text-dash-muted">
              No savings added yet — use the form to add your first
              contribution.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {contributions.map((contribution) => (
                <li
                  key={contribution.id}
                  className="surface-inset flex items-center gap-2 border px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-xs">
                      {<Money value={contribution.amount} />}
                    </p>
                    <p className="mt-1 truncate text-xs text-dash-muted">
                      {new Date(
                        `${contribution.date}T12:00:00`,
                      ).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                      {contribution.note ? ` · ${contribution.note}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="dash-small-button"
                    disabled={!!deletingId}
                    onClick={() => removeContribution(contribution)}
                    aria-label={`Remove contribution of ${formatINR(contribution.amount)}`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
