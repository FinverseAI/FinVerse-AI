/**
 * What-If Portfolio Simulator (missing-functionality audit, item 16).
 *
 * A PROJECTION, never a prediction: it compounds the user's own
 * inputs forward and labels itself as such on every surface that
 * renders it ("Projection — based on your inputs, not a prediction").
 * Pure client-side math — no backend call, so it works in guest mode
 * from the guest fixture portfolio value too.
 *
 * ## Math
 *
 * Monthly compounding, one step per month: each month the balance
 * grows by the annual return ÷ 12, then the monthly contribution is
 * added. Contributions are added after growth, so a contribution made
 * in a month earns no return that month — the conservative order.
 * The best/worst band re-runs the same math at return ± 3 percentage
 * points (worst clamped at −90% a year, so the balance can never go
 * negative from the rate alone).
 *
 * Known cases (pinned by test/simulator.test.mjs):
 * - ₹100,000 at 10% for 1 year, no contributions → ₹110,471.31
 *   (monthly compounding: 100000 × (1 + 0.10/12)^12).
 * - ₹100,000 at 0% with ₹1,000/month for 1 year → ₹112,000.
 */

export type ProjectionInput = {
  /** Starting portfolio value, in ₹. */
  startingValue: number;
  /** Expected annual return, in percent (10 = 10% a year). */
  annualReturnPercent: number;
  /** Monthly contribution, in ₹. */
  monthlyContribution: number;
  /** Horizon, in whole years (1–50). */
  years: number;
};

export type ProjectionYear = {
  year: number;
  /** Base case: the return as entered. */
  base: number;
  /** Best case: return + 3 percentage points. */
  best: number;
  /** Worst case: return − 3 percentage points. */
  worst: number;
};

/** The band around the entered return, in percentage points. */
export const PROJECTION_BAND_PP = 3;

const MAX_YEARS = 50;

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

/** One monthly-compounding run at a fixed annual return (percent). */
function runProjection(
  startingValue: number,
  annualReturnPercent: number,
  monthlyContribution: number,
  months: number,
): number {
  const monthlyRate = annualReturnPercent / 100 / 12;
  let value = startingValue;
  for (let month = 0; month < months; month++) {
    value *= 1 + monthlyRate;
    value += monthlyContribution;
  }
  return round2(value);
}

/**
 * Project the portfolio year by year. Year 0 is the starting value.
 * Throws a RangeError on invalid inputs — the UI validates before
 * calling, so a throw here means a programming error, not user input.
 */
export function projectPortfolio(input: ProjectionInput): ProjectionYear[] {
  const { startingValue, annualReturnPercent, monthlyContribution, years } =
    input;
  if (
    !Number.isFinite(startingValue) ||
    startingValue < 0 ||
    !Number.isFinite(annualReturnPercent) ||
    annualReturnPercent < -90 ||
    annualReturnPercent > 100 ||
    !Number.isFinite(monthlyContribution) ||
    monthlyContribution < 0 ||
    !Number.isInteger(years) ||
    years < 1 ||
    years > MAX_YEARS
  ) {
    throw new RangeError(
      "Projection needs a starting value ≥ 0, an annual return between −90% and 100%, a monthly contribution ≥ 0, and a horizon of 1–50 years.",
    );
  }
  const worstReturn = Math.max(-90, annualReturnPercent - PROJECTION_BAND_PP);
  const series: ProjectionYear[] = [
    {
      year: 0,
      base: round2(startingValue),
      best: round2(startingValue),
      worst: round2(startingValue),
    },
  ];
  for (let year = 1; year <= years; year++) {
    const months = year * 12;
    series.push({
      year,
      base: runProjection(
        startingValue,
        annualReturnPercent,
        monthlyContribution,
        months,
      ),
      best: runProjection(
        startingValue,
        annualReturnPercent + PROJECTION_BAND_PP,
        monthlyContribution,
        months,
      ),
      worst: runProjection(
        startingValue,
        worstReturn,
        monthlyContribution,
        months,
      ),
    });
  }
  return series;
}
