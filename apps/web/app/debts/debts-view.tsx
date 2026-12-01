"use client";

import { useEffect, useMemo, useState } from "react";
import type { AuthUser } from "../../auth/types";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import { todayIst } from "../../lib/market";
import { Money, formatINR } from "../../lib/money";
import {
  deriveDebtSummary,
  isActiveDebt,
  parseDebt,
  parseDebtSummaryResponse,
  type Debt,
  type DebtSummary,
} from "../../lib/debts";
import { PanelHeading, ProgressBar } from "../(module-one)/dashboard/ui";
import {
  ActivityEmpty,
  ActivityError,
} from "../(module-one)/dashboard/recent-transactions";
import {
  activityError,
  activityRequest,
  useActivity,
} from "../(module-one)/dashboard/use-activity";
import { notifyChanged, useSyncedRefresh } from "../../lib/activity-sync";
import AppShell from "../(module-one)/dashboard/app-shell";

/** What the add/edit form sends; the status is derived server-side. */
type DebtInput = {
  name: string;
  lender: string | null;
  totalAmount: number;
  remainingAmount: number | null;
  interestRateApr: number | null;
  emiAmount: number | null;
  dueDay: number | null;
};

/**
 * The overall summary, from GET /api/debts/summary when it answers
 * (the same endpoint the dashboard debt card prefers) and derived
 * from the list otherwise, so a missing summary never blanks the
 * page. Refetches on debt changes and on the 30s visible-tab poll.
 */
function useDebtSummary(debts: Debt[]): DebtSummary | null {
  const [summary, setSummary] = useState<DebtSummary | null>(null);
  const [revision, setRevision] = useState(0);
  useSyncedRefresh(["debts", "dashboard"], () =>
    setRevision((value) => value + 1),
  );
  useEffect(() => {
    let active = true;
    activityRequest<unknown>("/api/debts/summary")
      .then((data) => {
        if (!active) return;
        setSummary(parseDebtSummaryResponse(data) ?? deriveDebtSummary(debts));
      })
      .catch(() => {
        if (active) setSummary(deriveDebtSummary(debts));
      });
    return () => {
      active = false;
    };
  }, [revision, debts]);
  return summary ?? (debts.length ? deriveDebtSummary(debts) : null);
}

function payoffPercent(debt: Debt): number {
  if (debt.totalAmount <= 0) return 100;
  return (
    (Math.max(0, debt.totalAmount - debt.remainingAmount) / debt.totalAmount) *
    100
  );
}

function DebtForm({
  initial,
  submitLabel,
  onSubmit,
  onClose,
  onSavingChange,
}: {
  initial?: Debt;
  submitLabel: string;
  onSubmit: (input: DebtInput) => Promise<void>;
  onClose: () => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  return (
    <form
      className="dash-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        const form = new FormData(event.currentTarget);
        const text = (name: string) => {
          const value = form.get(name);
          return typeof value === "string" ? value.trim() : "";
        };
        const numberOrNull = (name: string) => {
          const value = text(name);
          return value === "" ? null : Number(value);
        };
        setSaving(true);
        onSavingChange(true);
        setSaveError("");
        try {
          await onSubmit({
            name: text("name"),
            lender: text("lender") || null,
            totalAmount: Number(form.get("totalAmount")),
            remainingAmount: numberOrNull("remainingAmount"),
            interestRateApr: numberOrNull("interestRateApr"),
            emiAmount: numberOrNull("emiAmount"),
            dueDay: numberOrNull("dueDay"),
          });
          onClose();
        } catch (error) {
          setSaveError(activityError(error));
        } finally {
          setSaving(false);
          onSavingChange(false);
        }
      }}
    >
      <label>
        Debt name
        <input
          className="dash-input"
          name="name"
          required
          maxLength={100}
          pattern=".*\S.*"
          placeholder="e.g. Home loan or Credit card"
          defaultValue={initial?.name}
          autoFocus
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Lender
          <input
            className="dash-input"
            name="lender"
            maxLength={100}
            placeholder="e.g. HDFC Bank"
            defaultValue={initial?.lender}
          />
        </label>
        <label>
          Total amount (₹)
          <input
            className="dash-input"
            name="totalAmount"
            type="number"
            min="0.01"
            max="100000000"
            step="0.01"
            required
            placeholder="0.00"
            defaultValue={initial ? initial.totalAmount.toFixed(2) : undefined}
          />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Still owed (₹)
          <input
            className="dash-input"
            name="remainingAmount"
            type="number"
            min="0"
            max="100000000"
            step="0.01"
            placeholder="Same as the total for a new debt"
            defaultValue={
              initial ? initial.remainingAmount.toFixed(2) : undefined
            }
          />
        </label>
        <label>
          Interest rate (% per year)
          <input
            className="dash-input"
            name="interestRateApr"
            type="number"
            min="0"
            max="100"
            step="0.01"
            placeholder="e.g. 8.5"
            defaultValue={
              initial?.interestRateApr != null
                ? initial.interestRateApr.toFixed(2)
                : undefined
            }
          />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Monthly EMI (₹)
          <input
            className="dash-input"
            name="emiAmount"
            type="number"
            min="0.01"
            max="100000000"
            step="0.01"
            placeholder="Leave blank if there is no EMI"
            defaultValue={
              initial && initial.emiAmount > 0
                ? initial.emiAmount.toFixed(2)
                : undefined
            }
          />
        </label>
        <label>
          EMI due day of the month
          <input
            className="dash-input"
            name="dueDay"
            type="number"
            min="1"
            max="31"
            step="1"
            placeholder="1–31"
            defaultValue={
              initial && initial.dueDay > 0 ? initial.dueDay : undefined
            }
          />
        </label>
      </div>
      <p className="text-xs leading-6 text-dash-muted">
        The status follows what is still owed: a debt with nothing left to pay
        is paid off. Recording a payment never moves real money — it only
        updates what you owe here.
      </p>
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
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

/**
 * Debts page: every loan and credit balance as a payoff card, the
 * overall summary on top, and add/edit plus record-payment. It
 * mirrors the bills page's list + confirm-step payment flow and the
 * goals page's card grid; the dashboard debt card links here.
 */
export default function DebtsView({
  user,
  initialTheme = "dark",
}: {
  user?: AuthUser;
  initialTheme?: WorkspaceTheme;
}) {
  const today = todayIst();
  const activity = useActivity<Debt>("/api/debts", ["debts", "dashboard"]);
  // The API may send nulls or decimal strings (the way goals do);
  // parseDebt coerces each record to the shared Debt shape.
  const debts = useMemo(
    () =>
      activity.items
        .map((item) => parseDebt(item))
        .filter((debt): debt is Debt => debt !== null),
    [activity.items],
  );
  const summary = useDebtSummary(debts);
  const [form, setForm] = useState<{
    mode: "add" | "edit";
    debt?: Debt;
  } | null>(null);
  const [paying, setPaying] = useState<Debt | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payDate, setPayDate] = useState(today);
  const [confirmingPay, setConfirmingPay] = useState(false);
  const [removing, setRemoving] = useState<Debt | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");

  function openPay(debt: Debt) {
    setPaying(debt);
    setPayAmount(Math.round(debt.remainingAmount * 100) / 100);
    setPayDate(today);
    setConfirmingPay(false);
    setSaveError("");
  }

  async function recordPayment() {
    if (!paying || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const saved = await activityRequest<{
        id: string;
        amount: number;
        paidDate: string;
        remainingAmount: number;
        status: string;
        paidOff: boolean;
      }>(`/api/debts/${encodeURIComponent(paying.id)}/payments`, {
        method: "POST",
        body: JSON.stringify({ amount: payAmount, paidDate: payDate }),
      });
      activity.patch(paying.id, (debt) => ({
        ...debt,
        remainingAmount: saved.remainingAmount,
        status: saved.status,
      }));
      setNotice(
        saved.paidOff
          ? `Payment recorded: ${formatINR(payAmount)} for ${paying.name} — the debt is now paid off. This only records the payment in FinVerse — no real money moved.`
          : `Payment recorded: ${formatINR(payAmount)} for ${paying.name}. ${formatINR(saved.remainingAmount)} still owed. This only records the payment in FinVerse — no real money moved.`,
      );
      notifyChanged(["debts", "dashboard"]);
      activity.refresh();
      setPaying(null);
    } catch (caught: unknown) {
      setSaveError(activityError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function removeDebt() {
    if (!removing || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      await activity.remove(removing.id);
      setNotice(`${removing.name} removed.`);
      setRemoving(null);
    } catch (caught: unknown) {
      setSaveError(activityError(caught));
    } finally {
      setSaving(false);
    }
  }

  const activeDebts = debts.filter(isActiveDebt);
  const paidOffDebts = debts.filter((debt) => !isActiveDebt(debt));

  /**
   * Save through activityRequest rather than activity.add/update:
   * the shared Debt type is the parsed shape (no nulls), while the
   * wire input carries nulls for absent optionals — and JSON drops
   * undefined, so an absent EMI or due day is omitted, never sent as
   * 0. The list update mirrors what add/update do internally
   * (prepend / replace with the saved record, then notify).
   */
  async function saveDebt(input: DebtInput, existing?: Debt) {
    const body = JSON.stringify({
      name: input.name,
      lender: input.lender,
      totalAmount: input.totalAmount,
      remainingAmount: input.remainingAmount,
      interestRateApr: input.interestRateApr,
      emiAmount: input.emiAmount,
      dueDay: input.dueDay,
    });
    if (existing) {
      const saved = await activityRequest<Debt>(
        `/api/debts/${encodeURIComponent(existing.id)}`,
        { method: "PUT", body },
      );
      activity.patch(existing.id, () => parseDebt(saved) ?? existing);
    } else {
      const saved = await activityRequest<Debt>("/api/debts", {
        method: "POST",
        body,
      });
      activity.append(parseDebt(saved) ?? saved);
    }
    notifyChanged(["debts", "dashboard"]);
  }

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      active="debts"
      title="Debts"
      subtitle="Every loan and credit balance, what you still owe, and your payoff progress."
      action={
        <button
          type="button"
          className="dash-primary h-9 px-3"
          onClick={() => setForm({ mode: "add" })}
        >
          Add a debt
        </button>
      }
    >
      {summary && !activity.loading && !activity.error && (
        <section className="dash-panel p-5" aria-label="Debt payoff summary">
          <h2 className="finance-panel-title">Payoff summary</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-xs text-dash-muted">Total still owed</p>
              <p className="mt-1 font-mono text-lg font-medium">
                {<Money value={summary.totalRemaining} />}
              </p>
              <p className="text-xs text-dash-muted">
                {activeDebts.length} active debt
                {activeDebts.length === 1 ? "" : "s"}
                {paidOffDebts.length
                  ? ` · ${paidOffDebts.length} paid off`
                  : ""}
              </p>
            </div>
            <div>
              <p className="text-xs text-dash-muted">Monthly EMI</p>
              <p className="mt-1 font-mono text-lg font-medium">
                {<Money value={summary.totalMonthlyEmi} />}
              </p>
              <p className="text-xs text-dash-muted">
                Across your active debts
              </p>
            </div>
            <div>
              <p className="text-xs text-dash-muted">Payoff progress</p>
              <p className="mt-1 font-mono text-lg font-medium">
                {Math.round(summary.payoffProgress)}% paid off
              </p>
              <div className="mt-2">
                <ProgressBar
                  value={summary.payoffProgress}
                  label="Overall payoff progress"
                  tone="accent"
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {notice && (
        <p role="status" className="text-sm text-dash-muted">
          {notice}
        </p>
      )}

      {form && (
        <section
          className="dash-panel p-5"
          aria-label={
            form.mode === "add" ? "Add a debt" : `Edit ${form.debt?.name}`
          }
        >
          <h2 className="finance-panel-title">
            {form.mode === "add" ? "Add a debt" : `Edit ${form.debt?.name}`}
          </h2>
          <div className="mt-3">
            <DebtForm
              initial={form.debt}
              submitLabel={form.mode === "add" ? "Add debt" : "Save changes"}
              onClose={() => setForm(null)}
              onSavingChange={setSaving}
              onSubmit={async (input) => {
                if (form.mode === "add") {
                  await saveDebt(input);
                  setNotice(`${input.name} added.`);
                } else if (form.debt) {
                  await saveDebt(input, form.debt);
                  setNotice(`${input.name} updated.`);
                }
              }}
            />
          </div>
        </section>
      )}

      {activity.loading ? (
        <p role="status" className="text-sm text-dash-muted">
          Loading debts…
        </p>
      ) : activity.error ? (
        <ActivityError error={activity.error} onRetry={activity.retry} />
      ) : debts.length === 0 ? (
        <div className="dash-panel p-5">
          <ActivityEmpty
            title="No debts yet"
            description="Add a loan or credit card balance and FinVerse tracks what you still owe, your monthly EMI, and your payoff progress."
            onAdd={() => setForm({ mode: "add" })}
            action="Add a debt"
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {debts.map((debt) => {
            const percent = payoffPercent(debt);
            const active = isActiveDebt(debt);
            return (
              <article
                key={debt.id}
                className="dash-panel p-5"
                aria-label={`${debt.name}, ${Math.round(percent)}% paid off`}
              >
                <PanelHeading icon="wallet" title={debt.name} />
                <p className="mt-1 text-xs text-dash-muted">
                  {debt.lender || "No lender recorded"}
                  {debt.dueDay > 0 ? ` · EMI due day ${debt.dueDay}` : ""}
                </p>
                <p className="mt-3 font-mono text-2xl font-semibold">
                  {Math.round(percent)}%
                </p>
                <p className="mt-1 text-sm text-dash-muted">
                  Paid{" "}
                  {<Money value={debt.totalAmount - debt.remainingAmount} />} of{" "}
                  {<Money value={debt.totalAmount} />} ·{" "}
                  {<Money value={debt.remainingAmount} />} still owed
                </p>
                <div className="mt-3">
                  <ProgressBar
                    value={percent}
                    label={`${debt.name} payoff progress`}
                    tone="accent"
                  />
                </div>
                <p className="mt-3 text-xs leading-5 text-dash-muted">
                  {debt.interestRateApr != null
                    ? `${debt.interestRateApr}% interest per year`
                    : "No interest rate recorded"}
                  {debt.emiAmount > 0
                    ? ` · EMI ${formatINR(debt.emiAmount)}/month`
                    : " · No EMI set"}
                </p>
                <p className="mt-1 text-xs text-dash-muted">
                  {active ? "Active" : "Paid off"}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {active && (
                    <button
                      type="button"
                      className="dash-small-button"
                      onClick={() => openPay(debt)}
                    >
                      Record a payment
                    </button>
                  )}
                  <button
                    type="button"
                    className="dash-small-button"
                    aria-label={`Edit ${debt.name}`}
                    onClick={() => setForm({ mode: "edit", debt })}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="dash-small-button"
                    aria-label={`Remove ${debt.name}`}
                    onClick={() => setRemoving(debt)}
                  >
                    Remove
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {paying && (
        <section
          className="dash-panel p-5"
          aria-label={`Record a payment for ${paying.name}`}
        >
          <h2 className="finance-panel-title">
            Record a payment · {paying.name}
          </h2>
          {confirmingPay ? (
            <div className="mt-3 space-y-3">
              <p className="text-sm leading-6">
                You are recording {<Money value={payAmount} />} for{" "}
                {paying.name} on{" "}
                {new Date(`${payDate}T12:00:00`).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
                . This only records the payment in FinVerse — no real money
                moves.
              </p>
              {saveError && (
                <p role="alert" className="text-sm text-dash-red">
                  {saveError}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  className="dash-primary"
                  disabled={saving}
                  onClick={recordPayment}
                >
                  {saving ? "Recording…" : "Confirm payment"}
                </button>
                <button
                  type="button"
                  className="dash-small-button"
                  disabled={saving}
                  onClick={() => setConfirmingPay(false)}
                >
                  Back
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-xs text-dash-muted">
                Amount (₹)
                <input
                  type="number"
                  min={0.01}
                  max={paying.remainingAmount}
                  step={0.01}
                  value={payAmount}
                  onChange={(event) => setPayAmount(Number(event.target.value))}
                  className="dash-input mt-1 block w-32 font-mono"
                />
              </label>
              <label className="text-xs text-dash-muted">
                Paid date
                <input
                  type="date"
                  value={payDate}
                  onChange={(event) => setPayDate(event.target.value)}
                  className="dash-input mt-1 block"
                />
              </label>
              <button
                type="button"
                className="dash-small-button"
                onClick={() => setConfirmingPay(true)}
                disabled={payAmount <= 0 || payAmount > paying.remainingAmount}
              >
                Review payment
              </button>
              <button
                type="button"
                className="dash-small-button"
                onClick={() => setPaying(null)}
              >
                Close
              </button>
              <p className="text-xs text-dash-muted">
                Still owed: {<Money value={paying.remainingAmount} />}
              </p>
            </div>
          )}
        </section>
      )}

      {removing && (
        <section
          className="dash-panel p-5"
          aria-label={`Remove ${removing.name}`}
        >
          <h2 className="finance-panel-title">Remove {removing.name}?</h2>
          <p className="mt-3 text-sm leading-6">
            This removes the debt and its payoff progress from FinVerse. It does
            not change anything with your lender, and it does not move real
            money.
          </p>
          {saveError && (
            <p role="alert" className="mt-3 text-sm text-dash-red">
              {saveError}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="dash-primary"
              disabled={saving}
              onClick={removeDebt}
            >
              {saving ? "Removing…" : "Remove debt"}
            </button>
            <button
              type="button"
              className="dash-small-button"
              disabled={saving}
              onClick={() => setRemoving(null)}
            >
              Keep it
            </button>
          </div>
        </section>
      )}
    </AppShell>
  );
}
