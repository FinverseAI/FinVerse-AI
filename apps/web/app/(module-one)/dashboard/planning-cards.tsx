"use client";

import { useEffect, useState } from "react";
import { money, type Budget } from "./data";
import { cents, type FinancialGoal } from "../../../lib/profile";
import { todayIst } from "../../../lib/market";

import { Icon, PanelHeading, ProgressBar } from "./ui";
import { ActivityError } from "./recent-transactions";
import { activityError, activityRequest } from "./use-activity";
import { idempotencyHeaders, useSubmitKey } from "../../../lib/idempotency.ts";
import { notifyChanged } from "../../../lib/activity-sync";
import { FvDialog } from "../../../components/fv-dialog";
import { LiquidGauge } from "../../../components/fv-money";
import {
  contributionReviewFacts,
  ReviewReceipt,
  ReviewStep,
  savedId,
} from "./review-step";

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
      data-fv-section="Goals & planning"
      aria-label="Budgets and savings"
      className="grid gap-4 lg:grid-cols-2"
    >
      {loading || error ? (
        <article className="dash-panel p-5" aria-busy={loading}>
          <PanelHeading icon="target" title="Budget status" />
          {loading ? (
            <p role="status" className="py-8 text-sm text-fv-muted">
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
      <p className="mt-3 text-xs leading-5 text-fv-muted">
        Spending in {monthLabel} against each category budget. Change the month
        above to see another month.
      </p>
      {totalLimit > 0 && (
        <div className="surface-inset mt-4 space-y-2 border p-3">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span>Monthly category budget</span>
            <span>
              {money(totalSpent / 100)} of {money(totalLimit / 100)}
            </span>
          </div>
          <ProgressBar
            value={(totalSpent / totalLimit) * 100}
            label="Monthly category budget used"
            tone={totalSpent > totalLimit ? "red" : "blue"}
          />
          <p className="text-xs text-fv-muted">
            {money(Math.abs(totalLimit - totalSpent) / 100)}{" "}
            {totalSpent > totalLimit
              ? "over the monthly budget"
              : "remaining in the monthly budget"}
          </p>
        </div>
      )}
      <div className="mt-3 space-y-5">
        {!budgets.length && (
          <p className="text-xs text-fv-muted">
            No category budgets have been set.
          </p>
        )}
        {budgets.map((budget) => {
          const percent =
            budget.limit > 0 ? (budget.spent / budget.limit) * 100 : 0;
          const tone =
            percent >= 100 ? "red" : percent >= 90 ? "warning" : "muted";
          return (
            <div key={budget.name}>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs">
                <span>{budget.name}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-fv-muted">
                    {money(budget.spent)} / {money(budget.limit)}
                  </span>
                  <span
                    className={`font-mono text-xs ${
                      tone === "red"
                        ? "font-semibold text-fv-loss"
                        : tone === "warning"
                          ? "font-semibold text-fv-ink"
                          : "text-fv-muted"
                    }`}
                  >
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
              <p className="mt-1.5 font-mono text-xs text-fv-muted">
                {money(Math.abs(budget.limit - budget.spent))}{" "}
                {percent > 100 ? "over budget" : "left to spend"}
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
  // Phase 4: submit opens the review step; only Confirm saves.
  const [pending, setPending] = useState<{
    amount: number;
    date: string;
    note?: string;
  } | null>(null);
  const [receipt, setReceipt] = useState<{
    reference?: string;
    input: { amount: number; date: string; note?: string };
  } | null>(null);
  // B44 — one idempotency key per submit intent (see lib/idempotency.ts).
  const submitKey = useSubmitKey();

  async function confirmSave() {
    if (!pending || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const saved = await activityRequest<{ id: string }>(
        `/api/goals/${encodeURIComponent(goal.id!)}/contributions`,
        {
          method: "POST",
          headers: idempotencyHeaders(submitKey.key()),
          body: JSON.stringify({
            amount: pending.amount,
            date: pending.date,
            note: pending.note || undefined,
          }),
        },
      );
      onSaved(
        (
          (cents(goal.saved_amount ?? "0") + Math.round(pending.amount * 100)) /
          100
        ).toFixed(2),
      );
      notifyChanged(["goals", "dashboard"]);
      setReceipt({ reference: savedId(saved), input: pending });
      setPending(null);
      submitKey.reset();
    } catch (error) {
      setSaveError(activityError(error));
    } finally {
      setSaving(false);
    }
  }

  if (receipt) {
    return (
      <ReviewReceipt
        reference={receipt.reference}
        summary={`${money(receipt.input.amount)} added towards ${goal.name}.`}
        onDone={onClose}
      />
    );
  }
  if (pending) {
    return (
      <ReviewStep
        title="Review these savings"
        intro="Check every detail before saving. Change anything that is wrong."
        facts={contributionReviewFacts(goal, pending).map((fact) => ({
          ...fact,
          onChange: () => {
            setSaveError("");
            setPending(null);
            submitKey.reset();
          },
        }))}
        confirmLabel="Add savings"
        onConfirm={() => void confirmSave()}
        onBack={() => {
          setSaveError("");
          setPending(null);
          submitKey.reset();
        }}
        saving={saving}
        error={saveError}
      />
    );
  }
  return (
    <form
      className="dash-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        const form = new FormData(event.currentTarget);
        setSaveError("");
        // Phase 4: the form only builds the contribution; Confirm on
        // the review step is what saves it. Mint the B44 key now, so
        // the intent already has its one key before Confirm runs.
        submitKey.key();
        setPending({
          amount: Number(form.get("amount")),
          date: String(form.get("date")),
          note: String(form.get("note")).trim() || undefined,
        });
      }}
    >
      <p className="text-sm leading-7 text-fv-muted">
        Add savings towards{" "}
        <strong className="break-words font-medium text-fv-ink">
          {goal.name}
        </strong>{" "}
        · {money(cents(goal.saved_amount ?? "0") / 100)} saved of{" "}
        {money(Number(goal.target_amount))}.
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
        <p role="alert" className="text-xs leading-6 text-fv-loss">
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
      <p className="text-sm leading-7 text-fv-muted">
        Savings added towards{" "}
        <strong className="break-words font-medium text-fv-ink">
          {goal.name}
        </strong>
        .
      </p>
      {loading ? (
        <p role="status" className="py-8 text-center text-sm text-fv-muted">
          Loading contributions…
        </p>
      ) : error ? (
        <p role="alert" className="mt-4 text-xs text-fv-loss">
          {error}
        </p>
      ) : !contributions.length ? (
        <p className="py-8 text-center text-sm text-fv-muted">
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
                  {money(contribution.amount)}
                </p>
                <p className="mt-1 truncate text-xs text-fv-muted">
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
                className="dash-icon-button !size-7 !min-w-7 !border-transparent !bg-none !shadow-none hover:!text-fv-loss"
                aria-label={`Remove contribution of ${money(contribution.amount)}`}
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
            <p className="text-xs text-fv-muted">No savings goals yet.</p>
          )}
          {goals.map((goal, index) => {
            const today = todayIst();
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
            const days =
              (Date.parse(goal.target_date) - Date.parse(today)) / 86400000;
            const monthsLeft = Math.max(1, Math.ceil(days / (365.25 / 12)));
            return (
              <div key={goal.id ?? `${goal.name}-${index}`}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-semibold">{goal.name}</span>
                  <span className="font-mono text-xs text-fv-muted">
                    {goal.priority} priority
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <LiquidGauge
                    percent={percent}
                    label={`${goal.name} savings progress`}
                    size={84}
                  />
                  <div className="min-w-0">
                    <p className="font-fv-serif text-3xl leading-none tabular-nums">
                      {money(saved)}
                    </p>
                    <p className="mt-1.5 text-xs leading-5 text-fv-muted">
                      of {money(target)} · by {deadline}
                    </p>
                    <p
                      className={`mt-1 font-mono text-xs ${
                        percent >= 100
                          ? "font-semibold text-fv-gain"
                          : "text-fv-muted"
                      }`}
                    >
                      {percent >= 100
                        ? "Goal reached"
                        : `${Math.floor(percent)}% saved`}
                    </p>
                  </div>
                </div>
                {remaining > 0 && (
                  <p className="mt-2 text-xs text-fv-muted">
                    {days <= 0
                      ? `${money(remaining / 100)} still needed for the target.`
                      : `Illustrative saving pace: ${money(Math.ceil(remaining / monthsLeft) / 100)} a month for ${monthsLeft} month${monthsLeft === 1 ? "" : "s"}.`}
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
        <FvDialog
          eyebrow="Goals"
          title="Add savings"
          onClose={() => setDialog(null)}
        >
          <ContributionForm
            goal={selectedGoal}
            onSaved={(savedAmount) => {
              onGoalSavedAmount(selectedGoal.id!, savedAmount);
              setNotice("Savings added.");
            }}
            onClose={() => setDialog(null)}
          />
        </FvDialog>
      )}
      {dialog === "history" && selectedGoal?.id && (
        <FvDialog
          eyebrow="Goals"
          title="Savings history"
          onClose={() => setDialog(null)}
        >
          <ContributionHistory
            goal={selectedGoal}
            onSaved={(savedAmount) => {
              onGoalSavedAmount(selectedGoal.id!, savedAmount);
              setNotice("Contribution removed.");
            }}
          />
        </FvDialog>
      )}
    </>
  );
}
