"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { clearDeepLinkParams } from "../../../lib/deep-link";
import { todayIst } from "../../../lib/market";
import {
  BILL_CATEGORIES,
  billCategoryLabel,
} from "../../../lib/bill-categories";
import { money } from "./data";
import { Icon, PanelHeading } from "./ui";
import { ActivityEmpty, ActivityError } from "./recent-transactions";
import styles from "./dashboard.module.css";
import { activityError, activityRequest, type Activity } from "./use-activity";
import {
  idempotencyHeaders,
  useSubmitKey,
  type SubmitOptions,
} from "../../../lib/idempotency.ts";
import { notifyChanged } from "../../../lib/activity-sync";
import {
  fetchPaymentConfig,
  openCashfreeCheckout,
} from "../../../lib/cashfree-checkout";
import { FvDialog } from "../../../components/fv-dialog";
import { MockCheckoutDialog } from "../../../components/mock-checkout";
import { dateKey } from "./spending-data";
import {
  billReviewFacts,
  paymentReviewFacts,
  ReviewReceipt,
  ReviewStep,
  savedId,
  type SavedRecord,
} from "./review-step";

type BillPayment = {
  id: string;
  amount: number;
  paidDate: string;
};

export type Bill = {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
  autoPay: boolean;
  /** "monthly" repeats: paying it creates the next occurrence. Null is a one-off bill. */
  recurrence: "monthly" | null;
  /** Bill category (missing-functionality audit, 4 Dec 2026): null is uncategorised. */
  category?: string | null;
  /** Cashfree Phase D "bill fund": FUNDED means the amount was
   * collected via checkout — collected is NOT paid to the biller. */
  paymentStatus?: string | null;
  paidTotal?: number;
  payments?: BillPayment[];
};

type BillInput = Omit<Bill, "id" | "paidTotal" | "payments">;

function BillRow({
  bill,
  onRemove,
  onEdit,
  onPay,
  onFund,
  onHistory,
  fundingId,
  mockPaymentsEnabled = false,
}: {
  bill: Bill;
  onRemove: (bill: Bill) => void;
  onEdit: (bill: Bill) => void;
  onPay: (bill: Bill) => void;
  /** Cashfree Phase D "bill fund": collect the amount via checkout. */
  onFund: (bill: Bill) => void;
  onHistory: (bill: Bill) => void;
  fundingId?: string | null;
  mockPaymentsEnabled?: boolean;
}) {
  const today = new Date(`${todayIst()}T12:00:00`);
  const soon = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 7,
  );
  const paidTotal = bill.paidTotal ?? 0;
  const payments = bill.payments ?? [];
  const fullyPaid = paidTotal >= bill.amount - 0.005;
  const overdue = bill.dueDate < dateKey(today);
  const dueSoon = bill.dueDate <= dateKey(soon);
  const daysUntilDue = Math.round(
    (Date.parse(bill.dueDate) - Date.parse(dateKey(today))) / 86400000,
  );
  // Phase 3 — mono due labels (Decocode): red only when overdue.
  const status = fullyPaid
    ? "PAID"
    : overdue
      ? `OVERDUE / ${-daysUntilDue} DAY${-daysUntilDue === 1 ? "" : "S"}`
      : daysUntilDue === 0
        ? "DUE / TODAY"
        : daysUntilDue === 1
          ? "DUE / 1 DAY"
          : `DUE / ${daysUntilDue} DAYS`;
  const remaining = Math.max(0, bill.amount - paidTotal);
  return (
    <li
      className={`flex min-h-14 flex-wrap items-center gap-2 border-b border-fv-hairline/60 py-3 ${
        overdue && !fullyPaid ? "border-l-2 border-l-fv-loss pl-3" : ""
      }`}
    >
      <div className="min-w-32 flex-1">
        <p className="truncate text-sm font-semibold" title={bill.name}>
          {bill.name}
        </p>
        <p className="mt-1 text-xs text-fv-muted">
          Due{" "}
          {new Date(`${bill.dueDate}T12:00:00`).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
          {bill.autoPay && dueSoon ? " · Auto-pay" : ""}
          {bill.recurrence === "monthly" ? " · Monthly" : ""}
          {bill.category ? ` · ${bill.category}` : ""}
        </p>
        {paidTotal > 0 && (
          <button
            type="button"
            className="mt-1 text-left text-xs text-fv-ink underline underline-offset-2"
            onClick={() => onHistory(bill)}
          >
            Paid {money(paidTotal)} of {money(bill.amount)}
            {payments.length
              ? ` · ${payments.length} payment${payments.length === 1 ? "" : "s"}`
              : ""}
          </button>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className="mb-1.5 font-mono text-sm font-semibold tabular-nums">
          {money(bill.amount)}
        </p>
        <span
          className={`font-mono text-[11px] tracking-[0.08em] ${
            fullyPaid
              ? "text-fv-muted"
              : overdue
                ? "font-semibold text-fv-loss"
                : dueSoon
                  ? "font-semibold text-fv-ink"
                  : "text-fv-muted"
          }`}
        >
          {status}
        </span>
      </div>
      {!fullyPaid && (
        <button
          type="button"
          onClick={() => onPay(bill)}
          // The spoken name starts with the visible text, so voice control
          // ("click Pay ₹1,850") works: WCAG 2.5.3 label in name.
          aria-label={`Pay ${money(remaining)} for ${bill.name}`}
          className="fv-on-volt shrink-0 rounded-full bg-fv-volt px-3.5 py-2 text-sm font-bold whitespace-nowrap"
        >
          Pay {money(remaining)} <span aria-hidden="true">→</span>
        </button>
      )}
      {/* Cashfree Phase D "bill fund": collects the amount via
          checkout and marks the bill funded. The copy says collected,
          never "paid to the biller" — biller settlement is not
          built. Shown only while the bill still owes money and has
          not been funded already. */}
      {!fullyPaid && bill.paymentStatus !== "FUNDED" && (
        <button
          type="button"
          onClick={() => onFund(bill)}
          disabled={fundingId === bill.id}
          aria-label={
            mockPaymentsEnabled
              ? `Fund ${money(remaining)} (Demo) for ${bill.name}, a demo payment`
              : `Fund ${money(remaining)} for ${bill.name} via Cashfree`
          }
          title={
            mockPaymentsEnabled
              ? "Demo payment — no real money moves. Marks this bill funded in FinVerse."
              : "Collect this bill's amount via Cashfree (UPI / card). The amount is collected, not paid to the biller."
          }
          className="shrink-0 rounded-full border border-fv-hairline px-3.5 py-2 text-sm font-semibold whitespace-nowrap hover:bg-fv-sage/40"
        >
          {fundingId === bill.id
            ? "Opening…"
            : mockPaymentsEnabled
              ? `Fund ${money(remaining)} (Demo)`
              : `Fund ${money(remaining)}`}
        </button>
      )}
      {bill.paymentStatus === "FUNDED" && !fullyPaid && (
        <span className="shrink-0 font-mono text-[11px] tracking-[0.08em] text-fv-muted">
          FUNDED · COLLECTED
        </span>
      )}
      <div className="flex shrink-0 gap-0.5">
        <button
          type="button"
          className="dash-icon-button !size-7 !min-w-7 !border-transparent !bg-none !shadow-none"
          aria-label={`Edit ${bill.name}`}
          title={`Edit ${bill.name}`}
          onClick={() => onEdit(bill)}
        >
          <Icon name="edit" className="size-3.5" />
        </button>
        <button
          type="button"
          className="dash-icon-button !size-7 !min-w-7 !border-transparent !bg-none !shadow-none hover:!text-fv-loss"
          aria-label={`Remove ${bill.name}`}
          title={`Remove ${bill.name}`}
          onClick={() => onRemove(bill)}
        >
          <Icon name="close" className="size-3.5" />
        </button>
      </div>
    </li>
  );
}

/** Shared by the bills page, which opens the same form in its own dialog. */
export function BillForm({
  initial,
  submitLabel,
  onSubmit,
  onClose,
  onSavingChange,
}: {
  initial?: Bill;
  submitLabel: string;
  onSubmit: (input: BillInput, options?: SubmitOptions) => Promise<SavedRecord>;
  onClose: () => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  // Phase 4: submit opens the review step; only Confirm saves.
  const [pending, setPending] = useState<BillInput | null>(null);
  const [receipt, setReceipt] = useState<{
    reference?: string;
    input: BillInput;
  } | null>(null);
  // B44 — one idempotency key per submit intent (see lib/idempotency.ts).
  const submitKey = useSubmitKey();

  async function confirmSave() {
    if (!pending || saving) return;
    setSaving(true);
    onSavingChange(true);
    setSaveError("");
    try {
      const result = await onSubmit(pending, {
        idempotencyKey: submitKey.key(),
      });
      setReceipt({ reference: savedId(result), input: pending });
      setPending(null);
      submitKey.reset();
    } catch (error) {
      setSaveError(activityError(error));
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  }

  if (receipt) {
    return (
      <ReviewReceipt
        reference={receipt.reference}
        summary={`${receipt.input.name} (${money(receipt.input.amount)}) ${submitLabel === "Add bill" ? "added" : "saved"}.`}
        onDone={onClose}
      />
    );
  }
  if (pending) {
    return (
      <ReviewStep
        title="Review this bill"
        intro="Check every detail before saving. Change anything that is wrong."
        facts={billReviewFacts(pending).map((fact) => ({
          ...fact,
          onChange: () => {
            setSaveError("");
            setPending(null);
            submitKey.reset();
          },
        }))}
        confirmLabel={submitLabel}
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
      className="fv-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        const form = new FormData(event.currentTarget);
        setSaveError("");
        // Phase 4: the form only builds the bill; Confirm on the
        // review step is what saves it. Mint the B44 key now, so the
        // intent already has its one key before Confirm runs.
        submitKey.key();
        setPending({
          name: String(form.get("name")).trim(),
          amount: Number(form.get("amount")),
          dueDate: String(form.get("dueDate")),
          autoPay: form.get("autoPay") === "on",
          recurrence: form.get("recurrence") === "monthly" ? "monthly" : null,
          // No category is stored NULL (uncategorised), not "".
          category: String(form.get("category") ?? "").trim() || null,
        });
      }}
    >
      <label>
        Bill name
        <input
          className="fv-input"
          name="name"
          required
          maxLength={80}
          pattern=".*\S.*"
          placeholder="e.g. Rent or Internet"
          defaultValue={initial?.name}
          autoFocus
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Amount (₹)
          <input
            className="fv-input"
            name="amount"
            type="number"
            min="0.01"
            max="100000000"
            step="0.01"
            required
            placeholder="0.00"
            defaultValue={initial ? initial.amount.toFixed(2) : undefined}
          />
        </label>
        <label>
          Due date
          <input
            className="fv-input"
            name="dueDate"
            type="date"
            min="1900-01-01"
            max="9999-12-31"
            required
            defaultValue={initial?.dueDate ?? todayIst()}
          />
        </label>
      </div>
      <label>
        Category
        <select
          className="fv-input"
          name="category"
          defaultValue={initial?.category ?? ""}
        >
          <option value="">No category</option>
          {BILL_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </label>
      <label>
        Repeats
        <select
          className="fv-input"
          name="recurrence"
          defaultValue={initial?.recurrence ?? ""}
        >
          <option value="">One-off (does not repeat)</option>
          <option value="monthly">
            Monthly (paying it creates next month&apos;s bill)
          </option>
        </select>
      </label>
      <label className="surface-inset !flex-row items-center gap-3 border p-4">
        <input
          className="size-4 accent-fv-volt"
          name="autoPay"
          type="checkbox"
          defaultChecked={initial?.autoPay}
        />
        <span className="text-sm">Already set up with auto-pay</span>
      </label>
      <p className="text-sm leading-6 text-fv-muted">
        Auto-pay bills are recorded as paid in FinVerse on their due date when
        you open the dashboard. That records the payment here. It does not pay
        your provider; your bank or provider&apos;s auto-pay does that.
      </p>
      {saveError && (
        <p role="alert" className="text-sm leading-6 text-fv-loss">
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

function PaymentForm({
  bill,
  onSubmit,
  onClose,
  onSavingChange,
}: {
  bill: Bill;
  onSubmit: (
    input: {
      amount: number;
      paidDate: string;
    },
    options?: SubmitOptions,
  ) => Promise<SavedRecord>;
  onClose: () => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const remaining = Math.max(
    0.01,
    Math.round((bill.amount - (bill.paidTotal ?? 0)) * 100) / 100,
  );
  // Phase 4: submit opens the review step; only Confirm saves.
  const [pending, setPending] = useState<{
    amount: number;
    paidDate: string;
  } | null>(null);
  const [receipt, setReceipt] = useState<{
    reference?: string;
    input: { amount: number; paidDate: string };
  } | null>(null);
  // B44 — one idempotency key per submit intent (see lib/idempotency.ts).
  const submitKey = useSubmitKey();

  async function confirmSave() {
    if (!pending || saving) return;
    setSaving(true);
    onSavingChange(true);
    setSaveError("");
    try {
      const result = await onSubmit(pending, {
        idempotencyKey: submitKey.key(),
      });
      setReceipt({ reference: savedId(result), input: pending });
      setPending(null);
      submitKey.reset();
    } catch (error) {
      setSaveError(activityError(error));
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  }

  if (receipt) {
    return (
      <ReviewReceipt
        reference={receipt.reference}
        summary={`Payment of ${money(receipt.input.amount)} recorded for ${bill.name}.`}
        onDone={onClose}
      />
    );
  }
  if (pending) {
    return (
      <ReviewStep
        title="Review this payment"
        intro="Check every detail before saving. Change anything that is wrong."
        facts={paymentReviewFacts(bill, pending).map((fact) => ({
          ...fact,
          onChange: () => {
            setSaveError("");
            setPending(null);
            submitKey.reset();
          },
        }))}
        confirmLabel="Record payment"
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
      className="fv-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        const form = new FormData(event.currentTarget);
        setSaveError("");
        // Phase 4: the form only builds the payment; Confirm on the
        // review step is what saves it. Mint the B44 key now, so the
        // intent already has its one key before Confirm runs.
        submitKey.key();
        setPending({
          amount: Number(form.get("amount")),
          paidDate: String(form.get("paidDate")),
        });
      }}
    >
      <p className="text-sm leading-7 text-fv-muted">
        Record a payment you made for{" "}
        <strong className="break-words font-medium text-fv-ink">
          {bill.name}
        </strong>{" "}
        ({money(bill.amount)} due
        {(bill.paidTotal ?? 0) > 0 &&
          `, ${money(bill.paidTotal ?? 0)} already paid`}
        ). Recording it also adds a matching expense transaction. It does not
        pay your provider.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Amount paid (₹)
          <input
            className="fv-input"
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
          Date paid
          <input
            className="fv-input"
            name="paidDate"
            type="date"
            min="1900-01-01"
            max="9999-12-31"
            required
            defaultValue={todayIst()}
          />
        </label>
      </div>
      {saveError && (
        <p role="alert" className="text-sm leading-6 text-fv-loss">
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
          {saving ? "Saving…" : "Record payment"}
        </button>
      </div>
    </form>
  );
}

function PaymentHistory({
  bill,
  onDelete,
}: {
  bill: Bill;
  onDelete: (paymentId: string) => Promise<void>;
}) {
  const [deletingId, setDeletingId] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const payments = bill.payments ?? [];
  return (
    <div>
      <p className="text-sm leading-7 text-fv-muted">
        Payments recorded for{" "}
        <strong className="break-words font-medium text-fv-ink">
          {bill.name}
        </strong>{" "}
        · {money(bill.paidTotal ?? 0)} of {money(bill.amount)}.
      </p>
      <p className="mt-2 text-sm leading-6 text-fv-muted">
        Removing a payment record does not remove the expense transaction it
        created.
      </p>
      {deleteError && (
        <p role="alert" className="mt-4 text-sm text-fv-loss">
          {deleteError}
        </p>
      )}
      {!payments.length ? (
        <p className="py-8 text-center text-sm text-fv-muted">
          No payments recorded yet.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {payments.map((payment) => (
            <li
              key={payment.id}
              className="surface-inset flex items-center gap-2 border px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm">{money(payment.amount)}</p>
                <p className="mt-1 text-xs text-fv-muted">
                  Paid{" "}
                  {new Date(`${payment.paidDate}T12:00:00`).toLocaleDateString(
                    "en-IN",
                    {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    },
                  )}
                </p>
              </div>
              <button
                type="button"
                className="dash-icon-button !size-7 !min-w-7 !border-transparent !bg-none !shadow-none hover:!text-fv-loss"
                aria-label={`Remove payment of ${money(payment.amount)}`}
                title="Remove this payment record"
                disabled={!!deletingId}
                onClick={async () => {
                  if (deletingId) return;
                  setDeletingId(payment.id);
                  setDeleteError("");
                  try {
                    await onDelete(payment.id);
                  } catch (error) {
                    setDeleteError(activityError(error));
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

/** Shared by the bills page, which opens the same form in its own dialog. */
export type BillFormInput = BillInput;

export default function UpcomingBills({
  activity,
  onPaymentRecorded,
  /** Phase 3 — the bills page's filter chips and sort. */
  filter = "all",
  sort = "due-date",
  /** Bill category filter ("all" or a category label — "Uncategorised" matches bills with no category). */
  category = "all",
  /**
   * Item 6 (command palette deep-link): "add" opens the add-bill form
   * on load; initialBillId opens the edit form for that bill once the
   * bills have loaded. An unknown id falls back to the bills list.
   */
  initialDialog,
  initialBillId = null,
  mockPaymentsEnabled = false,
}: {
  /** The bills fetch, owned by the dashboard so it can also feed the notification centre. */
  activity: Activity<Bill>;
  /** Called after a payment lands: the payment also creates an expense transaction, so the transactions list needs a refresh. */
  onPaymentRecorded?: () => void;
  /** What the auto-pay run on this load recorded, if anything (set by the dashboard). */
  filter?: "all" | "overdue" | "due-soon" | "paid";
  sort?: "due-date" | "amount" | "name";
  category?: string;
  initialDialog?: "add";
  initialBillId?: string | null;
  /** Mock (demo) gateway: in-app demo checkout instead of Cashfree. */
  mockPaymentsEnabled?: boolean;
}) {
  const { items, loading, error, retry, add, update, append, patch, remove } =
    activity;
  const [dialog, setDialog] = useState<
    "all" | "add" | "edit" | "remove" | "pay" | "history" | null
  >(null);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [returnToAll, setReturnToAll] = useState(false);
  // Item 6 (command palette deep-link): open the add form on load, or
  // the edit form for the given bill once the bills have loaded. An
  // unknown id falls back to the bills list. Same render-phase
  // adjustment as the dashboard deep-links (no setState in an effect):
  // the guard resets when the trigger clears (closing the form strips
  // ?dialog= from the URL — see closeEditor), so the action reopens.
  const billKey =
    initialDialog === "add"
      ? "add"
      : initialBillId
        ? `edit:${initialBillId}`
        : null;
  const [handledBillKey, setHandledBillKey] = useState<string | null>(null);
  if (billKey) {
    if (handledBillKey !== billKey) {
      if (billKey === "add") {
        setHandledBillKey(billKey);
        setDialog("add");
      } else if (!loading) {
        setHandledBillKey(billKey);
        const found = items.find((bill) => bill.id === initialBillId);
        if (found) {
          setSelected(found);
          setDialog("edit");
        } else {
          setDialog("all");
        }
      }
    }
  } else if (handledBillKey !== null) {
    setHandledBillKey(null);
  }
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  // Cashfree Phase D "bill fund": which bill is opening the
  // checkout, and the last fund error (shown under the list).
  const [fundingId, setFundingId] = useState<string | null>(null);
  const [fundError, setFundError] = useState("");
  const [mockBill, setMockBill] = useState<Bill | null>(null);
  const fundKey = useSubmitKey();
  const [query, setQuery] = useState("");
  const allBills = [...items].sort((a, b) =>
    a.dueDate.localeCompare(b.dueDate),
  );
  // Phase 3 filter + sort (bills page chips): overdue / due-soon are
  // unpaid bills by due date; paid is fully paid. Sort is a view
  // choice only — it never changes what is due.
  const todayKey = dateKey(new Date(`${todayIst()}T12:00:00`));
  const soonKey = dateKey(
    new Date(
      new Date(`${todayIst()}T12:00:00`).getFullYear(),
      new Date(`${todayIst()}T12:00:00`).getMonth(),
      new Date(`${todayIst()}T12:00:00`).getDate() + 7,
    ),
  );
  const isPaid = (bill: Bill) => (bill.paidTotal ?? 0) >= bill.amount - 0.005;
  const bills = allBills
    .filter((bill) =>
      filter === "overdue"
        ? !isPaid(bill) && bill.dueDate < todayKey
        : filter === "due-soon"
          ? !isPaid(bill) && bill.dueDate >= todayKey && bill.dueDate <= soonKey
          : filter === "paid"
            ? isPaid(bill)
            : true,
    )
    .filter((bill) =>
      category === "all" ? true : billCategoryLabel(bill.category) === category,
    )
    .sort((a, b) =>
      sort === "amount"
        ? b.amount - a.amount
        : sort === "name"
          ? a.name.localeCompare(b.name)
          : a.dueDate.localeCompare(b.dueDate),
    );
  const isFullyPaid = (bill: Bill) =>
    (bill.paidTotal ?? 0) >= bill.amount - 0.005;
  // "Upcoming Bills" is unpaid bills only — a fully-paid bill is done,
  // it must not take a slot or inflate what is due.
  const unpaidBills = bills.filter((bill) => !isFullyPaid(bill));
  const paidBills = bills.filter(isFullyPaid);
  const filtered = bills.filter((bill) =>
    bill.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const filteredUnpaid = filtered.filter((bill) => !isFullyPaid(bill));
  const filteredPaid = filtered.filter(isFullyPaid);
  // "Total due" is the unpaid remainder of unpaid bills due by the
  // end of the current month (overdue included) — not every bill on
  // the books regardless of date. The label says the scope.
  const monthEndKey = (() => {
    const now = new Date(`${todayIst()}T12:00:00`);
    return dateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  })();
  const dueByMonthEnd = unpaidBills.filter(
    (bill) => bill.dueDate <= monthEndKey,
  );
  const total =
    dueByMonthEnd.reduce(
      (sum, bill) =>
        sum + Math.round((bill.amount - (bill.paidTotal ?? 0)) * 100),
      0,
    ) / 100;
  // Auto-pay counts only bills actually scheduled — unpaid bills with
  // auto-pay on. A fully-paid bill is not scheduled for anything.
  const autoPayCount = unpaidBills.filter((bill) => bill.autoPay).length;
  // The selected bill is re-read from the live list so payment history
  // stays fresh after a payment is added or removed.
  const selectedBill = selected
    ? (items.find((bill) => bill.id === selected.id) ?? selected)
    : null;

  function openAdd(fromAll = false) {
    setReturnToAll(fromAll);
    setSaveError("");
    setDialog("add");
  }
  function openEditor(bill: Bill, kind: "edit" | "remove" | "pay" | "history") {
    setSelected(bill);
    setReturnToAll(dialog === "all");
    setSaveError("");
    setDialog(kind);
  }
  // Item 6 — a deep-linked bill form consumed its ?dialog= trigger;
  // strip it when the form fully closes (not when returning to the
  // bills list) so the palette action can reopen it.
  const router = useRouter();
  const pathname = usePathname();
  function stripBillTrigger() {
    clearDeepLinkParams(router, pathname, ["dialog", "id"]);
  }
  function closeEditor() {
    if (!saving) {
      setSaveError("");
      setDialog(returnToAll ? "all" : null);
      if (!returnToAll) stripBillTrigger();
    }
  }
  // Forms call this after a successful save, while `saving` is still true
  // (it resets in the form's finally block), so it must not gate on it.
  // The Cancel button is disabled while saving, and the modal chrome still
  // uses closeEditor.
  function closeAfterSave() {
    setSaveError("");
    setDialog(returnToAll ? "all" : null);
    if (!returnToAll) stripBillTrigger();
  }

  /**
   * Cashfree Phase D "bill fund": collect the bill's amount via the
   * Cashfree checkout. The amount is COLLECTED, not paid to the
   * biller — biller settlement is gated and not built. The customer
   * returns to /bills?fund=done&order=…, where the bills page polls
   * the order and marks the bill funded when the payment succeeds.
   */
  async function fundBill(bill: Bill) {
    if (fundingId) return;
    if (mockPaymentsEnabled) {
      setFundError("");
      setMockBill(bill);
      return;
    }
    setFundingId(bill.id);
    setFundError("");
    try {
      const config = await fetchPaymentConfig();
      if (!config.configured) {
        setFundError(
          "Payments are not configured on this account yet. Please try again later.",
        );
        return;
      }
      const order = await activityRequest<{
        paymentSessionId?: string;
        message?: string;
      }>(`/api/payments/bills/${encodeURIComponent(bill.id)}/fund`, {
        method: "POST",
        headers: idempotencyHeaders(fundKey.key()),
        body: JSON.stringify({ returnPath: "/bills?fund=done" }),
      });
      if (!order.paymentSessionId) {
        throw new Error(
          order.message ?? "Could not start the checkout. Please try again.",
        );
      }
      await openCashfreeCheckout(config.environment, order.paymentSessionId);
    } catch (caught: unknown) {
      setFundError(activityError(caught));
    } finally {
      setFundingId(null);
    }
  }
  async function recordPayment(
    billId: string,
    input: { amount: number; paidDate: string },
    options?: SubmitOptions,
  ) {
    const saved = await activityRequest<
      BillPayment & { nextBill: Bill | null }
    >(`/api/bills/${encodeURIComponent(billId)}/payments`, {
      method: "POST",
      headers: idempotencyHeaders(options?.idempotencyKey),
      body: JSON.stringify(input),
    });
    patch(billId, (bill) => {
      const payments = [saved, ...(bill.payments ?? [])];
      const paidTotal =
        payments.reduce(
          (sum, payment) => sum + Math.round(payment.amount * 100),
          0,
        ) / 100;
      return { ...bill, payments, paidTotal };
    });
    // A monthly bill's next occurrence rides back with the payment;
    // add it to the list without a refetch.
    if (saved.nextBill) append(saved.nextBill);
    setNotice("Payment recorded.");
    // The payment also created a matching expense transaction.
    notifyChanged(["bills", "dashboard", "readiness"]);
    onPaymentRecorded?.();
    // Phase 4: the saved payment carries the receipt reference.
    return saved;
  }
  async function removePayment(billId: string, paymentId: string) {
    await activityRequest(
      `/api/bills/${encodeURIComponent(billId)}/payments/${encodeURIComponent(paymentId)}`,
      { method: "DELETE" },
    );
    patch(billId, (bill) => {
      const payments = (bill.payments ?? []).filter(
        (payment) => payment.id !== paymentId,
      );
      const paidTotal =
        payments.reduce(
          (sum, payment) => sum + Math.round(payment.amount * 100),
          0,
        ) / 100;
      return { ...bill, payments, paidTotal };
    });
    setNotice("Payment record removed.");
    notifyChanged(["bills", "dashboard", "readiness"]);
  }

  return (
    <>
      <article
        className="dash-panel flex min-w-0 flex-col p-5"
        aria-busy={loading}
      >
        <PanelHeading icon="calendar" title="Upcoming bills">
          <div className="flex gap-2">
            <button
              className="dash-icon-button"
              aria-label="Add bill"
              title="Add bill"
              onClick={() => openAdd()}
              disabled={loading || !!error}
            >
              <Icon name="plus" className="size-3.5" />
            </button>
            <button
              className="dash-small-button"
              onClick={() => {
                setQuery("");
                setDialog("all");
              }}
            >
              See all<span className="sr-only"> bills</span>
            </button>
          </div>
        </PanelHeading>
        {loading ? (
          <p role="status" className="py-5 text-center text-sm text-fv-muted">
            Loading bills…
          </p>
        ) : error ? (
          <ActivityError error={error} onRetry={retry} />
        ) : !unpaidBills.length ? (
          paidBills.length ? (
            <p className="m-auto px-5 py-8 text-center text-sm leading-6 text-fv-muted">
              No upcoming bills. Everything due is paid.
            </p>
          ) : (
            <ActivityEmpty
              title="A little less to remember"
              description="Add your upcoming bills and keep every due date in one place."
              onAdd={() => openAdd()}
              action="Add your first bill"
            />
          )
        ) : (
          <ul className="mt-3 flex-1 space-y-2">
            {unpaidBills.slice(0, 5).map((bill) => (
              <BillRow
                key={bill.id}
                bill={bill}
                onRemove={(item) => openEditor(item, "remove")}
                onEdit={(item) => openEditor(item, "edit")}
                onPay={(item) => openEditor(item, "pay")}
                onFund={fundBill}
                fundingId={fundingId}
                mockPaymentsEnabled={mockPaymentsEnabled}
                onHistory={(item) => openEditor(item, "history")}
              />
            ))}
          </ul>
        )}
        {fundError && (
          <p role="alert" className="mt-3 text-sm text-fv-loss">
            {fundError}
          </p>
        )}
        {paidBills.length > 0 && !loading && !error && (
          <div className="mt-4 border-t border-fv-hairline pt-3">
            <p className="mb-2 text-xs text-fv-muted">
              Paid · {paidBills.length} bill{paidBills.length === 1 ? "" : "s"}
            </p>
            <ul className="space-y-2">
              {paidBills.slice(0, 3).map((bill) => (
                <BillRow
                  key={bill.id}
                  bill={bill}
                  onRemove={(item) => openEditor(item, "remove")}
                  onEdit={(item) => openEditor(item, "edit")}
                  onPay={(item) => openEditor(item, "pay")}
                  onFund={fundBill}
                  fundingId={fundingId}
                  mockPaymentsEnabled={mockPaymentsEnabled}
                  onHistory={(item) => openEditor(item, "history")}
                />
              ))}
            </ul>
            {paidBills.length > 3 && (
              <p className="mt-2 text-xs text-fv-muted">
                And {paidBills.length - 3} more paid bill
                {paidBills.length - 3 === 1 ? "" : "s"}. See all bills.
              </p>
            )}
          </div>
        )}
        {!error && !loading && (
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-fv-hairline pt-3">
            <div className={styles.mini}>
              <p className={styles.miniLabel}>
                Total due by month-end · {dueByMonthEnd.length} unpaid bill
                {dueByMonthEnd.length === 1 ? "" : "s"}
              </p>
              <p className={styles.miniValue}>{money(total)}</p>
            </div>
            <div className={styles.mini}>
              <p className={styles.miniLabel}>Auto-pay</p>
              <p className={styles.miniValue}>{`${autoPayCount} scheduled`}</p>
            </div>
          </div>
        )}
        <span role="status" className="sr-only">
          {notice}
        </span>
      </article>
      {dialog === "all" && (
        <FvDialog
          eyebrow="Bills"
          title="All bills"
          onClose={() => setDialog(null)}
        >
          <div className="mb-5 flex items-center justify-between gap-3">
            <p className="text-xs text-fv-muted">
              {unpaidBills.length} upcoming · {money(total)} due by month-end ·{" "}
              {paidBills.length} paid
            </p>
            <button
              className="dash-small-button gap-1.5"
              onClick={() => openAdd(true)}
              disabled={loading || !!error}
            >
              <Icon name="plus" className="size-3" />
              Add bill
            </button>
          </div>
          <label className="text-sm text-fv-muted">
            Search bills
            <input
              className="fv-input mt-2 w-full"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name"
            />
          </label>
          {loading ? (
            <p role="status" className="py-8 text-center text-sm text-fv-muted">
              Loading bills…
            </p>
          ) : error ? (
            <ActivityError error={error} onRetry={retry} />
          ) : (
            <>
              {filteredUnpaid.length > 0 && (
                <>
                  <p className="mt-4 mb-2 text-xs text-fv-muted">
                    Upcoming · {filteredUnpaid.length} unpaid bill
                    {filteredUnpaid.length === 1 ? "" : "s"}
                  </p>
                  <ul className="space-y-3">
                    {filteredUnpaid.map((bill) => (
                      <BillRow
                        key={bill.id}
                        bill={bill}
                        onRemove={(item) => openEditor(item, "remove")}
                        onEdit={(item) => openEditor(item, "edit")}
                        onPay={(item) => openEditor(item, "pay")}
                        onFund={fundBill}
                        fundingId={fundingId}
                        mockPaymentsEnabled={mockPaymentsEnabled}
                        onHistory={(item) => openEditor(item, "history")}
                      />
                    ))}
                  </ul>
                </>
              )}
              {filteredPaid.length > 0 && (
                <>
                  <p className="mt-5 mb-2 text-xs text-fv-muted">
                    Paid · {filteredPaid.length} bill
                    {filteredPaid.length === 1 ? "" : "s"}
                  </p>
                  <ul className="space-y-3">
                    {filteredPaid.map((bill) => (
                      <BillRow
                        key={bill.id}
                        bill={bill}
                        onRemove={(item) => openEditor(item, "remove")}
                        onEdit={(item) => openEditor(item, "edit")}
                        onPay={(item) => openEditor(item, "pay")}
                        onFund={fundBill}
                        fundingId={fundingId}
                        mockPaymentsEnabled={mockPaymentsEnabled}
                        onHistory={(item) => openEditor(item, "history")}
                      />
                    ))}
                  </ul>
                </>
              )}
              {!filtered.length && (
                <p className="py-10 text-center text-sm text-fv-muted">
                  {bills.length
                    ? "No bills match your search."
                    : "No bills yet. Add one to get started."}
                </p>
              )}
            </>
          )}
        </FvDialog>
      )}
      {dialog === "add" && (
        <FvDialog
          eyebrow="Bills"
          title="Add upcoming bill"
          onClose={closeEditor}
          busy={saving}
        >
          <BillForm
            submitLabel="Add bill"
            onSubmit={async (input) => {
              const saved = await add(input);
              setNotice("Bill added successfully.");
              return saved;
            }}
            onClose={closeAfterSave}
            onSavingChange={setSaving}
          />
        </FvDialog>
      )}
      {dialog === "edit" && selectedBill && (
        <FvDialog
          eyebrow="Bills"
          title="Edit bill"
          onClose={closeEditor}
          busy={saving}
        >
          <BillForm
            initial={selectedBill}
            submitLabel="Save changes"
            onSubmit={async (input) => {
              const saved = await update(selectedBill.id, input);
              setNotice("Bill updated.");
              return saved;
            }}
            onClose={closeAfterSave}
            onSavingChange={setSaving}
          />
        </FvDialog>
      )}
      {dialog === "pay" && selectedBill && (
        <FvDialog
          eyebrow="Bills"
          title="Record payment"
          onClose={closeEditor}
          busy={saving}
        >
          <PaymentForm
            bill={selectedBill}
            onSubmit={(input, options) =>
              recordPayment(selectedBill.id, input, options)
            }
            onClose={closeAfterSave}
            onSavingChange={setSaving}
          />
        </FvDialog>
      )}
      {dialog === "history" && selectedBill && (
        <FvDialog eyebrow="Bills" title="Payment history" onClose={closeEditor}>
          <PaymentHistory
            bill={selectedBill}
            onDelete={(paymentId) => removePayment(selectedBill.id, paymentId)}
          />
        </FvDialog>
      )}
      {dialog === "remove" && selectedBill && (
        <FvDialog eyebrow="Bills" title="Remove bill" onClose={closeEditor}>
          <p className="text-sm leading-7 text-fv-muted">
            Remove{" "}
            <strong className="break-words font-medium text-fv-ink">
              {selectedBill.name}
            </strong>{" "}
            ({money(selectedBill.amount)}) from your bills? This only removes
            the reminder
            {(selectedBill.payments ?? []).length
              ? " and its payment history"
              : ""}
            . Expense transactions recorded from its payments stay in your
            records.
          </p>
          {saveError && (
            <p role="alert" className="mt-4 text-sm text-fv-loss">
              {saveError}
            </p>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <button
              className="dash-small-button"
              onClick={closeEditor}
              disabled={saving}
            >
              Keep bill
            </button>
            <button
              className="dash-primary"
              disabled={saving}
              onClick={async () => {
                if (saving) return;
                setSaving(true);
                setSaveError("");
                try {
                  await remove(selectedBill.id);
                  setNotice(`${selectedBill.name} removed.`);
                  setDialog(returnToAll ? "all" : null);
                } catch (error) {
                  setSaveError(activityError(error));
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? "Removing…" : "Remove bill"}
            </button>
          </div>
        </FvDialog>
      )}
      {mockBill && (
        <MockCheckoutDialog
          title={`Fund ${mockBill.name}`}
          description="Demo bill fund — collected in FinVerse, not paid to the biller"
          amountMinor={Math.round(
            (mockBill.amount - (mockBill.paidTotal ?? 0)) * 100,
          )}
          endpoint={`/api/payments/mock/bills/${encodeURIComponent(mockBill.id)}/fund`}
          successMessage="This bill is marked funded in FinVerse. The demo payment shows in your billing history."
          onClose={() => setMockBill(null)}
          onSuccess={() => {
            patch(mockBill.id, (bill) => ({
              ...bill,
              paymentStatus: "FUNDED",
              paidTotal: bill.amount,
            }));
            setNotice(`${mockBill.name} funded (demo payment).`);
            notifyChanged(["bills", "dashboard", "readiness"]);
            onPaymentRecorded?.();
          }}
        />
      )}
    </>
  );
}
