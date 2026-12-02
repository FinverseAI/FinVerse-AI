/**
 * Spending pace (dashboard): spent so far, daily pace, projected
 * month-end total vs the month's budget. Deterministic from the
 * dashboard's own month data — no new fetch, no backend.
 *
 * Days elapsed follows the selected month, not the wall clock: the
 * current month counts today (IST), a past month counts its full
 * length (the projection is then just the actual total), and a future
 * month has not started yet.
 */

export type SpendingPaceState = "current" | "past" | "future";

export interface SpendingPace {
  state: SpendingPaceState;
  /** "2026-12" */
  month: string;
  daysInMonth: number;
  daysElapsed: number;
  spent: number;
  budget: number;
  /** Spent / days elapsed; null before the month starts. */
  dailyPace: number | null;
  /** Daily pace × days in month; the actual total for a past month. */
  projected: number | null;
  /** Projected − budget. Positive: over budget at this pace. */
  overBudget: number | null;
}

export function daysInMonthOf(month: string): number {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7));
  return new Date(year, monthIndex, 0).getDate();
}

export function spendingPace(input: {
  spent: number;
  budget: number;
  /** Selected month, "YYYY-MM". */
  month: string;
  /** Today in IST, "YYYY-MM-DD". */
  today: string;
}): SpendingPace {
  const { spent, budget, month, today } = input;
  const daysInMonth = daysInMonthOf(month);
  const currentMonth = today.slice(0, 7);
  if (month > currentMonth) {
    return {
      state: "future",
      month,
      daysInMonth,
      daysElapsed: 0,
      spent,
      budget,
      dailyPace: null,
      projected: null,
      overBudget: null,
    };
  }
  if (month < currentMonth) {
    return {
      state: "past",
      month,
      daysInMonth,
      daysElapsed: daysInMonth,
      spent,
      budget,
      dailyPace: daysInMonth > 0 ? spent / daysInMonth : null,
      projected: spent,
      overBudget: spent - budget,
    };
  }
  const daysElapsed = Number(today.slice(8, 10));
  const dailyPace = daysElapsed > 0 ? spent / daysElapsed : null;
  const projected = dailyPace === null ? null : dailyPace * daysInMonth;
  return {
    state: "current",
    month,
    daysInMonth,
    daysElapsed,
    spent,
    budget,
    dailyPace,
    projected,
    overBudget: projected === null ? null : projected - budget,
  };
}
