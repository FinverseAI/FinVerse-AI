/**
 * Proof-strip derivations (Phase 2): every landing stat is computed
 * here from the demo fixtures — the same guest fixtures the landing
 * preview and dashboard render — never hardcoded and never invented.
 * A stat with no data returns null, and the UI renders
 * "Not enough data yet" for it instead of a made-up number.
 *
 * Pure `.ts`, no I/O. Dates are handled as calendar days (UTC day
 * counts from the ISO parts) so no local-timezone arithmetic can
 * shift a date; display formatting goes through Asia/Kolkata.
 */
import type { HistoryBar, ValuedHolding } from "./market";
import { todayIst } from "./market";
import type { Transaction } from "../app/(module-one)/dashboard/data";
import type { Bill } from "../app/(module-one)/dashboard/upcoming-bills";

/**
 * Today's date as an IST `YYYY-MM-DD` (never toISOString — UTC, and
 * never `new Date()` local parts — the server's local clock is UTC,
 * so between 00:00–05:30 IST those land in the previous IST day and
 * the demo month slips behind the pages, which all use todayIst).
 */
export function todayIso(): string {
  return todayIst();
}

function dateParts(iso: string): { year: number; month: number; day: number } {
  const [year, month, day] = iso.split("-").map(Number);
  return { year: year ?? 1970, month: month ?? 1, day: day ?? 1 };
}

/** Whole days from `from` to `to`, by calendar date. */
function daysBetween(from: string, to: string): number {
  const a = dateParts(from);
  const b = dateParts(to);
  const ms =
    Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day);
  return Math.round(ms / 86_400_000);
}

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

/** "30 Nov 2026" for an ISO date. */
export function formatDateLong(iso: string): string {
  const { year, month, day } = dateParts(iso);
  return dateFormat.format(new Date(Date.UTC(year, month - 1, day, 12)));
}

const monthFormat = new Intl.DateTimeFormat("en-IN", {
  month: "long",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

/** "November 2026" for a year + 0-based month. */
export function formatMonthYear(year: number, month: number): string {
  return monthFormat.format(new Date(Date.UTC(year, month, 1, 12)));
}

/** One decimal percent from a fraction: 0.082 -> "8.2%". */
export function formatPercent1(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

/** Signed one-decimal percent: 0.0732 -> "+7.3%", -0.011 -> "−1.1%". */
export function formatSignedPercent1(rate: number): string {
  const sign = rate > 0 ? "+" : rate < 0 ? "−" : "";
  return `${sign}${(Math.abs(rate) * 100).toFixed(1)}%`;
}

export type CashFlow = { date: string; amount: number };

/**
 * Annualised internal rate of return (XIRR) for dated cash flows,
 * as a fraction (0.082 = 8.2% per year). Solves NPV = 0 by bisection
 * on the rate; null when the flows cannot define a return (no
 * outflow, no inflow, or no sign change) — never a guessed number.
 */
export function xirr(flows: CashFlow[]): number | null {
  if (flows.length < 2) return null;
  const sorted = [...flows].sort((a, b) => a.date.localeCompare(b.date));
  const hasOutflow = sorted.some((flow) => flow.amount < 0);
  const hasInflow = sorted.some((flow) => flow.amount > 0);
  if (!hasOutflow || !hasInflow) return null;
  const first = sorted[0]!.date;
  const years = (flow: CashFlow) => daysBetween(first, flow.date) / 365;
  const npv = (rate: number) =>
    sorted.reduce(
      (sum, flow) => sum + flow.amount / Math.pow(1 + rate, years(flow)),
      0,
    );
  let low = -0.9999;
  let high = 10;
  const npvLow = npv(low);
  const npvHigh = npv(high);
  if (!Number.isFinite(npvLow) || !Number.isFinite(npvHigh)) return null;
  if (npvLow * npvHigh > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (low + high) / 2;
    if (npv(mid) > 0) low = mid;
    else high = mid;
  }
  const rate = (low + high) / 2;
  return Number.isFinite(rate) ? rate : null;
}

export type PortfolioXirr = {
  rate: number;
  firstBuyDate: string;
  asOf: string;
  totalInvested: number;
  totalValue: number;
};

/**
 * XIRR for a valued holdings list: one outflow per holding
 * (quantity × buy price on its buy date) and one inflow (the
 * holdings' current value on `asOf`). Null when nothing is priced.
 */
export function portfolioXirr(
  holdings: ValuedHolding[],
  asOf: string,
): PortfolioXirr | null {
  const priced = holdings.filter(
    (holding) => holding.priced && holding.currentValue !== null,
  );
  if (priced.length === 0) return null;
  const totalValue = priced.reduce(
    (sum, holding) => sum + (holding.currentValue ?? 0),
    0,
  );
  if (totalValue <= 0) return null;
  const flows: CashFlow[] = priced.map((holding) => ({
    date: holding.buyDate,
    amount: -holding.investedValue,
  }));
  flows.push({ date: asOf, amount: totalValue });
  const rate = xirr(flows);
  if (rate === null) return null;
  const totalInvested = priced.reduce(
    (sum, holding) => sum + holding.investedValue,
    0,
  );
  const firstBuyDate = priced
    .map((holding) => holding.buyDate)
    .sort()
    .at(0)!;
  return { rate, firstBuyDate, asOf, totalInvested, totalValue };
}

export type MonthSavings = {
  income: number;
  expenses: number;
  saved: number;
  rate: number;
  year: number;
  month: number;
};

/**
 * Savings rate for one calendar month from transactions: income is
 * the month's positive amounts, expenses the month's negative ones,
 * rate = (income − expenses) / income. Null when the month has no
 * income to divide by.
 */
export function monthSavings(
  transactions: Transaction[],
  year: number,
  month: number,
): MonthSavings | null {
  let income = 0;
  let expenses = 0;
  for (const transaction of transactions) {
    const parts = dateParts(transaction.date);
    if (parts.year !== year || parts.month !== month + 1) continue;
    if (transaction.amount > 0) income += transaction.amount;
    else expenses += -transaction.amount;
  }
  if (income <= 0) return null;
  const saved = income - expenses;
  return { income, expenses, saved, rate: saved / income, year, month };
}

export type BillStatus = "paid-on-time" | "paid-late" | "overdue" | "due";

export type BillRow = {
  name: string;
  amount: number;
  dueDate: string;
  paidTotal: number;
  status: BillStatus;
};

export type BillsOnTime = {
  paidOnTime: number;
  due: number;
  rows: BillRow[];
};

/**
 * Bills paid on time, over the bills whose due date has arrived
 * (`dueDate <= asOf`). A bill counts as paid on time when it is paid
 * in full and a recorded payment falls on or before its due date.
 * Bills not yet due are listed but excluded from the count.
 */
export function billsOnTime(bills: Bill[], asOf: string): BillsOnTime {
  const rows: BillRow[] = bills.map((bill) => {
    const paidTotal = bill.paidTotal ?? 0;
    const paidInFull = paidTotal >= bill.amount;
    const onTimePayment = (bill.payments ?? []).some(
      (payment) => payment.amount > 0 && payment.paidDate <= bill.dueDate,
    );
    const status: BillStatus =
      paidInFull && onTimePayment
        ? "paid-on-time"
        : paidInFull
          ? "paid-late"
          : bill.dueDate < asOf
            ? "overdue"
            : "due";
    return {
      name: bill.name,
      amount: bill.amount,
      dueDate: bill.dueDate,
      paidTotal,
      status,
    };
  });
  const dueRows = rows.filter((row) => row.dueDate <= asOf);
  return {
    paidOnTime: dueRows.filter((row) => row.status === "paid-on-time").length,
    due: dueRows.length,
    rows,
  };
}

export type IndexRangeReturn = {
  startDate: string;
  startClose: number;
  endDate: string;
  endClose: number;
  returnPercent: number;
};

/**
 * Index return over a date range from daily history bars: the start
 * close is the latest bar on or before `startDate`, the end close the
 * latest bar. Null when the bars do not cover the range.
 */
export function indexRangeReturn(
  bars: HistoryBar[],
  startDate: string,
): IndexRangeReturn | null {
  if (bars.length === 0) return null;
  const sorted = [...bars].sort((a, b) => a.date.localeCompare(b.date));
  const start = [...sorted].reverse().find((bar) => bar.date <= startDate);
  const end = sorted.at(-1)!;
  if (!start || end.close <= 0 || start.close <= 0) return null;
  if (end.date <= start.date) return null;
  return {
    startDate: start.date,
    startClose: start.close,
    endDate: end.date,
    endClose: end.close,
    returnPercent: (end.close - start.close) / start.close,
  };
}
