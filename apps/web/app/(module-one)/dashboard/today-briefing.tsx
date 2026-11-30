"use client";

import { useMemo } from "react";
import { cents, type FinancialGoal } from "../../../lib/profile";
import { normalizeCategory, type Transaction } from "./data";
import { Money } from "../../../lib/money";
import { nextMilestone } from "../../../lib/planning";
import type { Bill } from "./upcoming-bills";

/**
 * "Today" briefing (item 28): what needs you today, in one glance —
 * market status, bills due today, the nearest goal milestone, and the
 * single highest-impact insight. Market hours are NSE cash hours
 * (Mon–Fri 9:15 AM–3:30 PM IST); exchange holidays are not modelled,
 * and the card says so.
 */
function marketStatus(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const weekday = get("weekday");
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  const tradingDay = !["Sat", "Sun"].includes(weekday);
  const open = 9 * 60 + 15;
  const close = 15 * 60 + 30;
  if (tradingDay && minutes >= open && minutes < close)
    return "Market open · closes 3:30 PM IST";
  if (tradingDay && minutes < open)
    return "Market closed · opens 9:15 AM IST today";
  if (tradingDay) return "Market closed · opens 9:15 AM IST tomorrow";
  return weekday === "Sat"
    ? "Market closed · opens 9:15 AM IST Monday"
    : "Market closed · opens 9:15 AM IST tomorrow";
}

export default function TodayBriefing({
  bills,
  goals,
  transactions,
  month,
  today,
  onSeeBills,
}: {
  bills: Bill[];
  goals: FinancialGoal[];
  transactions: Transaction[];
  month: string;
  today: string;
  onSeeBills?: () => void;
}) {
  const status = useMemo(() => marketStatus(), []);
  const dueToday = useMemo(
    () =>
      bills.filter(
        (bill) =>
          bill.dueDate === today && (bill.paidTotal ?? 0) < bill.amount - 0.005,
      ),
    [bills, today],
  );
  const dueTodayTotal = dueToday.reduce(
    (sum, bill) => sum + (bill.amount - (bill.paidTotal ?? 0)),
    0,
  );
  const milestone = useMemo(() => {
    let best: {
      goal: FinancialGoal;
      next: { percent: number; amount: number };
      toGo: number;
    } | null = null;
    for (const goal of goals) {
      const next = nextMilestone(goal);
      if (!next) continue;
      const toGo = next.amount - cents(goal.saved_amount ?? "0") / 100;
      if (!best || toGo < best.toGo) best = { goal, next, toGo };
    }
    return best;
  }, [goals]);
  const topCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of transactions) {
      if (item.amount >= 0 || !item.date.startsWith(`${month}-`)) continue;
      const category = normalizeCategory(item.category);
      totals.set(category, (totals.get(category) ?? 0) + -item.amount);
    }
    const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    return sorted[0] ?? null;
  }, [transactions, month]);

  return (
    <section
      className="dash-panel p-5"
      aria-label="Today briefing"
      aria-live="off"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="finance-panel-title">Today</h2>
        <p className="text-xs text-dash-muted">
          {new Date(`${today}T12:00:00`).toLocaleDateString("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </p>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <li className="surface-inset border p-3">
          <p className="text-xs text-dash-muted">Market</p>
          <p className="mt-1 text-sm font-medium">{status}</p>
          <p className="mt-1 text-xs text-dash-muted">
            NSE cash hours; exchange holidays not shown.
          </p>
        </li>
        <li className="surface-inset border p-3">
          <p className="text-xs text-dash-muted">Bills due today</p>
          {dueToday.length === 0 ? (
            <p className="mt-1 text-sm font-medium">Nothing due today</p>
          ) : (
            <>
              <p className="mt-1 text-sm font-medium">
                {<Money value={dueTodayTotal} />} · {dueToday.length}{" "}
                {dueToday.length === 1 ? "bill" : "bills"}
              </p>
              <p className="mt-1 truncate text-xs text-dash-muted">
                {dueToday.map((bill) => bill.name).join(", ")}
              </p>
            </>
          )}
          {onSeeBills && dueToday.length > 0 && (
            <button
              type="button"
              className="dash-small-button mt-2"
              onClick={onSeeBills}
            >
              See bills
            </button>
          )}
        </li>
        <li className="surface-inset border p-3">
          <p className="text-xs text-dash-muted">Nearest goal milestone</p>
          {milestone ? (
            <>
              <p className="mt-1 text-sm font-medium">
                {milestone.goal.name} · {milestone.next.percent}%
              </p>
              <p className="mt-1 text-xs text-dash-muted">
                {<Money value={milestone.toGo} />} to go to reach{" "}
                {<Money value={milestone.next.amount} />}.
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm font-medium">
              {goals.length
                ? "All goals funded"
                : "No savings goals yet — add one to track milestones."}
            </p>
          )}
        </li>
        <li className="surface-inset border p-3">
          <p className="text-xs text-dash-muted">Biggest spend this month</p>
          {topCategory ? (
            <>
              <p className="mt-1 text-sm font-medium">
                {topCategory[0]} · {<Money value={topCategory[1]} />}
              </p>
              <p className="mt-1 text-xs text-dash-muted">
                Your largest spending category so far this month.
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm font-medium">
              No spending recorded this month yet.
            </p>
          )}
        </li>
      </ul>
      <p className="mt-3 text-xs text-dash-muted">
        Bills and goals are from your recorded data · as of today
      </p>
    </section>
  );
}
