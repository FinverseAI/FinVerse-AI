"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { activityError } from "./use-activity";
import {
  committedBills,
  dateKey,
  monthlyCashFlow,
  periodRange,
  yearlyCashFlow,
  type BillForForecast,
} from "./spending-data";
import {
  incomeCategories,
  transactionCategories,
  money,
  normalizeCategory,
  type Transaction,
} from "./data";
import { transactionsToCsv } from "../../../lib/export-csv";
import { useSubmitKey, type SubmitOptions } from "../../../lib/idempotency.ts";
import { accountReportToPdf, transactionsToPdf } from "../../../lib/export-pdf";
import { transactionsToXlsx } from "../../../lib/export-xlsx";
import { GUEST_COOKIE_NAME } from "../../../lib/guest-client";
import { canUseProFeature } from "../../../lib/pro";
import { profileTotals, type FinancialProfile } from "../../../lib/profile";
import type {
  DashboardNotification,
  WeeklySummary,
} from "../../../lib/notifications";
import { useToast } from "../../../lib/toast";
import { formatFetchedAt, formatPrice, todayIst } from "../../../lib/market";
import { Icon, MiniStat } from "./ui";
import { FvDialog } from "../../../components/fv-dialog";
import {
  ReviewReceipt,
  ReviewStep,
  savedId,
  transactionReviewFacts,
  type SavedRecord,
} from "./review-step";

export type DialogKind =
  | "transaction"
  | "transactions"
  | "edit-transaction"
  | "remove-transaction"
  | "goal"
  | "report"
  | "notifications";
const titles: Record<DialogKind, string> = {
  transaction: "Add transaction",
  transactions: "Transactions",
  "edit-transaction": "Edit transaction",
  "remove-transaction": "Remove transaction",
  goal: "Add savings goal",
  report: "Account report",
  notifications: "Notifications",
};
/** Mono eyebrow per dialog — the Phase 1 dialog template. */
const eyebrows: Record<DialogKind, string> = {
  transaction: "Transactions",
  transactions: "Transactions",
  "edit-transaction": "Transactions",
  "remove-transaction": "Transactions",
  goal: "Goals",
  report: "Report",
  notifications: "Notifications",
};
function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
type DialogProps = {
  kind: DialogKind;
  onClose: () => void;
  transactions: Transaction[];
  transactionsLoading: boolean;
  transactionsError: string;
  onRetryTransactions: () => void;
  notifications: DashboardNotification[];
  notificationsLoading: boolean;
  notificationsError: string;
  onRetryNotifications: () => void;
  /** Item 13 — in-app weekly summary (bills due, alerts fired,
   * spending vs last week) and whether its toggle is on. */
  weeklySummary?: WeeklySummary | null;
  weeklyOn?: boolean;
  query: string;
  onQuery: (query: string) => void;
  profile: FinancialProfile;
  /** The dashboard month the report's actuals follow; defaults to the current month. */
  month?: string;
  /** Bills feed the report's unpaid-bills line; optional so the dialog stays usable without them. */
  bills?: BillForForecast[];
  onTransaction: (
    transaction: Omit<Transaction, "id">,
    options?: SubmitOptions,
  ) => Promise<SavedRecord>;
  editingTransaction: Transaction | null;
  onEditTransaction: (transaction: Transaction) => void;
  onRemoveTransaction: (transaction: Transaction) => void;
  onTransactionEdit: (
    id: string,
    transaction: Omit<Transaction, "id">,
  ) => Promise<SavedRecord>;
  onTransactionRemove: (id: string) => Promise<void>;
};
export function DashboardDialog({
  kind,
  onClose,
  transactions,
  transactionsLoading,
  transactionsError,
  onRetryTransactions,
  notifications,
  notificationsLoading,
  notificationsError,
  onRetryNotifications,
  weeklySummary = null,
  weeklyOn = false,
  query,
  onQuery,
  profile,
  month,
  bills = [],
  onTransaction,
  editingTransaction,
  onEditTransaction,
  onRemoveTransaction,
  onTransactionEdit,
  onTransactionRemove,
}: DialogProps) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [reportExporting, setReportExporting] = useState<"pdf" | "xlsx" | null>(
    null,
  );
  const [reportExportError, setReportExportError] = useState("");
  // Cashfree Phase B — PDF export is a Pro feature (decided by Vivek,
  // 5 Dec 2026). The dialog loads the subscription status on open;
  // null means "not loaded" and fails OPEN, so a transient error never
  // locks anyone out of an export. Guests skip the fetch entirely —
  // the demo shows everything.
  const [proStatus, setProStatus] = useState<{
    proConfigured: boolean;
    isPro: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    try {
      const guest = document.cookie
        .split(";")
        .some((part) => part.trim().startsWith(`${GUEST_COOKIE_NAME}=`));
      if (guest) return;
    } catch {
      return;
    }
    fetch("/api/payments/subscription/status", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (
          data: {
            proConfigured?: boolean;
            subscription?: { status?: string } | null;
          } | null,
        ) => {
          if (!cancelled && data) {
            setProStatus({
              proConfigured: data.proConfigured ?? false,
              isPro: data.subscription?.status === "ACTIVE",
            });
          }
        },
      )
      .catch(() => {
        // Fail open: the export stays available when the status
        // cannot be loaded.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const pdfLocked =
    proStatus !== null && proStatus.proConfigured && !proStatus.isPro;
  const [reportPeriod, setReportPeriod] = useState<"monthly" | "yearly">(
    "monthly",
  );
  const totals = profileTotals(profile);
  // Plan vs actual (team decision, 24 November 2026): the plan comes
  // from the saved profile, the actuals from recorded transactions,
  // and the report shows them side by side, never mixed. The actuals
  // follow the dashboard month, like every other card.
  const reportNow = new Date(`${todayIst()}T12:00:00`);
  const reportMonth = month ?? dateKey(reportNow).slice(0, 7);
  const reportMonthDate = new Date(`${reportMonth}-01T12:00:00`);
  const reportMonthLabel = reportMonthDate.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
  const actual = monthlyCashFlow(transactions, reportMonth);
  const yearly =
    reportPeriod === "yearly"
      ? yearlyCashFlow(transactions, reportMonth.slice(0, 4))
      : null;
  const exportName = `finverse-account-report-${yearly?.year ?? reportMonth}`;
  const committed = committedBills(
    bills,
    periodRange("monthly", reportMonthDate).end,
  );
  // The spreadsheet exports carry the same rows as the PDF report:
  // the monthly plan, the recorded actuals for the selected month,
  // and the unpaid bills committed by month-end. Amounts follow the
  // transaction convention (income positive, spending negative).
  const reportRows = [
    {
      date: dateKey(reportNow),
      name: "Current savings (snapshot)",
      category: "Monthly plan",
      amount: totals.savings,
    },
    {
      date: dateKey(reportNow),
      name: "Monthly income",
      category: "Monthly plan",
      amount: totals.income,
    },
    {
      date: dateKey(reportNow),
      name: "Monthly expenses",
      category: "Monthly plan",
      amount: -totals.expenses,
    },
    {
      date: dateKey(reportNow),
      name: "Savings target",
      category: "Monthly plan",
      amount: -totals.target,
    },
    {
      date: dateKey(reportNow),
      name: "Surplus after target",
      category: "Monthly plan",
      amount: totals.surplus,
    },
    {
      date: dateKey(reportNow),
      name: "Recorded income",
      category: `Actual: ${reportMonthLabel}`,
      amount: actual.income,
    },
    {
      date: dateKey(reportNow),
      name: "Recorded expenses",
      category: `Actual: ${reportMonthLabel}`,
      amount: -actual.expenses,
    },
    {
      date: dateKey(reportNow),
      name: "Net recorded flow",
      category: `Actual: ${reportMonthLabel}`,
      amount: actual.net,
    },
    {
      date: dateKey(reportNow),
      name: "Unpaid bills due by month-end",
      category: `Actual: ${reportMonthLabel}`,
      amount: -committed.total,
    },
  ];
  const exportRows = yearly
    ? [yearly, ...yearly.months.filter(({ count }) => count > 0)].flatMap(
        (row) => {
          const label = "month" in row ? row.month : yearly.year;
          return [
            { name: "Recorded income", amount: row.income },
            { name: "Recorded expenses", amount: -row.expenses },
            { name: "Net recorded flow", amount: row.net },
          ].map((metric) => ({
            ...metric,
            date: `${label}${label.length === 4 ? "-12" : ""}-01`,
            category: `Actual: ${label}`,
          }));
        },
      )
    : reportRows;
  function exportReportCsv() {
    download(
      new Blob([transactionsToCsv(exportRows)], {
        type: "text/csv;charset=utf-8",
      }),
      `${exportName}.csv`,
    );
  }
  async function exportReportXlsx() {
    if (reportExporting) return;
    setReportExporting("xlsx");
    setReportExportError("");
    try {
      const bytes = await transactionsToXlsx(exportRows);
      download(
        new Blob([bytes as BlobPart], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `${exportName}.xlsx`,
      );
    } catch {
      setReportExportError("The Excel export failed. Please try again.");
    } finally {
      setReportExporting(null);
    }
  }
  async function exportReportPdf() {
    if (reportExporting) return;
    // Pro gate (Cashfree Phase B): when a Pro plan is configured and
    // this signed-in user is not Pro, PDF export is refused with an
    // upgrade note instead of generating the file. CSV/XLSX stay free.
    // Guests and unloaded/failed status fail open (see canUseProFeature).
    let guest = false;
    try {
      guest = document.cookie
        .split(";")
        .some((part) => part.trim().startsWith(`${GUEST_COOKIE_NAME}=`));
    } catch {
      // A cookie read failure leaves guest false; the Pro gate then
      // fails open only if the status load also fails.
    }
    if (
      !canUseProFeature({
        guest,
        proConfigured: proStatus?.proConfigured ?? false,
        isPro: proStatus ? proStatus.isPro : null,
      })
    ) {
      setReportExportError(
        "PDF export is a Pro feature — subscribe to Pro in Settings → Billing to unlock it.",
      );
      return;
    }
    setReportExporting("pdf");
    setReportExportError("");
    try {
      const bytes = await accountReportToPdf({
        generatedOn: dateKey(reportNow),
        monthLabel: reportMonthLabel,
        plan: totals,
        actual,
        committedBills: committed,
        yearly: yearly ?? undefined,
      });
      download(
        new Blob([bytes as BlobPart], { type: "application/pdf" }),
        `${exportName}.pdf`,
      );
    } catch {
      setReportExportError("The PDF export failed. Please try again.");
    } finally {
      setReportExporting(null);
    }
  }
  return (
    <FvDialog
      eyebrow={eyebrows[kind]}
      title={titles[kind]}
      busy={saving}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      {kind === "transaction" && (
        <>
          <TransactionForm
            submitLabel="Add transaction"
            disabled={transactionsLoading || !!transactionsError}
            onSubmit={onTransaction}
            onClose={onClose}
            onSavingChange={setSaving}
            existingCategories={transactions
              .filter((item) => item.amount < 0)
              .map((item) => item.category)}
          />
          {transactionsError && (
            <div role="alert" className="mt-4 text-sm text-fv-loss">
              <p>{transactionsError}</p>
              <button
                type="button"
                className="dash-small-button mt-3"
                onClick={onRetryTransactions}
              >
                Try again
              </button>
            </div>
          )}
        </>
      )}
      {kind === "edit-transaction" && editingTransaction && (
        <TransactionForm
          initial={editingTransaction}
          submitLabel="Save changes"
          onSubmit={(transaction) =>
            onTransactionEdit(editingTransaction.id, transaction)
          }
          onClose={onClose}
          onSavingChange={setSaving}
          existingCategories={transactions
            .filter((item) => item.amount < 0)
            .map((item) => item.category)}
        />
      )}
      {kind === "remove-transaction" && editingTransaction && (
        <div>
          <p className="text-sm leading-7 text-fv-muted">
            Remove{" "}
            <strong className="break-words font-medium text-fv-ink">
              {editingTransaction.name}
            </strong>{" "}
            ({money(Math.abs(editingTransaction.amount))}) from your
            transactions? This also removes it from spending analysis.
          </p>
          {saveError && (
            <p role="alert" className="mt-4 text-sm text-fv-loss">
              {saveError}
            </p>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <button
              className="dash-small-button"
              onClick={onClose}
              disabled={saving}
            >
              Keep transaction
            </button>
            <button
              className="dash-primary"
              disabled={saving}
              onClick={async () => {
                if (saving) return;
                setSaving(true);
                setSaveError("");
                try {
                  await onTransactionRemove(editingTransaction.id);
                  onClose();
                } catch (error) {
                  setSaveError(activityError(error));
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? "Removing…" : "Remove transaction"}
            </button>
          </div>
        </div>
      )}
      {kind === "transactions" && transactionsLoading && (
        <p role="status" className="py-8 text-center text-sm text-fv-muted">
          Loading transactions…
        </p>
      )}
      {kind === "transactions" && transactionsError && (
        <div role="alert">
          <p className="text-sm text-fv-loss">{transactionsError}</p>
          <button
            className="dash-small-button mt-4"
            onClick={onRetryTransactions}
          >
            Try again
          </button>
        </div>
      )}
      {kind === "transactions" &&
        !transactionsLoading &&
        !transactionsError && (
          <TransactionTable
            transactions={transactions}
            query={query}
            onQuery={onQuery}
            onEdit={onEditTransaction}
            onRemove={onRemoveTransaction}
          />
        )}
      {kind === "report" && (
        <div className="space-y-4">
          <label className="fv-form text-sm text-fv-muted">
            Report period
            <select
              className="fv-input"
              value={reportPeriod}
              disabled={reportExporting !== null}
              onChange={(event) =>
                setReportPeriod(
                  event.target.value === "yearly" ? "yearly" : "monthly",
                )
              }
            >
              <option value="monthly">Monthly report</option>
              <option value="yearly">Yearly report</option>
            </select>
          </label>
          {transactionsLoading || transactionsError ? null : yearly ? (
            <>
              <p className="text-xs text-fv-muted">
                Recorded activity for {yearly.year} · {yearly.count}{" "}
                transactions
              </p>
              {yearly.count > 0 ? (
                <div className="grid grid-cols-2 gap-3">
                  <MiniStat
                    label="Recorded income"
                    value={money(yearly.income)}
                  />
                  <MiniStat
                    label="Recorded expenses"
                    value={money(yearly.expenses)}
                  />
                  <MiniStat
                    label="Net recorded flow"
                    value={money(yearly.net)}
                  />
                </div>
              ) : (
                <p className="text-sm text-fv-muted">
                  No transactions recorded in {yearly.year}.
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-xs text-fv-muted">
                Monthly plan (from your saved financial profile)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <MiniStat
                  label="Current savings"
                  value={money(totals.savings)}
                />
                <MiniStat label="Monthly income" value={money(totals.income)} />
                <MiniStat
                  label="Monthly expenses"
                  value={money(totals.expenses)}
                />
                <MiniStat label="Savings target" value={money(totals.target)} />
                <MiniStat
                  label="Surplus after target"
                  value={money(totals.surplus)}
                />
              </div>
              <p className="text-sm text-fv-muted">
                Surplus after target = total monthly income minus fixed expenses
                minus variable expenses minus savings target. It is not the
                readiness page&apos;s monthly surplus, which is income minus
                planned expenses before the savings target.
              </p>
              <p className="text-xs text-fv-muted">
                Actual: {reportMonthLabel} (from your recorded transactions)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <MiniStat
                  label="Recorded income"
                  value={money(actual.income)}
                />
                <MiniStat
                  label="Recorded expenses"
                  value={money(actual.expenses)}
                />
                <MiniStat label="Net recorded flow" value={money(actual.net)} />
                <MiniStat
                  label="Unpaid bills due by month-end"
                  value={money(committed.total)}
                />
              </div>
              <p className="text-sm text-fv-muted">
                The plan and the actuals are separate figures: the plan is what
                you set out to spend, the actuals are what your recorded
                transactions show
                {actual.count === 0
                  ? `. No transactions recorded in ${reportMonthLabel} yet`
                  : ` across ${actual.count} transaction${actual.count === 1 ? "" : "s"} in ${reportMonthLabel}`}
                . Unpaid bills count as committed spending in forecasts
                {committed.count > 0
                  ? `, including ${committed.count} unpaid bill${committed.count === 1 ? "" : "s"} due by month-end`
                  : ""}
                .
              </p>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportReportCsv}
              disabled={
                reportExporting !== null ||
                transactionsLoading ||
                !!transactionsError
              }
              className="dash-small-button"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={exportReportPdf}
              disabled={
                reportExporting !== null ||
                transactionsLoading ||
                !!transactionsError
              }
              className="dash-small-button"
              title={
                pdfLocked
                  ? "PDF export is a Pro feature — subscribe in Settings → Billing"
                  : undefined
              }
            >
              {reportExporting === "pdf"
                ? "Exporting…"
                : pdfLocked
                  ? "Export PDF · Pro"
                  : "Export PDF"}
            </button>
            <button
              type="button"
              onClick={exportReportXlsx}
              disabled={
                reportExporting !== null ||
                transactionsLoading ||
                !!transactionsError
              }
              className="dash-small-button"
            >
              {reportExporting === "xlsx" ? "Exporting…" : "Export Excel"}
            </button>
          </div>
          {reportExportError && (
            <p role="alert" className="text-sm text-fv-loss">
              {reportExportError}
            </p>
          )}
          {transactionsLoading && (
            <p role="status" className="text-sm text-fv-muted">
              Loading recorded activity…
            </p>
          )}
          {transactionsError && (
            <div role="alert" className="text-sm text-fv-loss">
              <p>{transactionsError}</p>
              <button
                type="button"
                className="dash-small-button mt-2"
                onClick={onRetryTransactions}
              >
                Try again
              </button>
            </div>
          )}
        </div>
      )}
      {kind === "notifications" && notificationsLoading && (
        <p role="status" className="py-8 text-center text-sm text-fv-muted">
          Loading notifications…
        </p>
      )}
      {kind === "notifications" && notificationsError && (
        <div role="alert">
          <p className="text-sm text-fv-loss">{notificationsError}</p>
          <button
            className="dash-small-button mt-4"
            onClick={onRetryNotifications}
          >
            Try again
          </button>
        </div>
      )}
      {kind === "notifications" &&
        (notifications.length > 0 ||
          (!notificationsLoading && !notificationsError)) && (
          <NotificationList
            notifications={notifications}
            weeklySummary={weeklySummary}
            weeklyOn={weeklyOn}
          />
        )}
    </FvDialog>
  );
}

/**
 * In-app reminders only — FinVerse sends no email. Bills appear while
 * unpaid and due soon; price alerts appear while fired (the target was
 * crossed on a market-overview load). Paying a bill removes its
 * notification; an alert clears when the price moves back across its
 * target and the alert re-arms.
 */
function NotificationList({
  notifications,
  weeklySummary = null,
  weeklyOn = false,
}: {
  notifications: DashboardNotification[];
  weeklySummary?: WeeklySummary | null;
  weeklyOn?: boolean;
}) {
  if (!notifications.length) {
    return (
      <div>
        {weeklyOn && weeklySummary && (
          <WeeklySummarySection summary={weeklySummary} />
        )}
        <p className="py-8 text-center text-sm text-fv-muted">
          All caught up. No bills due soon and no price alerts fired. No budget
          warnings.
        </p>
        <p className="text-center text-sm leading-6 text-fv-muted">
          Bills that are overdue or due in the next week appear here, along with
          categories that use at least 90% of this month’s budget and any fired
          watchlist alerts.
        </p>
      </div>
    );
  }
  return (
    <div>
      {weeklyOn && weeklySummary && (
        <WeeklySummarySection summary={weeklySummary} />
      )}
      <ul className="space-y-3">
        {notifications.map((notification) =>
          notification.source === "budget" ? (
            <li
              key={`budget-${notification.category}`}
              className="surface-inset flex items-center gap-3 border px-3 py-2.5"
            >
              <Icon
                name="target"
                className={
                  notification.spent >= notification.limit
                    ? "shrink-0 text-fv-loss"
                    : "shrink-0 text-fv-ink"
                }
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {notification.category} ·{" "}
                  {notification.spent > notification.limit
                    ? "Over budget"
                    : notification.spent === notification.limit
                      ? "Budget used"
                      : "Near budget limit"}
                </p>
                <p className="text-xs text-fv-muted">
                  {money(notification.spent)} of {money(notification.limit)}{" "}
                  used this month
                </p>
              </div>
            </li>
          ) : notification.source === "price-alert" ? (
            <li
              key={`alert-${notification.alertId}`}
              className="surface-inset flex items-center gap-3 border px-3 py-2.5"
            >
              <Icon name="bell" className="size-4 shrink-0 text-fv-ink" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  <Link
                    className="hover:text-fv-ink"
                    href={`/market/stock/${encodeURIComponent(notification.symbol)}`}
                  >
                    {notification.symbol}
                  </Link>
                  {notification.name ? (
                    <span className="font-normal text-fv-muted">
                      {" "}
                      · {notification.name}
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-fv-muted">
                  Price alert: reached{" "}
                  {notification.alertDirection === "above" ? "≥" : "≤"}{" "}
                  {formatPrice(notification.alertPrice, notification.currency)}{" "}
                  · {formatFetchedAt(notification.firedAt)}
                </p>
              </div>
            </li>
          ) : (
            <li
              key={notification.billId}
              className={`surface-inset flex items-center gap-3 border px-3 py-2.5 ${notification.kind === "overdue" ? "border-fv-loss/40" : ""}`}
            >
              <Icon
                name="calendar"
                className={`size-4 shrink-0 ${notification.kind === "overdue" ? "text-fv-loss" : notification.kind === "due-today" ? "text-fv-ink" : "text-fv-muted"}`}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {notification.billName}
                </p>
                <p className="mt-0.5 text-xs text-fv-muted">
                  {notification.kind === "overdue"
                    ? `Overdue by ${-notification.daysUntilDue} day${-notification.daysUntilDue === 1 ? "" : "s"}`
                    : notification.kind === "due-today"
                      ? "Due today"
                      : `Due in ${notification.daysUntilDue} day${notification.daysUntilDue === 1 ? "" : "s"}`}
                  {" · "}
                  {new Date(
                    `${notification.dueDate}T12:00:00`,
                  ).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </p>
              </div>
              <p className="shrink-0 font-mono text-sm">
                {money(notification.amountDue)}
              </p>
            </li>
          ),
        )}
      </ul>
      <p className="mt-4 text-sm leading-6 text-fv-muted">
        Paying a bill removes its notification; a price alert clears when the
        price moves back across its target. FinVerse does not send email
        reminders.
      </p>
    </div>
  );
}

/**
 * Item 13 — the in-app weekly summary: this week's real bills, fired
 * alerts and spending vs the 7 days before, from the same data as the
 * feed. Spending compares the last 7 days (today included) with the
 * 7 days before them.
 */
function WeeklySummarySection({ summary }: { summary: WeeklySummary }) {
  return (
    <div className="surface-inset mb-3 border px-3 py-2.5">
      <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
        This week
      </p>
      <p className="mt-1 text-sm">
        {summary.billsDue.count === 0
          ? "No bills due this week."
          : `${summary.billsDue.count} bill${summary.billsDue.count === 1 ? "" : "s"} due this week · ${money(summary.billsDue.total)}`}
      </p>
      <p className="mt-0.5 text-sm">
        {summary.alertsFired.count === 0
          ? "No price alerts fired this week."
          : `${summary.alertsFired.count} alert${summary.alertsFired.count === 1 ? "" : "s"} fired · ${summary.alertsFired.symbols.join(", ")}`}
      </p>
      <p className="mt-0.5 text-sm">
        Spent {money(summary.spentThisWeek)} in the last 7 days
        {summary.spentLastWeek > 0
          ? ` vs ${money(summary.spentLastWeek)} the 7 days before`
          : " (nothing recorded the 7 days before)"}
        .
      </p>
    </div>
  );
}

/** Shared by the expense-entry confirm dialog, which pre-fills it from an extraction. */
export function TransactionForm({
  initial,
  submitLabel,
  disabled = false,
  onSubmit,
  onClose,
  onSavingChange,
  existingCategories = [],
}: {
  initial?: Transaction;
  submitLabel: string;
  disabled?: boolean;
  onSubmit: (
    transaction: Omit<Transaction, "id">,
    options?: SubmitOptions,
  ) => Promise<SavedRecord>;
  onClose: () => void;
  onSavingChange: (saving: boolean) => void;
  existingCategories?: string[];
}) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  // Phase 1 — the shell-level toast: a saved transaction ends in a
  // toast ("Expense recorded" / "Income recorded") as well as the
  // receipt, so the confirmation survives the dialog closing.
  const { toast } = useToast();
  // Phase 4: submit opens the review step; only Confirm saves. The
  // receipt then shows the saved record's id as the reference.
  const [pending, setPending] = useState<Omit<Transaction, "id"> | null>(null);
  const [receipt, setReceipt] = useState<{
    reference?: string;
    transaction: Omit<Transaction, "id">;
  } | null>(null);
  // B44 — one idempotency key per submit intent: minted when the
  // review step opens, reused if Confirm is clicked twice or retried
  // after a failure, reset once the intent completes or is abandoned.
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
      setReceipt({ reference: savedId(result), transaction: pending });
      setPending(null);
      submitKey.reset();
      toast({
        message: pending.amount >= 0 ? "Income recorded" : "Expense recorded",
      });
    } catch (error) {
      setSaveError(activityError(error));
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  }
  // Type and category are coupled: income can only be "Income", and
  // expenses use the spending categories — income saved as
  // "Food & Dining" used to mislabel every breakdown it fed. If the
  // type changes and the current category no longer fits, it resets
  // to a valid default instead of silently keeping a wrong one.
  const initialType = initial && initial.amount >= 0 ? "income" : "expense";
  const initialCategory = (() => {
    const normalized = initial?.category
      ? normalizeCategory(initial.category)
      : "Others";
    if (initialType === "income")
      return incomeCategories.includes(normalized) ? normalized : "Income";
    return normalized === "Income" ? "Others" : normalized;
  })();
  const [type, setType] = useState<"expense" | "income">(initialType);
  const [category, setCategory] = useState(initialCategory);
  const expenseCategories = [
    ...new Set(
      [
        ...transactionCategories,
        ...existingCategories,
        ...(initialType === "expense" ? [initialCategory] : []),
      ]
        .map(normalizeCategory)
        .filter((label) => !incomeCategories.includes(label)),
    ),
  ];
  const categoriesForType =
    type === "income" ? incomeCategories : expenseCategories;
  function changeType(next: "expense" | "income") {
    setType(next);
    setCategory(next === "income" ? "Income" : "Others");
  }
  const todayKey = todayIst();
  if (receipt) {
    return (
      <ReviewReceipt
        reference={receipt.reference}
        summary={`${receipt.transaction.name} (${money(Math.abs(receipt.transaction.amount))}) saved.`}
        onDone={onClose}
      />
    );
  }
  if (pending) {
    return (
      <ReviewStep
        title="Review this transaction"
        intro="Check every detail before saving. Change anything that is wrong."
        facts={transactionReviewFacts(pending).map((fact) => ({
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
        const amount = Number(form.get("amount"));
        setSaveError("");
        const selectedCategory =
          category || String(form.get("customCategory")).trim();
        // Phase 4: the form only builds the transaction; Confirm on
        // the review step is what saves it. Mint the B44 key now, so
        // the intent already has its one key before Confirm runs.
        submitKey.key();
        setPending({
          name: String(form.get("name")).trim(),
          category: selectedCategory,
          ...(type === "expense" &&
          !transactionCategories.includes(selectedCategory)
            ? { customCategory: true }
            : {}),
          amount: type === "expense" ? -amount : amount,
          date: String(form.get("date")),
        });
      }}
    >
      <label>
        Description
        <input
          className="fv-input"
          name="name"
          required
          maxLength={80}
          pattern=".*\S.*"
          placeholder="e.g. Weekly groceries"
          defaultValue={initial?.name}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label>
          Type
          <select
            className="fv-input"
            name="type"
            value={type}
            onChange={(event) =>
              changeType(event.target.value as "expense" | "income")
            }
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
        </label>
        <label>
          Amount (₹)
          <input
            className="fv-input"
            name="amount"
            type="number"
            required
            min="0.01"
            max="100000000"
            step="0.01"
            placeholder="0.00"
            defaultValue={
              initial ? Math.abs(initial.amount).toFixed(2) : undefined
            }
          />
        </label>
      </div>
      <label>
        {type === "income" ? "Income source" : "Category"}
        <select
          className="fv-input"
          name="category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          {categoriesForType.map((name) => (
            <option key={name}>{name}</option>
          ))}
          {type === "expense" && (
            <option value="">Add a custom category</option>
          )}
        </select>
      </label>
      {type === "expense" && !category && (
        <label>
          Custom category
          <input
            className="fv-input"
            name="customCategory"
            maxLength={40}
            required
            placeholder="e.g. Pets"
          />
        </label>
      )}
      <label>
        Date
        <input
          className="fv-input"
          name="date"
          type="date"
          required
          min="1900-01-01"
          max={todayKey}
          defaultValue={initial?.date ?? todayKey}
        />
      </label>
      <p className="text-sm text-fv-muted">
        Saved to your account and included in your reports. Dates can&apos;t be
        in the future.
      </p>
      {saveError && (
        <p role="alert" className="text-sm text-fv-loss">
          {saveError}
        </p>
      )}
      <button
        className="fv-on-volt inline-flex h-11 items-center justify-center rounded-full bg-fv-volt px-5 text-sm font-bold"
        disabled={saving || disabled}
      >
        {saving ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}

function TransactionTable({
  transactions,
  query,
  onQuery,
  onEdit,
  onRemove,
}: {
  transactions: Transaction[];
  query: string;
  onQuery: (query: string) => void;
  onEdit: (transaction: Transaction) => void;
  onRemove: (transaction: Transaction) => void;
}) {
  const [kind, setKind] = useState("all");
  const [category, setCategory] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const categories = [
    ...new Set(transactions.map((item) => normalizeCategory(item.category))),
  ].sort((first, second) => first.localeCompare(second));
  const filtered = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter(
      (item) =>
        (kind === "all" ||
          (kind === "income" ? item.amount > 0 : item.amount < 0)) &&
        (!category || normalizeCategory(item.category) === category) &&
        (!monthFilter || item.date.startsWith(`${monthFilter}-`)),
    )
    .filter((item) =>
      `${item.name} ${item.category} ${item.date}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    );
  const [exporting, setExporting] = useState<"pdf" | "xlsx" | null>(null);
  const [exportError, setExportError] = useState("");
  function exportCsv() {
    download(
      new Blob([transactionsToCsv(filtered)], {
        type: "text/csv;charset=utf-8",
      }),
      `finverse-transactions-${todayIst()}.csv`,
    );
  }
  async function exportPdf() {
    if (exporting) return;
    setExporting("pdf");
    setExportError("");
    try {
      const bytes = await transactionsToPdf(filtered);
      download(
        new Blob([bytes as BlobPart], { type: "application/pdf" }),
        `finverse-transactions-${todayIst()}.pdf`,
      );
    } catch {
      setExportError("The PDF export failed. Please try again.");
    } finally {
      setExporting(null);
    }
  }
  async function exportXlsx() {
    if (exporting) return;
    setExporting("xlsx");
    setExportError("");
    try {
      const bytes = await transactionsToXlsx(filtered);
      download(
        new Blob([bytes as BlobPart], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `finverse-transactions-${todayIst()}.xlsx`,
      );
    } catch {
      setExportError("The Excel export failed. Please try again.");
    } finally {
      setExporting(null);
    }
  }
  return (
    <div>
      <label className="block text-sm text-fv-muted">
        Search transactions
        <input
          className="fv-input mt-2 w-full"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Name, category, or date"
        />
      </label>
      <div className="fv-form mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label>
          Type
          <select
            className="fv-input"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="all">All transactions</option>
            <option value="income">Income history</option>
            <option value="expense">Expense history</option>
          </select>
        </label>
        <label>
          Category or source
          <select
            className="fv-input"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          Month
          <input
            className="fv-input"
            type="month"
            value={monthFilter}
            onChange={(event) => setMonthFilter(event.target.value)}
          />
        </label>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-xs text-fv-muted">
          {filtered.length} transaction{filtered.length === 1 ? "" : "s"}
          {query ? " matching your search" : ""}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="dash-small-button gap-1.5"
            onClick={exportCsv}
            disabled={!filtered.length}
            title="Download the listed transactions as a CSV file"
          >
            <Icon name="download" className="size-3" />
            Export CSV
          </button>
          <button
            type="button"
            className="dash-small-button gap-1.5"
            onClick={exportPdf}
            disabled={!filtered.length || exporting !== null}
            title="Download the listed transactions as a PDF statement"
          >
            <Icon name="download" className="size-3" />
            {exporting === "pdf" ? "Exporting…" : "Export PDF"}
          </button>
          <button
            type="button"
            className="dash-small-button gap-1.5"
            onClick={exportXlsx}
            disabled={!filtered.length || exporting !== null}
            title="Download the listed transactions as an Excel workbook"
          >
            <Icon name="download" className="size-3" />
            {exporting === "xlsx" ? "Exporting…" : "Export Excel"}
          </button>
        </div>
      </div>
      {exportError && (
        <p role="alert" className="mt-3 text-sm text-fv-loss">
          {exportError}
        </p>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">All recorded transactions</caption>
          <thead className="text-xs text-fv-muted uppercase">
            <tr>
              <th className="pb-3 font-normal">Transaction</th>
              <th className="pb-3 text-right font-normal">Amount</th>
              <th className="pb-3 text-right font-normal">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr key={item.id} className="border-t border-fv-hairline">
                <td className="py-3">
                  {item.name}
                  <span className="mt-1 block text-xs text-fv-muted">
                    {item.category} · {item.date}
                  </span>
                </td>
                <td
                  className={`py-3 text-right font-mono ${item.amount > 0 ? "text-fv-ink" : "text-fv-ink"}`}
                >
                  {item.amount > 0 ? "+" : ""}
                  {money(item.amount)}
                </td>
                <td className="py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    className="dash-icon-button !size-7 !min-w-7 !border-transparent !bg-none !shadow-none"
                    aria-label={`Edit ${item.name}`}
                    title={`Edit ${item.name}`}
                    onClick={() => onEdit(item)}
                  >
                    <Icon name="edit" className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    className="dash-icon-button !size-7 !min-w-7 !border-transparent !bg-none !shadow-none hover:!text-fv-loss"
                    aria-label={`Remove ${item.name}`}
                    title={`Remove ${item.name}`}
                    onClick={() => onRemove(item)}
                  >
                    <Icon name="trash" className="size-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && (
          <p className="py-8 text-center text-sm text-fv-muted">
            {transactions.length
              ? "No transactions match your search."
              : "No transactions entered yet."}
          </p>
        )}
      </div>
    </div>
  );
}
