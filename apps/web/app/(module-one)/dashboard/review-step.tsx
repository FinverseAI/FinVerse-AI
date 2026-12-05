"use client";

import { formatPrice } from "../../../lib/market";
import { money } from "./data";
import { cents, type FinancialGoal } from "../../../lib/profile";

/**
 * Phase 4 review-before-commit (plan v2 §8, Velto pattern in the locked
 * system): every money mutation pauses on one screen listing every fact
 * with a Change link per fact, then Confirm saves it and a receipt
 * (reference + "✓ Recorded") confirms it. Forms keep their fields; only
 * the submit flow gains this step. One shared component, used by every
 * flow — no per-flow review UI.
 *
 * A fact's Change link returns to the form so that fact can be edited;
 * nothing is saved until Confirm is pressed, and a failed save (for
 * example the guest 403) stays on the review screen as a visible error.
 */

export type ReviewFact = {
  label: string;
  value: string;
  /** Returns to the form so this fact can be changed. */
  onChange?: () => void;
};

export function formatReviewDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function ReviewStep({
  title,
  intro,
  facts,
  confirmLabel,
  onConfirm,
  onBack,
  saving = false,
  error = "",
}: {
  title: string;
  intro?: string;
  facts: ReviewFact[];
  confirmLabel: string;
  onConfirm: () => void;
  onBack: () => void;
  saving?: boolean;
  error?: string;
}) {
  return (
    <div>
      <h3 className="text-xl font-semibold">{title}</h3>
      {intro && <p className="mt-1 text-sm leading-6 text-fv-muted">{intro}</p>}
      <dl className="mt-4 space-y-3">
        {facts.map((fact) => (
          <div
            key={fact.label}
            className="surface-inset flex items-start justify-between gap-3 border px-3 py-2.5"
          >
            <dt className="text-xs text-fv-muted">{fact.label}</dt>
            <dd className="min-w-0 text-right text-sm font-medium break-words">
              {fact.value}
            </dd>
            {fact.onChange && (
              <button
                type="button"
                className="shrink-0 text-xs text-fv-ink underline underline-offset-2"
                aria-label={`Change ${fact.label}`}
                onClick={fact.onChange}
                disabled={saving}
              >
                Change
              </button>
            )}
          </div>
        ))}
      </dl>
      {error && (
        <p role="alert" className="mt-4 text-sm leading-6 text-fv-loss">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          className="dash-small-button"
          onClick={onBack}
          disabled={saving}
        >
          Back to edit
        </button>
        <button
          type="button"
          className="dash-primary"
          onClick={onConfirm}
          disabled={saving}
        >
          {saving ? "Saving…" : confirmLabel}
        </button>
      </div>
    </div>
  );
}

export function ReviewReceipt({
  reference,
  summary,
  onDone,
}: {
  /** The saved record's id, returned by the server. */
  reference?: string;
  summary: string;
  onDone: () => void;
}) {
  return (
    <div role="status">
      <p className="text-sm font-semibold text-fv-ink">✓ Recorded</p>
      <p className="mt-2 text-sm leading-7 text-fv-ink">{summary}</p>
      {reference && (
        <p className="mt-1 font-mono text-xs text-fv-muted">
          Reference: {reference}
        </p>
      )}
      <div className="mt-6 flex justify-end">
        <button type="button" className="dash-primary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

/** The save callback's return: the saved record, when the server sent one. */
export type SavedRecord = { id?: string } | void;

/** Pulls the reference id out of a save result, if the server sent one. */
export function savedId(result: SavedRecord): string | undefined {
  return result && typeof result === "object" ? result.id : undefined;
}

export function transactionReviewFacts(transaction: {
  name: string;
  category: string;
  amount: number;
  date: string;
}): ReviewFact[] {
  return [
    { label: "Description", value: transaction.name },
    {
      label: "Type",
      value: transaction.amount >= 0 ? "Income" : "Expense",
    },
    { label: "Amount", value: money(transaction.amount) },
    { label: "Category", value: transaction.category },
    { label: "Date", value: formatReviewDate(transaction.date) },
  ];
}

export function billReviewFacts(input: {
  name: string;
  amount: number;
  dueDate: string;
  autoPay: boolean;
  recurrence: "monthly" | null;
  category?: string | null;
}): ReviewFact[] {
  return [
    { label: "Bill name", value: input.name },
    { label: "Amount", value: money(input.amount) },
    { label: "Due date", value: formatReviewDate(input.dueDate) },
    {
      label: "Category",
      value: input.category?.trim() ? input.category : "No category",
    },
    {
      label: "Repeats",
      value: input.recurrence === "monthly" ? "Monthly" : "One-off",
    },
    { label: "Auto-pay", value: input.autoPay ? "Yes" : "No" },
  ];
}

export function paymentReviewFacts(
  bill: { name: string; amount: number; paidTotal?: number },
  input: { amount: number; paidDate: string },
): ReviewFact[] {
  const remaining = Math.max(
    0,
    Math.round((bill.amount - (bill.paidTotal ?? 0) - input.amount) * 100) /
      100,
  );
  return [
    { label: "Bill", value: bill.name },
    { label: "Amount paid", value: money(input.amount) },
    { label: "Date paid", value: formatReviewDate(input.paidDate) },
    { label: "Bill total", value: money(bill.amount) },
    { label: "Remaining after payment", value: money(remaining) },
  ];
}

export function contributionReviewFacts(
  goal: FinancialGoal,
  input: { amount: number; date: string; note?: string },
): ReviewFact[] {
  const savedAfter =
    (cents(goal.saved_amount ?? "0") + Math.round(input.amount * 100)) / 100;
  return [
    { label: "Goal", value: goal.name },
    { label: "Amount", value: money(input.amount) },
    { label: "Date", value: formatReviewDate(input.date) },
    {
      label: "Note",
      value: input.note?.trim() ? input.note.trim() : "No note",
    },
    { label: "Saved after this", value: money(savedAfter) },
    { label: "Target", value: money(Number(goal.target_amount)) },
  ];
}

export function goalReviewFacts(goal: {
  name: string;
  target_amount: string;
  target_date: string;
  priority: string;
  saved_amount?: string | null;
}): ReviewFact[] {
  return [
    { label: "Goal name", value: goal.name },
    { label: "Target amount", value: money(Number(goal.target_amount)) },
    { label: "Target date", value: formatReviewDate(goal.target_date) },
    { label: "Priority", value: goal.priority },
    {
      label: "Already saved",
      value: money(cents(goal.saved_amount ?? "0") / 100),
    },
  ];
}

export function holdingReviewFacts(data: {
  symbol: string;
  quantity: number;
  buyPrice: number;
  buyDate: string;
  currency: string;
  name?: string;
  sector?: string;
}): ReviewFact[] {
  const facts: ReviewFact[] = [
    { label: "Symbol", value: data.symbol },
    { label: "Quantity", value: String(data.quantity) },
    {
      label: "Average purchase cost",
      value: formatPrice(data.buyPrice, data.currency),
    },
    {
      label: "Total cost",
      value: formatPrice(data.quantity * data.buyPrice, data.currency),
    },
    { label: "Buy date", value: formatReviewDate(data.buyDate) },
    { label: "Currency", value: data.currency },
  ];
  if (data.name?.trim())
    facts.push({ label: "Company name", value: data.name.trim() });
  if (data.sector?.trim())
    facts.push({ label: "Sector", value: data.sector.trim() });
  return facts;
}

export function alertReviewFacts(input: {
  symbol: string;
  name?: string | null;
  direction: string;
  price: string;
  currency?: string | null;
  currentPrice?: number | null;
}): ReviewFact[] {
  const target =
    input.currency != null
      ? formatPrice(Number(input.price), input.currency)
      : input.price;
  const facts: ReviewFact[] = [
    {
      label: "Stock",
      value: input.name ? `${input.name} (${input.symbol})` : input.symbol,
    },
    {
      label: "Alert",
      value: input.direction === "above" ? "At or above" : "At or below",
    },
    { label: "Target price", value: target },
  ];
  if (input.currentPrice != null) {
    facts.push({
      label: "Current price",
      value:
        input.currency != null
          ? formatPrice(input.currentPrice, input.currency)
          : String(input.currentPrice),
    });
  }
  return facts;
}
