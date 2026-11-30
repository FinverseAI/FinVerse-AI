"use client";

import { useEffect, useState } from "react";
import { type Budget } from "./data";
import { Money, formatINR } from "../../../lib/money";
import { cents, type FinancialGoal } from "../../../lib/profile";
import { todayIst } from "../../../lib/market";
import {
  crossedMilestone,
  goalPace,
  nextMilestone,
} from "../../../lib/planning";

import { Icon, PanelHeading, ProgressBar } from "./ui";
import { ActivityError } from "./recent-transactions";
import { activityError, activityRequest } from "./use-activity";
import { notifyChanged } from "../../../lib/activity-sync";
import { Modal } from "./modal";

type GoalContribution = {
  id: string;
  amount: number;
  date: string;
  note: string | null;
};

export default function PlanningCards({
  budgets,
  goals,
  onManage,
  onAdd,
  onGoalSavedAmount,
  onAskAboutGoal,
  loading,
  error,
  onRetry,
  month,
}: {
  budgets: Budget[];
  goals: FinancialGoal[];
  onManage: () => void;
  onAdd: () => void;
  onGoalSavedAmount: (goalId: string, savedAmount: string) => void;
  onAskAboutGoal?: (question: string) => void;
  loading: boolean;
  error: string;
  onRetry: () => void;
  /** The dashboard month the budget spending is scoped to. */
  month?: string;
}) {
  return (
    <section
      id="planning"
      aria-label="Budgets and savings"
      className="grid gap-4 lg:grid-cols-2"
    >
      {loading || error ? (
        <article className="dash-panel p-5" aria-busy={loading}>
          <PanelHeading icon="target" title="Budget status" />
          {loading ? (
            <p role="status" className="py-8 text-sm text-dash-muted">
              Loading budget spending…
            </p>
          ) : (
            <ActivityError error={error} onRetry={onRetry} />
          )}
        </article>
      ) : (
        <BudgetCard budgets={budgets} onManage={onManage} month={month} />
      )}
      <SavingsCard
        goals={goals}
        onAdd={onAdd}
        onGoalSavedAmount={onGoalSavedAmount}
        onAskAboutGoal={onAskAboutGoal}
      />
    </section>
  );
}

function BudgetCard({
  budgets,
  onManage,
  month,
}: {
  budgets: Budget[];
  onManage: () => void;
  month?: string;
}) {
  const monthLabel = new Date(
    `${month ?? todayIst().slice(0, 7)}-01T12:00:00`,
  ).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const totalLimit = budgets.reduce(
    (sum, budget) => sum + Math.round(budget.limit * 100),
    0,
  );
  // The header total counts budgeted categories only: the month's
  // overall spend also includes categories with no budget, so mixing
  // it in would flag "over budget" when the budgeted categories are
  // fine. Per-category rows use the same budgeted spent figures.
  const totalSpent = budgets.reduce(
    (sum, budget) => sum + Math.round(budget.spent * 100),
    0,
  );
  return (
    <article className="dash-panel p-5">
      <PanelHeading icon="target" title="Budget status">
        <button className="dash-small-button" onClick={onManage}>
          Manage budgets
        </button>
      </PanelHeading>
      <p className="mt-3 text-xs leading-5 text-dash-muted">
        Spending in {monthLabel} against each category budget. Change the month
        above to see another month.
      </p>
      {totalLimit > 0 && (
        <div className="surface-inset mt-4 space-y-2 border p-3">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span>Monthly category budget</span>
            <span>
              {<Money value={totalSpent / 100} />} of{" "}
              {<Money value={totalLimit / 100} />}
            </span>
          </div>
          <ProgressBar
            value={(totalSpent / totalLimit) * 100}
            label="Monthly category budget used"
            tone={totalSpent > totalLimit ? "red" : "blue"}
          />
          <p className="text-xs text-dash-muted">
            {<Money value={Math.abs(totalLimit - totalSpent) / 100} />}{" "}
            {totalSpent > totalLimit
              ? "over the monthly budget"
              : "remaining in the monthly budget"}
          </p>
        </div>
      )}
      <div className="mt-3 space-y-5">
        {!budgets.length && (
          <p className="text-xs text-dash-muted">
            No category budgets have been set.
          </p>
        )}
        {budgets.map((budget) => {
          const percent =
            budget.limit > 0 ? (budget.spent / budget.limit) * 100 : 0;
          const tone =
            percent >= 100 ? "red" : percent >= 90 ? "warning" : "muted";
          // Pacing (item 30): spent / budget is not enough — say how
          // much is left, how many days are left, and whether the
          // current pace overshoots. Overspend is red + the word
          // "Over", never colour alone.
          const [year, calendarMonth] = (month ?? todayIst().slice(0, 7))
            .split("-")
            .map(Number);
          const daysInMonth = new Date(year!, calendarMonth!, 0).getDate();
          const today = todayIst();
          const isCurrentMonth = month === today.slice(0, 7);
          const isPastMonth = !!month && month < today.slice(0, 7);
          const dayOfMonth = isCurrentMonth
            ? Number(today.slice(-2))
            : isPastMonth
              ? daysInMonth
              : 0;
          const daysLeft = Math.max(0, daysInMonth - dayOfMonth);
          const left = budget.limit - budget.spent;
          const projected =
            dayOfMonth > 0
              ? (budget.spent / dayOfMonth) * daysInMonth
              : budget.spent;
          const overshoot = projected - budget.limit;
          const pacing =
            percent >= 100
              ? `Over by ${formatINR(-left)}`
              : overshoot > 0
                ? `Will overshoot by ${formatINR(overshoot)} at this pace`
                : isPastMonth
                  ? "Month ended within budget"
                  : `${formatINR(left)} left, ${daysLeft} day${daysLeft === 1 ? "" : "s"} left — on pace`;
          return (
            <div key={budget.name}>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs">
                <span>{budget.name}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-dash-muted">
                    {<Money value={budget.spent} />} /{" "}
                    {<Money value={budget.limit} />}
                  </span>
                  <span data-tone={tone} className="font-mono text-xs">
                    {percent > 100
                      ? "Over budget"
                      : percent === 100
                        ? "Fully used"
                        : percent >= 90
                          ? "Watch"
                          : "On track"}
                  </span>
                </div>
              </div>
              <ProgressBar
                value={percent}
                label={`${budget.name} budget used`}
                tone={tone}
              />
              <p className="mt-1.5 font-mono text-xs text-dash-muted">
                {pacing}
              </p>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function ContributionForm({
  goal,
  onSaved,
  onClose,
}: {
  goal: FinancialGoal;
  onSaved: (savedAmount: string) => void;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const remaining = Math.max(
    0.01,
    (cents(goal.target_amount) - cents(goal.saved_amount ?? "0")) / 100,
  );
  return (
    <form
      className="dash-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        const form = new FormData(event.currentTarget);
        const amount = Number(form.get("amount"));
        setSaving(true);
        setSaveError("");
        try {
          await activityRequest(
            `/api/goals/${encodeURIComponent(goal.id!)}/contributions`,
            {
              method: "POST",
              body: JSON.stringify({
                amount,
                date: String(form.get("date")),
                note: String(form.get("note")).trim() || undefined,
              }),
            },
          );
          onSaved(
            (
              (cents(goal.saved_amount ?? "0") + Math.round(amount * 100)) /
              100
            ).toFixed(2),
          );
          notifyChanged(["goals", "dashboard"]);
          onClose();
        } catch (error) {
          setSaveError(activityError(error));
        } finally {
          setSaving(false);
        }
      }}
    >
      <p className="text-sm leading-7 text-dash-muted">
        Add savings towards{" "}
        <strong className="break-words font-medium text-dash-text">
          {goal.name}
        </strong>{" "}
        · {<Money value={cents(goal.saved_amount ?? "0") / 100} />} saved of{" "}
        {<Money value={Number(goal.target_amount)} />}.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Amount (₹)
          <input
            className="dash-input"
            name="amount"
            type="number"
            min="0.01"
            max="100000000"
            step="0.01"
            required
            placeholder="0.00"
            defaultValue={remaining.toFixed(2)}
            autoFocus
          />
        </label>
        <label>
          Date
          <input
            className="dash-input"
            name="date"
            type="date"
            min="1900-01-01"
            max="9999-12-31"
            required
            defaultValue={todayIst()}
          />
        </label>
      </div>
      <label>
        Note (optional)
        <input
          className="dash-input"
          name="note"
          maxLength={140}
          placeholder="e.g. Salary day"
        />
      </label>
      {saveError && (
        <p role="alert" className="text-xs leading-6 text-dash-red">
          {saveError}
        </p>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          className="dash-small-button"
          onClick={onClose}
          disabled={saving}
        >
          Cancel
        </button>
        <button className="dash-primary" disabled={saving}>
          {saving ? "Saving…" : "Add savings"}
        </button>
      </div>
    </form>
  );
}

function ContributionHistory({
  goal,
  onSaved,
}: {
  goal: FinancialGoal;
  onSaved: (savedAmount: string) => void;
}) {
  const [contributions, setContributions] = useState<GoalContribution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState("");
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
  return (
    <div>
      <p className="text-sm leading-7 text-dash-muted">
        Savings added towards{" "}
        <strong className="break-words font-medium text-dash-text">
          {goal.name}
        </strong>
        .
      </p>
      {loading ? (
        <p role="status" className="py-8 text-center text-sm text-dash-muted">
          Loading contributions…
        </p>
      ) : error ? (
        <p role="alert" className="mt-4 text-xs text-dash-red">
          {error}
        </p>
      ) : !contributions.length ? (
        <p className="py-8 text-center text-sm text-dash-muted">
          No savings added yet.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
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
                  {new Date(`${contribution.date}T12:00:00`).toLocaleDateString(
                    "en-IN",
                    {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    },
                  )}
                  {contribution.note ? ` · ${contribution.note}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="dash-icon-button !size-7 !min-w-7 !border-transparent !bg-none !shadow-none hover:!text-dash-red"
                aria-label={`Remove contribution of ${formatINR(contribution.amount)}`}
                title="Remove this contribution"
                disabled={!!deletingId}
                onClick={async () => {
                  if (deletingId) return;
                  setDeletingId(contribution.id);
                  setError("");
                  try {
                    await activityRequest(
                      `/api/goals/${encodeURIComponent(goal.id!)}/contributions/${encodeURIComponent(contribution.id)}`,
                      { method: "DELETE" },
                    );
                    const remaining = contributions.filter(
                      (item) => item.id !== contribution.id,
                    );
                    setContributions(remaining);
                    onSaved(
                      (
                        remaining.reduce(
                          (sum, item) => sum + Math.round(item.amount * 100),
                          0,
                        ) / 100
                      ).toFixed(2),
                    );
                    notifyChanged(["goals", "dashboard"]);
                  } catch (caught: unknown) {
                    setError(activityError(caught));
                  } finally {
                    setDeletingId("");
                  }
                }}
              >
                <Icon name="trash" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SavingsCard({
  goals,
  onAdd,
  onGoalSavedAmount,
  onAskAboutGoal,
}: {
  goals: FinancialGoal[];
  onAdd: () => void;
  onGoalSavedAmount: (goalId: string, savedAmount: string) => void;
  onAskAboutGoal?: (question: string) => void;
}) {
  const [dialog, setDialog] = useState<"add" | "history" | null>(null);
  const [selected, setSelected] = useState<FinancialGoal | null>(null);
  const [notice, setNotice] = useState("");
  const [dismissedMilestones, setDismissedMilestones] = useState<Set<string>>(
    new Set(),
  );
  const selectedGoal = selected
    ? (goals.find((goal) => goal.id === selected.id) ?? selected)
    : null;
  return (
    <>
      <article className="dash-panel p-5">
        <PanelHeading icon="pig" title="Savings progress">
          <button className="dash-small-button" onClick={onAdd}>
            Add goal
          </button>
        </PanelHeading>
        <div className="mt-3 space-y-5">
          {!goals.length && (
            <p className="text-xs text-dash-muted">No savings goals yet.</p>
          )}
          {goals.map((goal, index) => {
            const deadline = new Date(
              `${goal.target_date}T12:00:00`,
            ).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
            });
            const target = Number(goal.target_amount);
            const saved = cents(goal.saved_amount ?? "0") / 100;
            const percent = target > 0 ? (saved / target) * 100 : 0;
            const remaining =
              cents(goal.target_amount) - cents(goal.saved_amount ?? "0");
            // Item 31: progress ring, next contribution, and a
            // projected completion date from the current pace.
            const pace = goalPace(goal);
            const next = nextMilestone(goal);
            const crossed = crossedMilestone(goal);
            const milestoneKey =
              goal.id && crossed
                ? `finverse-milestone-seen-${goal.id}-${crossed}`
                : null;
            // Milestone dismissal is session state on the card plus a
            // localStorage flag, so a dismissed milestone never repeats
            // across loads either. (No hook inside the list: the
            // dismissed set lives on SavingsCard.)
            const milestoneDismissed =
              milestoneKey !== null &&
              (dismissedMilestones.has(milestoneKey) ||
                (typeof localStorage !== "undefined" &&
                  (() => {
                    try {
                      return localStorage.getItem(milestoneKey) === "1";
                    } catch {
                      return false;
                    }
                  })()));
            const radius = 22;
            const circumference = 2 * Math.PI * radius;
            const ringOffset =
              circumference * (1 - Math.min(100, percent) / 100);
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
              <div key={goal.id ?? `${goal.name}-${index}`}>
                <div className="flex items-start gap-3">
                  <svg
                    viewBox="0 0 52 52"
                    className="size-13 shrink-0"
                    role="img"
                    aria-label={`${goal.name}: ${Math.floor(percent)}% saved`}
                  >
                    <circle
                      cx="26"
                      cy="26"
                      r={radius}
                      fill="none"
                      stroke="var(--color-dash-border, rgba(255,255,255,0.1))"
                      strokeWidth="5"
                    />
                    <circle
                      cx="26"
                      cy="26"
                      r={radius}
                      fill="none"
                      stroke="var(--color-dash-accent, #2dd4bf)"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={ringOffset}
                      transform="rotate(-90 26 26)"
                    />
                    <text
                      x="26"
                      y="30"
                      textAnchor="middle"
                      fontSize="11"
                      fill="currentColor"
                    >
                      {Math.floor(percent)}%
                    </text>
                  </svg>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      {goal.id ? (
                        <a
                          className="font-medium text-dash-text hover:text-dash-accent"
                          href={`/goals/${encodeURIComponent(goal.id)}`}
                        >
                          {goal.name}
                        </a>
                      ) : (
                        <span className="font-medium">{goal.name}</span>
                      )}
                      <span className="font-mono text-xs text-dash-muted">
                        {goal.priority} priority
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-dash-muted">
                      Saved {<Money value={saved} />} of{" "}
                      {<Money value={target} />} · {deadline}
                    </p>
                    {remaining > 0 && (
                      <p className="mt-1 text-xs text-dash-muted">
                        Next: {<Money value={pace.monthlyPace} />} a month
                        {projectedLabel
                          ? ` · on this pace, done by ${projectedLabel}`
                          : ""}
                      </p>
                    )}
                    {percent >= 100 && (
                      <p className="mt-1 text-xs font-medium text-dash-accent">
                        Goal reached
                      </p>
                    )}
                  </div>
                </div>
                {/* Item 77: one quiet milestone line, once — no confetti,
                    no modal. Dismissing it records the milestone as seen
                    so it never repeats. */}
                {crossed !== null && milestoneKey && !milestoneDismissed && (
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-dash-muted">
                    <span aria-hidden="true">✓</span>
                    <span>
                      {goal.name} hit {crossed}% — {<Money value={saved} />} of{" "}
                      {<Money value={target} />}.
                    </span>
                    <button
                      type="button"
                      className="dash-small-button"
                      onClick={() => {
                        if (!milestoneKey) return;
                        try {
                          localStorage.setItem(milestoneKey, "1");
                        } catch {
                          // Ignore storage failures.
                        }
                        setDismissedMilestones((current) => {
                          const next = new Set(current);
                          next.add(milestoneKey);
                          return next;
                        });
                      }}
                    >
                      Dismiss
                    </button>
                  </p>
                )}
                {goal.id && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="dash-small-button gap-1.5"
                      onClick={() => {
                        setSelected(goal);
                        setDialog("add");
                      }}
                    >
                      <Icon name="plus" className="size-3" />
                      Add savings
                    </button>
                    <a
                      className="dash-small-button"
                      href={`/goals/${encodeURIComponent(goal.id)}`}
                    >
                      Details
                    </a>
                    <details className="relative">
                      <summary className="dash-small-button cursor-pointer list-none">
                        More
                      </summary>
                      <span className="absolute z-10 mt-1 flex flex-col gap-1 rounded-lg border border-dash-border bg-dash-surface p-2 shadow-lg">
                        {saved > 0 && (
                          <button
                            type="button"
                            className="dash-small-button"
                            onClick={() => {
                              setSelected(goal);
                              setDialog("history");
                            }}
                          >
                            History
                          </button>
                        )}
                        {onAskAboutGoal && remaining > 0 && (
                          <button
                            type="button"
                            className="dash-small-button"
                            onClick={() =>
                              onAskAboutGoal(
                                `How can I reach my savings goal: ${goal.name}?`,
                              )
                            }
                          >
                            Ask AI about this goal
                          </button>
                        )}
                        {next && (
                          <span className="px-2 text-xs text-dash-muted">
                            Next milestone: {next.percent}% at{" "}
                            {<Money value={next.amount} />}
                          </span>
                        )}
                      </span>
                    </details>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <span role="status" className="sr-only">
          {notice}
        </span>
      </article>
      {dialog === "add" && selectedGoal?.id && (
        <Modal title="Add savings" onClose={() => setDialog(null)}>
          <ContributionForm
            goal={selectedGoal}
            onSaved={(savedAmount) => {
              onGoalSavedAmount(selectedGoal.id!, savedAmount);
              setNotice("Savings added.");
            }}
            onClose={() => setDialog(null)}
          />
        </Modal>
      )}
      {dialog === "history" && selectedGoal?.id && (
        <Modal title="Savings history" onClose={() => setDialog(null)}>
          <ContributionHistory
            goal={selectedGoal}
            onSaved={(savedAmount) => {
              onGoalSavedAmount(selectedGoal.id!, savedAmount);
              setNotice("Contribution removed.");
            }}
          />
        </Modal>
      )}
    </>
  );
}
