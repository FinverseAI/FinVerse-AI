"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { AuthUser } from "../../auth/types";
import type { ProfileResponse } from "../../lib/profile";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import {
  normalizeCategory,
  transactionCategories,
  type Transaction,
} from "../(module-one)/dashboard/data";
import { Money } from "../../lib/money";
import { useToast } from "../../lib/toast";
import {
  ActivityEmpty,
  ActivityError,
} from "../(module-one)/dashboard/recent-transactions";
import {
  ActivityApiError,
  activityError,
  activityRequest,
  useActivity,
} from "../(module-one)/dashboard/use-activity";
import { shiftMonth } from "../(module-one)/dashboard/spending-data";
import AppShell from "../(module-one)/dashboard/app-shell";
import SpendingAnalysis from "../(module-one)/dashboard/spending-analysis";
import TransactionDrawer from "./transaction-drawer";
import { ImportCsvDialog } from "./import-csv-dialog";
import { RecurringDialog } from "./recurring-dialog";
import { FvSegmented, MonthPills } from "../../components/fv-money";
import { mintIdempotencyKey } from "../../lib/idempotency.ts";
import { transactionsToCsv } from "../../lib/export-csv";
import {
  loadLocalRules,
  matchRule,
  newRuleId,
  ruleToOffer,
  saveLocalRules,
  type CategoryRule,
} from "../../lib/category-rules";

const PAGE_SIZE = 50;

/**
 * Transactions page (items 84–85): filters, full-text search, bulk
 * actions, month in the URL, and a detail drawer (split, edit,
 * duplicate, delete with confirm). The dashboard keeps only the
 * recent-5 list. Deletes confirm with a 5-second Undo toast (lib/toast).
 */
export default function TransactionsView({
  user,
  initialTheme = "light",
  initialMonth,
}: {
  user?: AuthUser;
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
  initialMonth: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast, toastUndo } = useToast();
  const activity = useActivity<Transaction>("/api/transactions", [
    "transactions",
    "dashboard",
    "readiness",
  ]);
  const [month, setMonth] = useState(initialMonth);
  const [kind, setKind] = useState<"all" | "income" | "expense" | "invested">(
    "all",
  );
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCategory, setBulkCategory] = useState("Food & Dining");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [bulkConfirmDelete, setBulkConfirmDelete] = useState(false);
  const [drawerTx, setDrawerTx] = useState<Transaction | null>(null);
  const [dialog, setDialog] = useState<"import" | "recurring" | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [rules] = useState<CategoryRule[]>(() =>
    typeof localStorage === "undefined" ? [] : loadLocalRules(),
  );

  /**
   * Week 9: learn from a correction. Saving a new category offers to
   * make it a rule for that merchant, so the next transaction from it
   * is categorised the same way. One tap; nothing is created silently.
   */
  function offerRuleAfterCorrection(
    merchantName: string,
    before: string,
    after: string,
  ) {
    const offer = ruleToOffer(loadLocalRules(), merchantName, before, after);
    if (!offer) return;
    toast({
      message: `Category changed. Always categorise “${offer.merchant}” as ${offer.category}?`,
      undoLabel: "Make it a rule",
      durationMs: 12000,
      onUndo: () => {
        void saveLearnedRule(offer.merchant, offer.category);
      },
    });
  }

  async function saveLearnedRule(merchant: string, ruleCategory: string) {
    const existing = loadLocalRules();
    try {
      const created = await activityRequest<CategoryRule>(
        "/api/transactions/rules",
        {
          method: "POST",
          body: JSON.stringify({ merchant, category: ruleCategory }),
        },
      );
      saveLocalRules([...existing, created]);
      toast({
        message: `Rule saved: “${merchant}” is now always ${ruleCategory}.`,
      });
    } catch (caught: unknown) {
      if (caught instanceof ActivityApiError && caught.status === 409) {
        toast({ message: "A rule for this merchant already exists." });
        return;
      }
      // Offline or the read-only guest demo: keep it on this device,
      // as the drawer's own rule button does.
      saveLocalRules([
        ...existing,
        {
          id: newRuleId(),
          merchant,
          category: ruleCategory,
          createdAt: new Date().toISOString(),
        },
      ]);
      toast({
        message: `Rule saved on this device: “${merchant}” is now always ${ruleCategory}.`,
      });
    }
  }

  function changeMonth(next: string) {
    setMonth(next);
    setVisibleCount(PAGE_SIZE);
    router.replace(`${pathname}?month=${encodeURIComponent(next)}`);
  }

  const monthLabel = new Date(`${month}-01T12:00:00`).toLocaleDateString(
    "en-IN",
    { month: "long", year: "numeric" },
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return activity.items
      .filter((item) => {
        if (!item.date.startsWith(`${month}-`)) return false;
        if (
          kind === "income"
            ? item.amount <= 0
            : kind === "expense"
              ? item.amount >= 0
              : kind === "invested"
                ? normalizeCategory(item.category) !== "Investments"
                : false
        )
          return false;
        if (category !== "All" && normalizeCategory(item.category) !== category)
          return false;
        if (
          needle &&
          !`${item.name} ${item.category}`.toLowerCase().includes(needle)
        )
          return false;
        const abs = Math.abs(item.amount);
        if (minAmount !== "" && abs < Number(minAmount)) return false;
        if (maxAmount !== "" && abs > Number(maxAmount)) return false;
        if (fromDate && item.date < fromDate) return false;
        if (toDate && item.date > toDate) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    activity.items,
    month,
    kind,
    query,
    category,
    minAmount,
    maxAmount,
    fromDate,
    toDate,
  ]);

  const visible = filtered.slice(0, visibleCount);
  const selected = filtered.filter((item) => selectedIds.has(item.id));
  const allVisibleSelected =
    visible.length > 0 && visible.every((item) => selectedIds.has(item.id));

  function toggleSelect(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) {
        for (const item of visible) next.delete(item.id);
      } else {
        for (const item of visible) next.add(item.id);
      }
      return next;
    });
  }

  async function bulkCategorise() {
    if (!selected.length || bulkBusy) return;
    setBulkBusy(true);
    setBulkError("");
    try {
      for (const item of selected) {
        await activity.update(item.id, {
          name: item.name,
          category: bulkCategory,
          amount: item.amount,
          date: item.date,
        });
      }
      setSelectedIds(new Set());
    } catch (caught: unknown) {
      setBulkError(activityError(caught));
    } finally {
      setBulkBusy(false);
    }
  }

  async function bulkDelete() {
    if (!selected.length || bulkBusy) return;
    const removed = [...selected];
    setBulkBusy(true);
    setBulkError("");
    try {
      for (const item of removed) await activity.remove(item.id);
      setSelectedIds(new Set());
      setBulkConfirmDelete(false);
      // B44 — one key per restored record, minted NOW (at delete
      // time) and closed over, so a double-tap on Undo re-sends the
      // same keys instead of minting fresh ones per restore run.
      const restoreKeys = removed.map(() => mintIdempotencyKey());
      const restore = async () => {
        for (let i = 0; i < removed.length; i++) {
          const item = removed[i]!;
          await activity.add(
            {
              name: item.name,
              category: item.category,
              amount: item.amount,
              date: item.date,
            },
            { idempotencyKey: restoreKeys[i] },
          );
        }
      };
      toastUndo(
        `Deleted ${removed.length} transaction${removed.length === 1 ? "" : "s"}.`,
        () => {
          void restore().catch((caught: unknown) => {
            setBulkError(activityError(caught));
          });
        },
      );
    } catch (caught: unknown) {
      setBulkError(activityError(caught));
    } finally {
      setBulkBusy(false);
    }
  }

  const categories = ["All", ...transactionCategories];
  // Month pill row: the months that actually have transactions,
  // newest first (the universal period control, plan §5).
  const pillMonths = useMemo(() => {
    const keys = [
      ...new Set(activity.items.map((item) => item.date.slice(0, 7))),
    ].sort((a, b) => b.localeCompare(a));
    if (!keys.includes(month)) keys.unshift(month);
    return keys.slice(0, 12).map((key) => ({
      key,
      name: new Date(`${key}-01T12:00:00`).toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
      }),
    }));
  }, [activity.items, month]);

  // Monthly summary for the CSV filename and the print view (2 Dec
  // 2026): totals from the VISIBLE month — the filtered list, so the
  // export and the printout always match what the table shows.
  const summary = useMemo(() => {
    const income = filtered
      .filter((item) => item.amount > 0)
      .reduce((sum, item) => sum + item.amount, 0);
    const expense = filtered
      .filter((item) => item.amount < 0)
      .reduce((sum, item) => sum + Math.abs(item.amount), 0);
    const byCategory = new Map<string, number>();
    // Spending categories only: income is already totalled above, and
    // mixing it in would list "Income" as a top spending category.
    for (const item of filtered) {
      if (item.amount >= 0) continue;
      const categoryName = normalizeCategory(item.category);
      byCategory.set(
        categoryName,
        (byCategory.get(categoryName) ?? 0) + Math.abs(item.amount),
      );
    }
    return {
      count: filtered.length,
      income,
      expense,
      net: income - expense,
      categories: [...byCategory.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [filtered]);

  const downloadCsv = () => {
    const blob = new Blob([transactionsToCsv(filtered)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `finverse-transactions-${month}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      title="Transactions"
      subtitle={`Every transaction in ${monthLabel} — filter, search, or open one for the full detail.`}
      action={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadCsv}
            disabled={filtered.length === 0}
            className="inline-flex h-9 items-center rounded-full border border-fv-hairline px-3 text-sm font-semibold text-on-canvas disabled:opacity-40"
          >
            Download CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={filtered.length === 0}
            className="inline-flex h-9 items-center rounded-full border border-fv-hairline px-3 text-sm font-semibold text-on-canvas disabled:opacity-40"
          >
            Print summary
          </button>
          <Link
            className="fv-on-volt inline-flex h-9 items-center rounded-full bg-fv-volt px-3 text-sm font-bold"
            href="/dashboard?dialog=transaction"
          >
            Add transaction
          </Link>
          <button
            type="button"
            onClick={() => setDialog("import")}
            className="inline-flex h-9 items-center rounded-full border border-fv-hairline px-3 text-sm font-semibold text-on-canvas"
          >
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => setDialog("recurring")}
            className="inline-flex h-9 items-center rounded-full border border-fv-hairline px-3 text-sm font-semibold text-on-canvas"
          >
            Recurring
          </button>
          <Link
            className="inline-flex h-9 items-center rounded-full border border-fv-hairline px-3 text-sm font-semibold text-on-canvas"
            href="/transactions/rules"
          >
            Categorisation rules
          </Link>
        </div>
      }
    >
      {/* Print-only monthly summary (2 Dec 2026) — hidden on screen,
          the print stylesheet shows only this when the user prints. */}
      <div className="print-summary" aria-hidden="true">
        <h2>FinVerse — {monthLabel} summary</h2>
        <p>
          {summary.count} transaction
          {summary.count === 1 ? "" : "s"} · Income ₹{summary.income.toFixed(2)}{" "}
          · Expense ₹{summary.expense.toFixed(2)} · Net ₹
          {summary.net.toFixed(2)}
        </p>
        <table>
          <thead>
            <tr>
              <th>Category</th>
              <th>Total (₹)</th>
            </tr>
          </thead>
          <tbody>
            {summary.categories.map(([categoryName, total]) => (
              <tr key={categoryName}>
                <td>{categoryName}</td>
                <td>{total.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Top spending:{" "}
          {summary.categories
            .slice(0, 3)
            .map(([categoryName]) => categoryName)
            .join(", ") || "—"}
        </p>
      </div>
      {/* Editorial bands (2 Dec 2026): §01 filters is the first band
          (cream) — the filter card flattens onto it, the band is the
          surface now. */}
      <div className="fv-band fv-band--cream">
        <div
          id="transactions-filters"
          data-fv-card="Transaction filters"
          className="space-y-4 text-fv-ink"
          aria-label="Transaction filters"
        >
          <div className="flex flex-wrap items-center gap-3">
            <MonthPills
              months={pillMonths}
              month={month}
              onMonth={changeMonth}
              currentMonth={initialMonth}
            />
            <FvSegmented
              ariaLabel="Transaction type"
              value={kind}
              onChange={setKind}
              options={[
                { value: "all", label: "All" },
                { value: "income", label: "Income" },
                { value: "expense", label: "Expense" },
                { value: "invested", label: "Invested" },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="dash-icon-button !size-8 !min-w-8"
                aria-label="Previous month"
                onClick={() => changeMonth(shiftMonth(month, -1))}
              >
                ←
              </button>
              <label className="text-sm text-fv-muted">
                Month
                <input
                  type="month"
                  value={month}
                  onChange={(event) => {
                    if (/^\d{4}-\d{2}$/.test(event.target.value))
                      changeMonth(event.target.value);
                  }}
                  className="fv-input ml-2 py-2"
                />
              </label>
              <button
                type="button"
                className="dash-icon-button !size-8 !min-w-8"
                aria-label="Next month"
                onClick={() => changeMonth(shiftMonth(month, 1))}
              >
                →
              </button>
            </div>
            <label className="min-w-48 flex-1">
              <span className="sr-only">Search transactions</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by merchant or category…"
                className="fv-input w-full"
                aria-label="Search transactions"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm text-fv-muted">
              Category
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="fv-input mt-1 block"
                aria-label="Filter by category"
              >
                {categories.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm text-fv-muted">
              Min amount (₹)
              <input
                type="number"
                min={0}
                value={minAmount}
                onChange={(event) => setMinAmount(event.target.value)}
                className="fv-input mt-1 block w-28"
                aria-label="Minimum amount"
              />
            </label>
            <label className="text-sm text-fv-muted">
              Max amount (₹)
              <input
                type="number"
                min={0}
                value={maxAmount}
                onChange={(event) => setMaxAmount(event.target.value)}
                className="fv-input mt-1 block w-28"
                aria-label="Maximum amount"
              />
            </label>
            <label className="text-sm text-fv-muted">
              From
              <input
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
                className="fv-input mt-1 block"
                aria-label="From date"
              />
            </label>
            <label className="text-sm text-fv-muted">
              To
              <input
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
                className="fv-input mt-1 block"
                aria-label="To date"
              />
            </label>
            {(query ||
              category !== "All" ||
              minAmount ||
              maxAmount ||
              fromDate ||
              toDate) && (
              <button
                type="button"
                className="dash-small-button"
                onClick={() => {
                  setQuery("");
                  setCategory("All");
                  setMinAmount("");
                  setMaxAmount("");
                  setFromDate("");
                  setToDate("");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
          <p className="text-sm text-fv-muted" aria-live="polite">
            {activity.loading
              ? "Loading transactions…"
              : `${filtered.length} transaction${filtered.length === 1 ? "" : "s"} in ${monthLabel}${query || category !== "All" ? " matching the filters" : ""}.`}
          </p>
        </div>
      </div>

      {/* Editorial bands (2 Dec 2026): §02 list is the sage band —
          bulk bar, loading / error / empty states and the table all
          flatten onto it; the table rows keep a subtle ink hover (the
          old paper hover vanishes on sage). */}
      <div className="fv-band fv-band--sage">
        {bulkError && (
          <p role="alert" className="text-sm text-fv-loss">
            {bulkError}
          </p>
        )}

        {selected.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-3 px-3 py-2"
            aria-label="Bulk actions"
          >
            <p className="text-sm font-medium">{selected.length} selected</p>
            <label className="flex items-center gap-2 text-sm text-fv-muted">
              Categorise as
              <select
                value={bulkCategory}
                onChange={(event) => setBulkCategory(event.target.value)}
                className="fv-input"
                aria-label="Bulk category"
              >
                {transactionCategories.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="dash-small-button"
              onClick={bulkCategorise}
              disabled={bulkBusy}
            >
              {bulkBusy ? "Applying…" : "Apply category"}
            </button>
            {bulkConfirmDelete ? (
              <>
                <span className="text-sm text-fv-muted">
                  Delete {selected.length} transaction
                  {selected.length === 1 ? "" : "s"}?
                </span>
                <button
                  type="button"
                  className="dash-small-button"
                  onClick={bulkDelete}
                  disabled={bulkBusy}
                >
                  Yes, delete
                </button>
                <button
                  type="button"
                  className="dash-small-button"
                  onClick={() => setBulkConfirmDelete(false)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className="dash-small-button"
                onClick={() => setBulkConfirmDelete(true)}
              >
                Delete
              </button>
            )}
            <button
              type="button"
              className="dash-small-button"
              onClick={() => setSelectedIds(new Set())}
            >
              Clear selection
            </button>
          </div>
        )}

        {activity.loading ? (
          <div
            className="space-y-2"
            role="status"
            aria-label="Loading transactions"
          >
            {[0, 1, 2, 3, 4].map((index) => (
              <div
                key={index}
                className="fv-skeleton h-12 w-full"
                aria-hidden="true"
              />
            ))}
            <span className="sr-only">Loading transactions…</span>
          </div>
        ) : activity.error ? (
          <div>
            <ActivityError error={activity.error} onRetry={activity.retry} />
          </div>
        ) : filtered.length === 0 ? (
          <div>
            <ActivityEmpty
              title="No transactions match"
              description={
                query || category !== "All"
                  ? "Try a different search or category — or pick another month."
                  : `No transactions recorded in ${monthLabel} yet. Add your first one and it shows up here.`
              }
              onAdd={() => router.push("/dashboard?dialog=transaction")}
              action="Go to the dashboard to add one"
            />
          </div>
        ) : (
          <div
            id="transactions-list"
            data-fv-card="Transaction list"
            className="overflow-hidden"
            aria-label="Transaction list"
          >
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Transactions in {monthLabel}
              </caption>
              <thead className="text-xs text-fv-muted uppercase">
                <tr className="border-b border-fv-hairline">
                  <th scope="col" className="w-10 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Select all visible transactions"
                    />
                  </th>
                  <th scope="col" className="px-3 py-2 font-normal">
                    Merchant
                  </th>
                  <th scope="col" className="px-3 py-2 font-normal">
                    Category
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-normal">
                    Amount
                  </th>
                  <th scope="col" className="px-3 py-2 font-normal">
                    Date
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => {
                  const rule = matchRule(rules, item.name);
                  const ruleApplied =
                    rule !== null &&
                    normalizeCategory(item.category) === rule.category;
                  return (
                    <tr
                      key={item.id}
                      className="cursor-pointer border-b border-fv-hairline/50 hover:bg-fv-ink/[0.04]"
                      onClick={() => setDrawerTx(item)}
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") setDrawerTx(item);
                      }}
                    >
                      <td
                        className="px-3 py-2"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={selectedIds.has(item.id)}
                          onChange={() => toggleSelect(item.id)}
                          aria-label={`Select ${item.name}`}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-semibold text-fv-ink">
                          {item.name}
                        </span>
                        {ruleApplied && (
                          <span className="ml-2 rounded-full border border-fv-hairline px-2 py-0.5 text-[11px] text-fv-muted">
                            Rule applied
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-block rounded-full border border-fv-hairline bg-fv-sage/30 px-2.5 py-0.5 text-[11px] font-medium text-fv-ink">
                          {normalizeCategory(item.category)}
                        </span>
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono tabular-nums ${item.amount < 0 ? "text-fv-ink" : "font-semibold text-fv-gain"}`}
                      >
                        {item.amount < 0 ? "−" : "+"}
                        {<Money value={Math.abs(item.amount)} />}
                      </td>
                      <td className="px-3 py-3 text-right text-fv-muted">
                        {new Date(`${item.date}T12:00:00`).toLocaleDateString(
                          "en-IN",
                          { day: "numeric", month: "short", year: "numeric" },
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-2 p-3">
              <p className="text-xs text-fv-muted">
                Showing {visible.length} of {filtered.length}
                {filtered.length > PAGE_SIZE
                  ? " — the list renders 50 at a time"
                  : ""}
              </p>
              {visible.length < filtered.length && (
                <button
                  type="button"
                  className="dash-small-button"
                  onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                >
                  Show 50 more
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Spending analysis (P0 audit, 14 Dec 2026): built for the
          dashboard but never mounted. It lives here, next to the
          transactions it analyses, scoped to the month in view. */}
      <div className="fv-band fv-band--paper">
        <SpendingAnalysis
          transactions={activity.items}
          loading={activity.loading}
          error={activity.error}
          onRetry={activity.retry}
          month={month}
        />
      </div>

      {drawerTx && (
        <TransactionDrawer
          transaction={drawerTx}
          rules={rules}
          onClose={() => setDrawerTx(null)}
          onUpdate={async (id, input) => {
            const before = drawerTx;
            await activity.update(id, input);
            setDrawerTx(null);
            if (before) {
              offerRuleAfterCorrection(
                input.name,
                before.category,
                input.category,
              );
            }
          }}
          onDuplicate={async (input, options) => {
            await activity.add(input, options);
            setDrawerTx(null);
          }}
          onDelete={async (id, input) => {
            await activity.remove(id);
            setDrawerTx(null);
            // B44 — the Undo restore re-creates the deleted record; mint
            // its key now so a double-tap on Undo still sends one key.
            const restoreKey = mintIdempotencyKey();
            const restore = async () => {
              await activity.add(input, { idempotencyKey: restoreKey });
            };
            toastUndo("Transaction deleted.", () => {
              void restore().catch((caught: unknown) => {
                setBulkError(activityError(caught));
              });
            });
          }}
          onSplit={async (id, first, second, options) => {
            await activity.update(id, first);
            await activity.add(second, options);
            setDrawerTx(null);
          }}
        />
      )}
      {dialog === "import" && (
        <ImportCsvDialog
          onClose={() => setDialog(null)}
          onImported={() => activity.refresh()}
        />
      )}
      {dialog === "recurring" && (
        <RecurringDialog
          onClose={() => setDialog(null)}
          onChanged={() => activity.refresh()}
        />
      )}
    </AppShell>
  );
}
