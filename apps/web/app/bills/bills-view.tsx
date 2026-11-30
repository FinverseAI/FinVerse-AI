"use client";

import { useMemo, useState } from "react";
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
import { shiftMonth } from "../(module-one)/dashboard/spending-data";
import { cashCover30 } from "../../lib/planning";
import { notifyChanged } from "../../lib/activity-sync";
import AppShell from "../(module-one)/dashboard/app-shell";
import UpcomingBills, {
  type Bill,
} from "../(module-one)/dashboard/upcoming-bills";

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
  const today = todayIst();
  const activity = useActivity<Bill>("/api/bills", [
    "bills",
    "dashboard",
    "readiness",
  ]);
  const [month, setMonth] = useState(initialMonth);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [selected, setSelected] = useState<Bill | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payDate, setPayDate] = useState(today);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");

  function changeMonth(next: string) {
    setMonth(next);
    router.replace(`${pathname}?month=${encodeURIComponent(next)}`);
  }

  const monthLabel = new Date(`${month}-01T12:00:00`).toLocaleDateString(
    "en-IN",
    { month: "long", year: "numeric" },
  );
  const profile = profileData.profile;
  const billsInMonth = useMemo(
    () => activity.items.filter((bill) => bill.dueDate.startsWith(`${month}-`)),
    [activity.items, month],
  );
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
      active="bills"
      title="Bills"
      subtitle={`Bills for ${monthLabel} — the calendar shows what is due, on the day it is due.`}
      action={
        <div className="flex gap-2" role="group" aria-label="Bills view">
          {(["calendar", "list"] as const).map((option) => (
            <button
              key={option}
              type="button"
              className="dash-small-button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
            >
              {option === "calendar" ? "Calendar" : "List"}
            </button>
          ))}
        </div>
      }
    >
      {forecast && (
        <section
          className="dash-panel p-5"
          aria-label="30-day cash cover forecast"
        >
          <h2 className="finance-panel-title">Next 30 days</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-xs text-dash-muted">Due in the next 30 days</p>
              <p className="mt-1 font-mono text-lg font-medium">
                {<Money value={forecast.dueTotal} />}
              </p>
              <p className="text-xs text-dash-muted">
                {forecast.dueCount} bill{forecast.dueCount === 1 ? "" : "s"}
              </p>
            </div>
            <div>
              <p className="text-xs text-dash-muted">Cash on hand</p>
              <p className="mt-1 font-mono text-lg font-medium">
                {<Money value={forecast.balance} />}
              </p>
              <p className="text-xs text-dash-muted">
                {forecast.expectedIncome > 0
                  ? `+ ${formatINR(forecast.expectedIncome)} expected income before payday`
                  : "No payday expected in the next 30 days"}
              </p>
            </div>
            <div>
              <p className="text-xs text-dash-muted">
                Projected cash after bills
              </p>
              <p
                className={`mt-1 font-mono text-lg font-medium ${forecast.covered ? "" : "text-dash-red"}`}
              >
                {<Money value={forecast.projectedCash} />}
              </p>
              <p className="text-xs text-dash-muted">
                {forecast.covered ? "Covered" : "Short — see the warning below"}
              </p>
            </div>
          </div>
          {forecast.shortfall && (
            <p role="alert" className="mt-3 text-sm text-dash-red">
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

      <div className="dash-panel p-5" aria-label="Bills month">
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
              className="dash-input py-2 text-xs"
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
          <p role="status" className="mt-3 text-sm text-dash-muted">
            {notice}
          </p>
        )}
        {activity.loading ? (
          <p role="status" className="mt-4 text-sm text-dash-muted">
            Loading bills…
          </p>
        ) : activity.error ? (
          <ActivityError error={activity.error} onRetry={activity.retry} />
        ) : view === "list" ? (
          <div className="mt-4">
            <UpcomingBills activity={activity} />
          </div>
        ) : billsInMonth.length === 0 ? (
          <div className="mt-4">
            <ActivityEmpty
              title="No bills this month"
              description={`Nothing is due in ${monthLabel}. Add a bill and it appears on its due date here.`}
              onAdd={() => setView("list")}
              action="Add a bill"
            />
          </div>
        ) : (
          <div
            className="mt-4 grid grid-cols-7 gap-1"
            role="grid"
            aria-label={`Bill calendar, ${monthLabel}`}
          >
            {WEEKDAYS.map((day) => (
              <p
                key={day}
                className="pb-1 text-center text-xs font-medium text-dash-muted"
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
                  className={`min-h-20 border p-1.5 ${isToday ? "border-dash-accent" : "border-dash-border/50"}`}
                  role={dateKeyValue ? "gridcell" : undefined}
                  aria-label={
                    dateKeyValue
                      ? `${dateKeyValue}${dayBills.length ? `: ${dayBills.map((bill) => bill.name).join(", ")}` : ""}`
                      : undefined
                  }
                >
                  {dateKeyValue && (
                    <p
                      className={`text-xs font-medium ${isToday ? "text-dash-accent" : "text-dash-muted"}`}
                    >
                      {Number(dateKeyValue.slice(-2))}
                      {isToday ? " · Today" : ""}
                    </p>
                  )}
                  {dayBills.map((bill) => {
                    const overdue = !isFullyPaid(bill) && bill.dueDate < today;
                    const paid = isFullyPaid(bill);
                    return (
                      <button
                        key={bill.id}
                        type="button"
                        onClick={() => openPay(bill)}
                        className={`mt-1 block w-full rounded px-1 py-0.5 text-left text-xs leading-4 ${paid ? "text-dash-muted line-through" : overdue ? "bg-dash-red/10 text-dash-red" : "bg-dash-surface text-dash-text"}`}
                        aria-label={`${bill.name}, ${formatINR(bill.amount)}, due ${bill.dueDate}${overdue ? ", overdue" : paid ? ", paid" : ""}. Activate to record a payment.`}
                      >
                        <span className="block truncate font-medium">
                          {bill.name}
                        </span>
                        <span className="block font-mono">
                          {<Money value={bill.amount} />}
                          {bill.autoPay ? " · Auto-pay" : ""}
                          {overdue ? " · Overdue" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-3 text-xs text-dash-muted">
          Select a bill to record its payment. Recording only notes the payment
          in FinVerse — no real money moves.
        </p>
      </div>

      {selected && (
        <section
          className="dash-panel p-5"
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
                  onClick={() => setConfirming(false)}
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
                onClick={() => setConfirming(true)}
                disabled={payAmount <= 0}
              >
                Review payment
              </button>
              <button
                type="button"
                className="dash-small-button"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
              <p className="text-xs text-dash-muted">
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
      )}
    </AppShell>
  );
}
