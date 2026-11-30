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
  activityError,
  useActivity,
} from "../(module-one)/dashboard/use-activity";
import { shiftMonth } from "../(module-one)/dashboard/spending-data";
import AppShell from "../(module-one)/dashboard/app-shell";
import TransactionDrawer from "./transaction-drawer";
import {
  loadLocalRules,
  matchRule,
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
  initialTheme = "dark",
  initialMonth,
}: {
  user?: AuthUser;
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
  initialMonth: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { toastUndo } = useToast();
  const activity = useActivity<Transaction>("/api/transactions", [
    "transactions",
    "dashboard",
    "readiness",
  ]);
  const [month, setMonth] = useState(initialMonth);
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
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [rules] = useState<CategoryRule[]>(() =>
    typeof localStorage === "undefined" ? [] : loadLocalRules(),
  );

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
      const restore = async () => {
        for (const item of removed) {
          await activity.add({
            name: item.name,
            category: item.category,
            amount: item.amount,
            date: item.date,
          });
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

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      active="transactions"
      title="Transactions"
      subtitle={`Every transaction in ${monthLabel} — filter, search, or open one for the full detail.`}
      action={
        <Link className="dash-primary h-9 px-3" href="/transactions/rules">
          Categorisation rules
        </Link>
      }
    >
      <div
        className="dash-panel space-y-4 p-5"
        aria-label="Transaction filters"
      >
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
            <label className="text-xs text-dash-muted">
              Month
              <input
                type="month"
                value={month}
                onChange={(event) => {
                  if (/^\d{4}-\d{2}$/.test(event.target.value))
                    changeMonth(event.target.value);
                }}
                className="dash-input ml-2 py-2 text-xs"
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
              className="dash-input w-full"
              aria-label="Search transactions"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-dash-muted">
            Category
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="dash-input mt-1 block"
              aria-label="Filter by category"
            >
              {categories.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-dash-muted">
            Min amount (₹)
            <input
              type="number"
              min={0}
              value={minAmount}
              onChange={(event) => setMinAmount(event.target.value)}
              className="dash-input mt-1 block w-28"
              aria-label="Minimum amount"
            />
          </label>
          <label className="text-xs text-dash-muted">
            Max amount (₹)
            <input
              type="number"
              min={0}
              value={maxAmount}
              onChange={(event) => setMaxAmount(event.target.value)}
              className="dash-input mt-1 block w-28"
              aria-label="Maximum amount"
            />
          </label>
          <label className="text-xs text-dash-muted">
            From
            <input
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
              className="dash-input mt-1 block"
              aria-label="From date"
            />
          </label>
          <label className="text-xs text-dash-muted">
            To
            <input
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
              className="dash-input mt-1 block"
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
        <p className="text-xs text-dash-muted" aria-live="polite">
          {activity.loading
            ? "Loading transactions…"
            : `${filtered.length} transaction${filtered.length === 1 ? "" : "s"} in ${monthLabel}${query || category !== "All" ? " matching the filters" : ""}.`}
        </p>
      </div>

      {bulkError && (
        <p role="alert" className="text-sm text-dash-red">
          {bulkError}
        </p>
      )}

      {selected.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-3 rounded-lg border border-dash-border bg-dash-surface px-3 py-2"
          aria-label="Bulk actions"
        >
          <p className="text-sm font-medium">{selected.length} selected</p>
          <label className="flex items-center gap-2 text-xs text-dash-muted">
            Categorise as
            <select
              value={bulkCategory}
              onChange={(event) => setBulkCategory(event.target.value)}
              className="dash-input"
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
              <span className="text-xs text-dash-muted">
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
        <div className="dash-panel space-y-2 p-5" role="status">
          {[0, 1, 2, 3, 4].map((index) => (
            <div
              key={index}
              className="h-12 animate-pulse rounded bg-dash-surface"
            />
          ))}
          <p className="text-sm text-dash-muted">Loading transactions…</p>
        </div>
      ) : activity.error ? (
        <div className="dash-panel p-5">
          <ActivityError error={activity.error} onRetry={activity.retry} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="dash-panel p-5">
          <ActivityEmpty
            title="No transactions match"
            description={
              query || category !== "All"
                ? "Try a different search or category — or pick another month."
                : `No transactions recorded in ${monthLabel} yet. Add your first one and it shows up here.`
            }
            onAdd={() => router.push("/dashboard")}
            action="Go to the dashboard to add one"
          />
        </div>
      ) : (
        <div
          className="dash-panel overflow-hidden"
          aria-label="Transaction list"
        >
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Transactions in {monthLabel}</caption>
            <thead className="text-xs text-dash-muted">
              <tr className="border-b border-dash-border">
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
                    className="cursor-pointer border-b border-dash-border/50 hover:bg-dash-surface"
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
                    <td className="px-3 py-2">
                      <span className="font-medium">{item.name}</span>
                      {ruleApplied && (
                        <span className="ml-2 rounded-full border border-dash-border px-2 py-0.5 text-xs text-dash-muted">
                          Rule applied
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-dash-muted">
                      {normalizeCategory(item.category)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono ${item.amount < 0 ? "" : "text-dash-green"}`}
                    >
                      {item.amount < 0 ? "−" : "+"}
                      {<Money value={Math.abs(item.amount)} />}
                    </td>
                    <td className="px-3 py-2 text-dash-muted">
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
            <p className="text-xs text-dash-muted">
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

      {drawerTx && (
        <TransactionDrawer
          transaction={drawerTx}
          rules={rules}
          onClose={() => setDrawerTx(null)}
          onUpdate={async (id, input) => {
            await activity.update(id, input);
            setDrawerTx(null);
          }}
          onDuplicate={async (input) => {
            await activity.add(input);
            setDrawerTx(null);
          }}
          onDelete={async (id, input) => {
            await activity.remove(id);
            setDrawerTx(null);
            const restore = async () => {
              await activity.add(input);
            };
            toastUndo("Transaction deleted.", () => {
              void restore().catch((caught: unknown) => {
                setBulkError(activityError(caught));
              });
            });
          }}
          onSplit={async (id, first, second) => {
            await activity.update(id, first);
            await activity.add(second);
            setDrawerTx(null);
          }}
        />
      )}
    </AppShell>
  );
}
