/**
 * Readiness trend (item: readiness trend). The full readiness score
 * cannot be reconstructed for past months — four of its five factors
 * (emergency fund, debt, concentration, volatility) only exist as
 * today's values. The ONE factor that genuinely varies month to month
 * is the surplus rate, because monthly income and expenses ARE stored
 * (monthlyBalanceHistory). So the trend is two honest series:
 *
 *  - the stored score history from /api/readiness/history (a line,
 *    only once two months exist — never a fake line), and
 *  - the reconstructed monthly surplus rate from recorded income and
 *    expenses, clearly labelled as reconstructed, skipping months
 *    with no recorded income.
 */

export interface MonthlyFlow {
  month: string;
  income: number;
  expenses: number;
}

export interface SurplusPoint {
  month: string;
  /** (income − expenses) / income. Negative when the month overspent. */
  surplusRate: number;
}

/**
 * Reconstruct the monthly surplus rate from recorded flows. Months
 * with no recorded income are skipped — there is nothing to divide
 * by, and inventing a rate would be fabrication.
 */
export function reconstructSurplusSeries(
  monthly: MonthlyFlow[],
): SurplusPoint[] {
  return monthly
    .filter((row) => row.income > 0)
    .map((row) => ({
      month: row.month,
      surplusRate: (row.income - row.expenses) / row.income,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

/** SVG x/y for a value on a fixed 0–100 scale (the score line). */
export function scorePoint(
  index: number,
  count: number,
  score: number,
  width: number,
  height: number,
  pad: { left: number; right: number; top: number; bottom: number },
): { x: number; y: number } {
  const x =
    pad.left +
    (index * (width - pad.left - pad.right)) / Math.max(1, count - 1);
  const clamped = Math.min(100, Math.max(0, score));
  const y = pad.top + ((100 - clamped) / 100) * (height - pad.top - pad.bottom);
  return { x, y };
}
