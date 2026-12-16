"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { AuthUser } from "../../auth/types";
import { cents, profileTotals, type ProfileResponse } from "../../lib/profile";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import { todayIst } from "../../lib/market";
import { Money, formatINR } from "../../lib/money";
import {
  ActivityEmpty,
  ActivityError,
} from "../(module-one)/dashboard/recent-transactions";
import {
  activityError,
  activityRequest,
  useActivity,
} from "../(module-one)/dashboard/use-activity";
import { dateKey, shiftMonth } from "../(module-one)/dashboard/spending-data";
import { cashCover30 } from "../../lib/planning";
import {
  billCategoryLabel,
  groupBillsByCategory,
} from "../../lib/bill-categories";
import { notifyChanged } from "../../lib/activity-sync";
import { idempotencyHeaders, useSubmitKey } from "../../lib/idempotency.ts";
import AppShell from "../(module-one)/dashboard/app-shell";
import { TableSkeleton } from "../../components/states";
import UpcomingBills, {
  BillForm,
  type Bill,
} from "../(module-one)/dashboard/upcoming-bills";
import { FvDialog } from "../../components/fv-dialog";
import { FvSegmented, ProofStrip } from "../../components/fv-money";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function calendarDays(month: string): (string | null)[] {
  const [year, monthIndex] = month.split("-").map(Number);
  const daysInMonth = new Date(year!, monthIndex!, 0).getDate();
  const firstWeekday = (new Date(year!, monthIndex! - 1, 1).getDay() + 6) % 7;
  const cells: (string | null)[] = Array.from(
    { length: firstWeekday },
    () => null,
  );
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(
      `${year}-${String(monthIndex).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    );
  }
  return cells;
}

/**
 * Bills page (items 86–87): a month calendar with amounts on their
 * due dates (overdue in red with the word "Overdue"), a list toggle
 * that reuses the existing bills panel, a 30-day cash-cover forecast,
 * and record-payment with a confirmation screen. Recording a payment
 * never moves real money — the copy says so.
 */
export default function BillsView({
  user,
  profileData,
  initialTheme = "light",
  initialMonth,
  initialAdd = false,
  mockPaymentsEnabled = false,
}: {
  user?: AuthUser;
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
  initialMonth: string;
  /** Phase 3 deep-link (?add=bill): open the Add-bill form on load. */
  initialAdd?: boolean;
  mockPaymentsEnabled?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const today = todayIst();
  const activity = useActivity<Bill>("/api/bills", [
    "bills",
    "dashboard",
    "readiness",
  ]);
  const [month, setMonth] = useState(initialMonth);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [filter, setFilter] = useState<"all" | "overdue" | "due-soon" | "paid">(
    "all",
  );
  // Bill category filter (missing-functionality audit, 4 Dec 2026):
  // "all" or one category label — "Uncategorised" matches bills with
  // no category stored.
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sort, setSort] = useState<"due-date" | "amount" | "name">("due-date");
  const [addOpen, setAddOpen] = useState(initialAdd);
  const [addSaving, setAddSaving] = useState(false);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payDate, setPayDate] = useState(today);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  // B44 — one idempotency key per payment intent. The dialog opens a
  // new intent (see openBill), the key is minted on first use inside
  // recordPayment and reset when the payment lands or the dialog
  // closes, so a double-click or a retry sends the same key.
  const paymentKey = useSubmitKey();

  /** Cashfree Phase D "bill fund" return: after a checkout, poll
   * the order until it settles, then refresh the bills so the
   * funded bill shows its FUNDED state. The amount is collected,
   * not paid to the biller. */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("fund") !== "done") return;
    const orderId = params.get("order");
    if (!orderId) return;
    let cancelled = false;
    let attempts = 0;
    const check = async () => {
      attempts += 1;
      try {
        const statusResponse = await activityRequest<{ status?: string }>(
          `/api/payments/${encodeURIComponent(orderId)}/status`,
        );
        if (cancelled) return;
        const status = statusResponse.status ?? "UNKNOWN";
        if (status === "PAID") {
          setNotice(
            "Payment received — the bill amount is collected (funded). It is not paid to the biller yet.",
          );
          activity.retry();
          notifyChanged(["bills", "dashboard", "transactions"]);
          return;
        }
        if (status === "FAILED" || status === "EXPIRED") {
          setNotice(
            "The payment did not go through — nothing was charged and the bill is unchanged.",
          );
          return;
        }
        if (attempts < 10) window.setTimeout(check, 2000);
      } catch {
        if (!cancelled && attempts < 10) window.setTimeout(check, 2000);
      }
    };
    // Deferred past the commit: setting the notice directly here
    // makes the effect set state synchronously (cascading render).
    const noticeTimer = window.setTimeout(() => {
      if (!cancelled) setNotice("Checking your payment with Cashfree…");
    }, 0);
    check();
    const next = new URLSearchParams(window.location.search);
    next.delete("fund");
    next.delete("order");
    const query = next.toString();
    window.history.replaceState(
      null,
      "",
      query ? `${window.location.pathname}?${query}` : window.location.pathname,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(noticeTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeMonth(next: string) {
    setMonth(next);
    router.replace(`${pathname}?month=${encodeURIComponent(next)}`);
  }

  const monthLabel = new Date(`${month}-01T12:00:00`).toLocaleDateString(
    "en-IN",
    { month: "long", year: "numeric" },
  );
  const profile = profileData.profile;
  // Phase 3 proof strip: overdue / due in 7 days / due in 30 days /
  // next bill — all from the same bills list the calendar shows.
  const proof = useMemo(() => {
    const unpaid = activity.items.filter(
      (bill) => (bill.paidTotal ?? 0) < bill.amount - 0.005,
    );
    const inDays = (days: number) => {
      const end = new Date(
        new Date(`${today}T12:00:00`).getFullYear(),
        new Date(`${today}T12:00:00`).getMonth(),
        new Date(`${today}T12:00:00`).getDate() + days,
      );
      return unpaid.filter((bill) => bill.dueDate <= dateKey(end));
    };
    const overdue = unpaid.filter((bill) => bill.dueDate < today);
    const due7 = inDays(7).filter((bill) => bill.dueDate >= today);
    const due30 = inDays(30).filter((bill) => bill.dueDate >= today);
    const next = [...unpaid].sort((a, b) =>
      a.dueDate.localeCompare(b.dueDate),
    )[0];
    return { overdue, due7, due30, next };
  }, [activity.items, today]);
  // Bills in the displayed month, status-filtered — the base for
  // the per-category totals below. The category filter applies on
  // top of this list, for the calendar and the list alike.
  const billsInMonthUnfiltered = useMemo(() => {
    const inMonth = activity.items.filter((bill) =>
      bill.dueDate.startsWith(`${month}-`),
    );
    const isPaid = (bill: Bill) => (bill.paidTotal ?? 0) >= bill.amount - 0.005;
    return inMonth.filter((bill) =>
      filter === "overdue"
        ? !isPaid(bill) && bill.dueDate < today
        : filter === "due-soon"
          ? !isPaid(bill) &&
            bill.dueDate >= today &&
            bill.dueDate <=
              dateKey(
                new Date(
                  new Date(`${today}T12:00:00`).getFullYear(),
                  new Date(`${today}T12:00:00`).getMonth(),
                  new Date(`${today}T12:00:00`).getDate() + 7,
                ),
              )
          : filter === "paid"
            ? isPaid(bill)
            : true,
    );
  }, [activity.items, month, filter, today]);
  const billsInMonth = useMemo(
    () =>
      categoryFilter === "all"
        ? billsInMonthUnfiltered
        : billsInMonthUnfiltered.filter(
            (bill) => billCategoryLabel(bill.category) === categoryFilter,
          ),
    [billsInMonthUnfiltered, categoryFilter],
  );
  // Per-category totals for the displayed month (missing-functionality
  // audit, 4 Dec 2026): grouped totals with counts, from the same
  // status-filtered month list the calendar shows — the category
  // filter itself does not shrink the totals.
  const categoryTotals = useMemo(
    () => groupBillsByCategory(billsInMonthUnfiltered),
    [billsInMonthUnfiltered],
  );
  const availableCategories = useMemo(() => {
    const seen = new Set<string>();
    for (const bill of activity.items)
      seen.add(billCategoryLabel(bill.category));
    return [...seen].sort((a, b) => a.localeCompare(b));
  }, [activity.items]);
  const days = useMemo(() => calendarDays(month), [month]);
  const byDay = useMemo(() => {
    const map = new Map<string, Bill[]>();
    for (const bill of billsInMonth) {
      const list = map.get(bill.dueDate) ?? [];
      list.push(bill);
      map.set(bill.dueDate, list);
    }
    return map;
  }, [billsInMonth]);

  const forecast = useMemo(() => {
    if (!profile) return null;
    const totals = profileTotals(profile);
    const balance = cents(profile.current_savings) / 100;
    // Expected income before payday: payday is a day-of-month; if it
    // falls inside the next 30 days, one month's income is expected.
    const payday = profile.payday ?? null;
    let expectedIncome = 0;
    if (payday !== null) {
      const now = new Date(`${today}T12:00:00`);
      const nextPayday = new Date(
        now.getFullYear(),
        now.getMonth(),
        Math.min(payday, 28),
      );
      if (nextPayday < now) nextPayday.setMonth(nextPayday.getMonth() + 1);
      const daysToPayday = Math.ceil(
        (nextPayday.getTime() - now.getTime()) / 86400000,
      );
      if (daysToPayday <= 30) expectedIncome = totals.income;
    }
    return {
      ...cashCover30(
        activity.items,
        balance,
        expectedIncome,
        new Date(`${today}T12:00:00`),
      ),
      balance,
      expectedIncome,
      payday,
    };
  }, [activity.items, profile, today]);

  function openPay(bill: Bill) {
    setSelected(bill);
    setPayAmount(Math.round((bill.amount - (bill.paidTotal ?? 0)) * 100) / 100);
    setPayDate(today);
    setConfirming(false);
    setSaveError("");
    paymentKey.reset();
  }

  async function recordPayment() {
    if (!selected || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const saved = await activityRequest<{
        id: string;
        amount: number;
        paidDate: string;
        nextBill: Bill | null;
      }>(`/api/bills/${encodeURIComponent(selected.id)}/payments`, {
        method: "POST",
        // B44 — one key per payment intent: minted when the dialog
        // opens (see openBill below), reused on retry, reset when the
        // payment lands or the dialog closes.
        headers: idempotencyHeaders(paymentKey.key()),
        body: JSON.stringify({ amount: payAmount, paidDate: payDate }),
      });
      activity.patch(selected.id, (bill) => {
        const payments = [saved, ...(bill.payments ?? [])];
        const paidTotal =
          payments.reduce(
            (sum, payment) => sum + Math.round(payment.amount * 100),
            0,
          ) / 100;
        return { ...bill, payments, paidTotal };
      });
      if (saved.nextBill) activity.append(saved.nextBill);
      setNotice(
        `Payment recorded: ${formatINR(payAmount)} for ${selected.name}. This only records the payment in FinVerse — no real money moved.`,
      );
      notifyChanged(["bills", "dashboard", "readiness"]);
      activity.refresh();
      paymentKey.reset();
      setSelected(null);
    } catch (caught: unknown) {
      setSaveError(activityError(caught));
    } finally {
      setSaving(false);
    }
  }

  const isFullyPaid = (bill: Bill) =>
    (bill.paidTotal ?? 0) >= bill.amount - 0.005;

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      title="Bills"
      subtitle={`Bills for ${monthLabel} — the calendar shows what is due, on the day it is due.`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="fv-on-volt inline-flex h-9 items-center rounded-full bg-fv-volt px-3 text-sm font-bold"
          >
            Add bill
          </button>
          <div className="flex gap-2" role="group" aria-label="Bills view">
            {(["calendar", "list"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={`inline-flex h-9 items-center rounded-full border px-3 text-sm font-semibold ${
                  view === option
                    ? "border-fv-ink bg-fv-ink text-fv-canvas"
                    : "border-fv-hairline text-on-canvas"
                }`}
                aria-pressed={view === option}
                onClick={() => setView(option)}
              >
                {option === "calendar" ? "Calendar" : "List"}
              </button>
            ))}
          </div>
        </div>
      }
    >
      {/* Editorial bands (2 Dec 2026): §01 overview is the cream band
          — the ProofStrip card flattens onto it. */}
      <div className="fv-band fv-band--cream">
        <section
          id="bills-overview"
          data-fv-card="Bills at a glance"
          className="text-fv-ink"
          aria-label="Bills at a glance"
        >
          <ProofStrip
            items={[
              {
                label: "Overdue",
                value: String(proof.overdue.length),
                sub:
                  proof.overdue.length > 0
                    ? `${formatINR(proof.overdue.reduce((sum, bill) => sum + Math.max(0, bill.amount - (bill.paidTotal ?? 0)), 0))} still due`
                    : "Nothing overdue",
                tone: proof.overdue.length > 0 ? "loss" : "ink",
              },
              {
                label: "Due in 7 days",
                value: String(proof.due7.length),
                sub:
                  proof.due7.length > 0
                    ? `${formatINR(proof.due7.reduce((sum, bill) => sum + Math.max(0, bill.amount - (bill.paidTotal ?? 0)), 0))} due`
                    : "Nothing due this week",
              },
              {
                label: "Due in 30 days",
                value: String(proof.due30.length),
                sub:
                  proof.due30.length > 0
                    ? `${formatINR(proof.due30.reduce((sum, bill) => sum + Math.max(0, bill.amount - (bill.paidTotal ?? 0)), 0))} due`
                    : "Nothing due this month",
              },
              {
                label: "Next bill",
                value: proof.next ? formatINR(proof.next.amount) : "—",
                sub: proof.next
                  ? `${proof.next.name} · due ${new Date(`${proof.next.dueDate}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
                  : "No unpaid bills",
              },
            ]}
          />
        </section>
      </div>

      {/* Editorial bands (2 Dec 2026): §02 bills list is the sage
          band — the filter row, the 30-day forecast and the
          calendar/list all flatten onto it. The Sort label takes the
          band ink token (text-fv-muted) instead of text-on-canvas,
          which is forest in dark mode and vanishes on the dark sage. */}
      <div className="fv-band fv-band--sage">
        <div className="flex flex-wrap items-center gap-3">
          <FvSegmented
            ariaLabel="Filter bills"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: `All (${activity.items.length})` },
              { value: "overdue", label: `Overdue (${proof.overdue.length})` },
              { value: "due-soon", label: `Due soon (${proof.due7.length})` },
              {
                value: "paid",
                label: `Paid (${activity.items.filter((bill) => (bill.paidTotal ?? 0) >= bill.amount - 0.005).length})`,
              },
            ]}
          />
          <label className="flex items-center gap-2 text-sm text-fv-muted">
            Sort
            <select
              className="fv-input py-2 text-sm"
              value={sort}
              onChange={(event) =>
                setSort(event.target.value as "due-date" | "amount" | "name")
              }
              aria-label="Sort bills"
            >
              <option value="due-date">Due date</option>
              <option value="amount">Amount</option>
              <option value="name">Name</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-fv-muted">
            Category
            <select
              className="fv-input py-2 text-sm"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              aria-label="Filter bills by category"
            >
              <option value="all">All categories</option>
              {availableCategories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
        </div>
        {categoryTotals.length > 0 && (
          <section
            className="mt-3 text-fv-ink"
            id="bills-by-category"
            data-fv-card="Bills by category"
            aria-label={`Bills by category, ${monthLabel}`}
          >
            <h2 className="finance-panel-title">By category</h2>
            <table className="mt-3 w-full text-left text-sm">
              <caption className="sr-only">
                Total bills per category for {monthLabel}
              </caption>
              <thead className="text-xs text-fv-muted uppercase">
                <tr className="border-b border-fv-hairline">
                  <th scope="col" className="py-2 font-normal">
                    Category
                  </th>
                  <th scope="col" className="py-2 font-normal">
                    Bills
                  </th>
                  <th scope="col" className="py-2 text-right font-normal">
                    Total
                  </th>
                  <th scope="col" className="py-2 text-right font-normal">
                    Paid
                  </th>
                </tr>
              </thead>
              <tbody>
                {categoryTotals.map((row) => (
                  <tr
                    key={row.category}
                    className="border-b border-fv-hairline/60"
                  >
                    <td className="py-2 font-medium">{row.category}</td>
                    <td className="py-2 text-fv-muted">
                      {row.count} bill{row.count === 1 ? "" : "s"}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">
                      {<Money value={row.total} />}
                    </td>
                    <td className="py-2 text-right font-mono text-fv-muted tabular-nums">
                      {<Money value={row.paidTotal} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {forecast && (
          <section
            className="mt-3 flex flex-col justify-center text-fv-ink"
            id="bills-forecast"
            data-fv-card="Next 30 days"
            aria-label="30-day cash cover forecast"
          >
            <h2 className="finance-panel-title">Next 30 days</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div>
                <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
                  Due in the next 30 days
                </p>
                <p className="mt-1 font-mono text-lg font-medium">
                  {<Money value={forecast.dueTotal} animate />}
                </p>
                <p className="text-xs text-fv-muted">
                  {forecast.dueCount} bill{forecast.dueCount === 1 ? "" : "s"}
                </p>
              </div>
              <div>
                <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
                  Cash on hand
                </p>
                <p className="mt-1 font-mono text-lg font-medium">
                  {<Money value={forecast.balance} animate />}
                </p>
                <p className="text-xs text-fv-muted">
                  {forecast.expectedIncome > 0
                    ? `+ ${formatINR(forecast.expectedIncome)} expected income before payday`
                    : "No payday expected in the next 30 days"}
                </p>
              </div>
              <div>
                <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
                  Projected cash after bills
                </p>
                <p
                  className={`mt-1 font-mono text-lg font-medium ${forecast.covered ? "" : "text-fv-loss"}`}
                >
                  {<Money value={forecast.projectedCash} animate />}
                </p>
                <p className="text-xs text-fv-muted">
                  {forecast.covered
                    ? "Covered"
                    : "Short — see the warning below"}
                </p>
              </div>
            </div>
            {forecast.shortfall && (
              <p role="alert" className="mt-3 text-sm text-fv-loss">
                {<Money value={forecast.shortfall.bill.amount} />} is due for{" "}
                {forecast.shortfall.bill.name} on{" "}
                {new Date(
                  `${forecast.shortfall.bill.dueDate}T12:00:00`,
                ).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
                {forecast.payday !== null
                  ? ` but payday is day ${forecast.payday} — keep ${formatINR(forecast.shortfall.gap)} aside, you will be ${formatINR(forecast.shortfall.gap)} short on that date.`
                  : ` — keep ${formatINR(forecast.shortfall.gap)} aside, you will be ${formatINR(forecast.shortfall.gap)} short on that date.`}
              </p>
            )}
          </section>
        )}

        <div
          id="bills-month"
          data-fv-card="Bills month"
          className="mt-3 text-fv-ink"
          aria-label="Bills month"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="finance-panel-title">{monthLabel}</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="dash-icon-button !size-8 !min-w-8"
                aria-label="Previous month"
                onClick={() => changeMonth(shiftMonth(month, -1))}
              >
                ←
              </button>
              <input
                type="month"
                value={month}
                onChange={(event) => {
                  if (/^\d{4}-\d{2}$/.test(event.target.value))
                    changeMonth(event.target.value);
                }}
                className="fv-input py-2 text-sm"
                aria-label="Bills month"
              />
              <button
                type="button"
                className="dash-icon-button !size-8 !min-w-8"
                aria-label="Next month"
                onClick={() => changeMonth(shiftMonth(month, 1))}
              >
                →
              </button>
            </div>
          </div>
          {notice && (
            <p role="status" className="mt-3 text-sm text-fv-muted">
              {notice}
            </p>
          )}
          {activity.loading ? (
            <div className="mt-4">
              <TableSkeleton rows={5} />
            </div>
          ) : activity.error ? (
            <ActivityError error={activity.error} onRetry={activity.retry} />
          ) : view === "list" ? (
            <div className="mt-4">
              <UpcomingBills
                mockPaymentsEnabled={mockPaymentsEnabled}
                activity={activity}
                filter={filter}
                sort={sort}
                category={categoryFilter}
              />
            </div>
          ) : billsInMonth.length === 0 ? (
            <div className="mt-4">
              <ActivityEmpty
                title="No bills this month"
                description={`Nothing is due in ${monthLabel}. Add a bill and it appears on its due date here.`}
                onAdd={() => setAddOpen(true)}
                action="Add a bill"
              />
            </div>
          ) : (
            <div
              className="mt-4 grid grid-cols-7 gap-1"
              // A list of days, not role="grid": a grid promises arrow-key
              // cell navigation, which isn't built (axe flagged gridcells
              // with no rows). Weekday headings and blank cells are layout.
              role="list"
              aria-label={`Bill calendar, ${monthLabel}`}
            >
              {WEEKDAYS.map((day) => (
                <p
                  key={day}
                  aria-hidden="true"
                  className="pb-1 text-center text-xs font-medium text-fv-muted uppercase"
                >
                  {day}
                </p>
              ))}
              {days.map((dateKeyValue, index) => {
                const dayBills = dateKeyValue
                  ? (byDay.get(dateKeyValue) ?? [])
                  : [];
                const isToday = dateKeyValue === today;
                return (
                  <div
                    key={dateKeyValue ?? `empty-${index}`}
                    className={`min-h-20 border p-1.5 ${isToday ? "border-fv-volt" : "border-fv-hairline/50"}`}
                    role={dateKeyValue ? "listitem" : undefined}
                    aria-hidden={dateKeyValue ? undefined : true}
                    aria-label={
                      dateKeyValue
                        ? `${dateKeyValue}${dayBills.length ? `: ${dayBills.map((bill) => bill.name).join(", ")}` : ""}`
                        : undefined
                    }
                  >
                    {dateKeyValue && (
                      <p
                        className={`text-xs font-medium ${isToday ? "text-fv-ink" : "text-fv-muted"}`}
                      >
                        {Number(dateKeyValue.slice(-2))}
                        {isToday ? " · Today" : ""}
                      </p>
                    )}
                    {dayBills.map((bill) => {
                      const overdue =
                        !isFullyPaid(bill) && bill.dueDate < today;
                      const paid = isFullyPaid(bill);
                      const overdueDays = overdue
                        ? Math.round(
                            (Date.parse(today) - Date.parse(bill.dueDate)) /
                              86400000,
                          )
                        : 0;
                      return (
                        <button
                          key={bill.id}
                          type="button"
                          onClick={() => openPay(bill)}
                          className={`mt-1 block w-full rounded px-1 py-0.5 text-left text-xs leading-4 ${paid ? "text-fv-muted line-through" : overdue ? "border-l-2 border-fv-loss bg-fv-loss/10 font-medium text-fv-ink" : "bg-fv-sage/30 text-fv-ink"}`}
                        >
                          <span className="block truncate font-medium">
                            {bill.name}
                          </span>
                          <span className="block font-mono">
                            {<Money value={bill.amount} />}
                            {bill.autoPay ? " · Auto-pay" : ""}
                            {overdue
                              ? ` · Overdue by ${overdueDays} day${overdueDays === 1 ? "" : "s"}`
                              : ""}
                          </span>
                          {/* The visible text is the start of the button's
                              name (voice control); the rest is spoken only. */}
                          <span className="sr-only">
                            {`, due ${bill.dueDate}${paid ? ", paid" : ""}. Activate to record a payment.`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
          <p className="mt-3 text-sm text-fv-muted">
            Select a bill to record its payment. Recording only notes the
            payment in FinVerse — no real money moves.
          </p>
        </div>
      </div>

      {/* Editorial bands (2 Dec 2026): §03 record-a-payment is the
          paper band — a direct child of the band, so its card chrome
          and padding go (the band provides the padding). */}
      {selected && (
        <div className="fv-band fv-band--paper">
          <section
            className="text-fv-ink"
            aria-label={`Record a payment for ${selected.name}`}
          >
            <h2 className="finance-panel-title">
              Record a payment · {selected.name}
            </h2>
            {confirming ? (
              <div className="mt-3 space-y-3">
                <p className="text-sm leading-6">
                  You are recording {<Money value={payAmount} />} for{" "}
                  {selected.name} on{" "}
                  {new Date(`${payDate}T12:00:00`).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                  . This only records the payment in FinVerse — no real money
                  moves.
                </p>
                {saveError && (
                  <p role="alert" className="text-sm text-fv-loss">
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
                    onClick={() => setConfirming(false)}
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <label className="text-sm text-fv-muted">
                  Amount (₹)
                  <input
                    type="number"
                    min={0.01}
                    step={0.01}
                    value={payAmount}
                    onChange={(event) => {
                      // B44 — editing the payment after a failed save
                      // starts a new intent; the old key must not be reused.
                      paymentKey.reset();
                      setPayAmount(Number(event.target.value));
                    }}
                    className="fv-input mt-1 block w-32 font-mono"
                  />
                </label>
                <label className="text-sm text-fv-muted">
                  Paid date
                  <input
                    type="date"
                    value={payDate}
                    onChange={(event) => {
                      paymentKey.reset();
                      setPayDate(event.target.value);
                    }}
                    className="fv-input mt-1 block"
                  />
                </label>
                <button
                  type="button"
                  className="dash-small-button"
                  onClick={() => setConfirming(true)}
                  disabled={payAmount <= 0}
                >
                  Review payment
                </button>
                <button
                  type="button"
                  className="fv-on-volt inline-flex min-h-9 items-center rounded-full bg-fv-volt px-3 text-sm font-bold"
                  onClick={() => {
                    setPayAmount(
                      Math.max(
                        0,
                        Math.round(
                          (selected.amount - (selected.paidTotal ?? 0)) * 100,
                        ) / 100,
                      ),
                    );
                    setConfirming(true);
                  }}
                  disabled={selected.amount - (selected.paidTotal ?? 0) <= 0}
                >
                  Mark as paid in full
                </button>
                <button
                  type="button"
                  className="dash-small-button"
                  onClick={() => setSelected(null)}
                >
                  Close
                </button>
                <p className="text-sm text-fv-muted">
                  Still due:{" "}
                  {
                    <Money
                      value={Math.max(
                        0,
                        selected.amount - (selected.paidTotal ?? 0),
                      )}
                    />
                  }
                  {selected.recurrence === "monthly"
                    ? " · Monthly — paying it creates the next occurrence."
                    : ""}
                </p>
              </div>
            )}
          </section>
        </div>
      )}
      {addOpen && (
        <FvDialog
          eyebrow="Bills"
          title="Add bill"
          busy={addSaving}
          onClose={() => {
            if (!addSaving) setAddOpen(false);
          }}
        >
          <BillForm
            submitLabel="Add bill"
            onSubmit={async (input, options) => {
              const saved = await activity.add(input, options);
              setNotice(`${input.name} (${formatINR(input.amount)}) added.`);
              notifyChanged(["bills", "dashboard", "readiness"]);
              return saved;
            }}
            onClose={() => setAddOpen(false)}
            onSavingChange={setAddSaving}
          />
        </FvDialog>
      )}
    </AppShell>
  );
}
