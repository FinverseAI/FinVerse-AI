"use client";

import { useMemo, useState } from "react";
import { todayIst } from "../../../lib/market";
import { money } from "./data";
import { shiftMonth } from "./spending-data";
import { Modal } from "./modal";
import type { Bill } from "./upcoming-bills";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Monday-first month grid, same layout as the /bills calendar
 * (bills-view.tsx). Kept as a small exported helper so the dialog and
 * its tests share the exact cell layout instead of re-deriving it.
 */
export function calendarDays(month: string): (string | null)[] {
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

function formatDay(dateKeyValue: string) {
  return new Date(`${dateKeyValue}T12:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Read-only bills calendar dialog (dashboard slice, 1 Dec 2026).
 *
 * Month view with amounts on due days, prev/next month navigation, and
 * clicking a day lists that day's bills below the grid. It deliberately
 * offers NO pay / edit / add affordance: the dashboard panel and the
 * /bills page own those mutations, so the dialog is safe to show in
 * guest mode too (guest mutations are 403 everywhere).
 */
export default function BillsCalendarDialog({
  bills,
  initialMonth,
  initialSelectedDay,
  onClose,
}: {
  bills: Bill[];
  initialMonth?: string;
  initialSelectedDay?: string;
  onClose: () => void;
}) {
  const today = todayIst();
  const [month, setMonth] = useState(initialMonth ?? today.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string | null>(
    initialSelectedDay ?? null,
  );
  const monthLabel = new Date(`${month}-01T12:00:00`).toLocaleDateString(
    "en-IN",
    { month: "long", year: "numeric" },
  );
  const billsInMonth = useMemo(
    () => bills.filter((bill) => bill.dueDate.startsWith(`${month}-`)),
    [bills, month],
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
  const selectedBills = selectedDay ? (byDay.get(selectedDay) ?? []) : [];
  const isFullyPaid = (bill: Bill) =>
    (bill.paidTotal ?? 0) >= bill.amount - 0.005;

  return (
    <Modal title="Bills calendar" onClose={onClose}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium">{monthLabel}</h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="dash-icon-button !size-8 !min-w-8"
            aria-label="Previous month"
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            ←
          </button>
          <input
            type="month"
            value={month}
            onChange={(event) => {
              if (/^\d{4}-\d{2}$/.test(event.target.value))
                setMonth(event.target.value);
            }}
            className="dash-input py-2 text-xs"
            aria-label="Bills month"
          />
          <button
            type="button"
            className="dash-icon-button !size-8 !min-w-8"
            aria-label="Next month"
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            →
          </button>
        </div>
      </div>
      {billsInMonth.length === 0 ? (
        <p className="mt-4 text-sm text-dash-muted">
          No bills due in {monthLabel}.
        </p>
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
            const isSelected = dateKeyValue === selectedDay;
            return (
              <button
                key={dateKeyValue ?? `empty-${index}`}
                type="button"
                disabled={!dateKeyValue}
                onClick={() => dateKeyValue && setSelectedDay(dateKeyValue)}
                aria-pressed={isSelected}
                aria-label={
                  dateKeyValue
                    ? `${dateKeyValue}${dayBills.length ? `: ${dayBills.map((bill) => `${bill.name} ${money(bill.amount)}`).join(", ")}` : ": no bills due"}`
                    : undefined
                }
                className={`min-h-16 border p-1.5 text-left ${isSelected ? "border-dash-accent" : isToday ? "border-dash-accent/60" : "border-dash-border/50"}`}
              >
                {dateKeyValue && (
                  <span
                    className={`block text-xs font-medium ${isToday ? "text-dash-accent" : "text-dash-muted"}`}
                  >
                    {Number(dateKeyValue.slice(-2))}
                    {isToday ? " · Today" : ""}
                  </span>
                )}
                {dayBills.map((bill) => {
                  const overdue = !isFullyPaid(bill) && bill.dueDate < today;
                  const paid = isFullyPaid(bill);
                  return (
                    <span
                      key={bill.id}
                      className={`mt-1 block rounded px-1 py-0.5 text-xs leading-4 ${paid ? "text-dash-muted line-through" : overdue ? "bg-dash-red/10 text-dash-red" : "bg-dash-surface text-dash-text"}`}
                    >
                      <span className="block truncate font-medium">
                        {bill.name}
                      </span>
                      <span className="block font-mono">
                        {money(bill.amount)}
                        {overdue ? " · Overdue" : ""}
                      </span>
                    </span>
                  );
                })}
              </button>
            );
          })}
        </div>
      )}
      <div className="mt-4 border-t border-dash-border pt-3" aria-live="polite">
        {selectedDay ? (
          <>
            <p className="text-sm font-medium">
              Bills due {formatDay(selectedDay)}
            </p>
            {selectedBills.length === 0 ? (
              <p className="mt-2 text-sm text-dash-muted">
                No bills due on {formatDay(selectedDay)}.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {selectedBills.map((bill) => {
                  const overdue = !isFullyPaid(bill) && bill.dueDate < today;
                  const paid = isFullyPaid(bill);
                  return (
                    <li
                      key={bill.id}
                      className="flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="min-w-0 truncate">{bill.name}</span>
                      <span className="shrink-0 font-mono text-xs">
                        {money(bill.amount)}
                        {paid ? " · Paid" : overdue ? " · Overdue" : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : (
          <p className="text-sm text-dash-muted">
            Select a day to see the bills due on it.
          </p>
        )}
      </div>
      <p className="mt-4 text-xs text-dash-muted">
        Read-only calendar — to record a payment, open the bill on the{" "}
        <a
          href="/bills"
          className="text-dash-accent underline underline-offset-2"
        >
          Bills page
        </a>
        .
      </p>
    </Modal>
  );
}
