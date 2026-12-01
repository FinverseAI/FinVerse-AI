/**
 * Debt shapes shared by the dashboard debt card and the market
 * overview debt snapshot. Both cards fetch the same two endpoints
 * the /debts page uses:
 *
 * - GET /api/debts returns `{ debts: [...] }` (a bare array is also
 *   accepted, matching the /api/bills shape the dashboard already
 *   consumes).
 * - GET /api/debts/summary returns
 *   `{ totalRemaining, totalMonthlyEmi, payoffProgress }`.
 *
 * Amounts may arrive as numbers or as decimal strings (the backend
 * serialises Prisma decimals as strings, the way goals do), so every
 * numeric field is coerced here. `payoffProgress` is normalised to a
 * 0–100 percent: a 0–1 value is read as a fraction (0.62 → 62%),
 * anything larger is already a percent. When the summary endpoint is
 * unavailable the summary is derived from the debt list instead, so
 * a missing summary never blanks the whole card.
 */

/** One debt, as GET /api/debts serves it. */
export type Debt = {
  id: string;
  name: string;
  lender: string;
  totalAmount: number;
  remainingAmount: number;
  interestRateApr: number | null;
  emiAmount: number;
  dueDay: number;
  status: string;
};

/** GET /api/debts/summary, normalised to percents. */
export type DebtSummary = {
  totalRemaining: number;
  totalMonthlyEmi: number;
  /** Percent of the original debt already paid off, 0–100. */
  payoffProgress: number;
};

function toNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** A debt is still being paid off (a fully-paid or closed debt is done). */
export function isActiveDebt(debt: Debt): boolean {
  const status = debt.status.trim().toLowerCase();
  if (status === "paid" || status === "closed" || status === "settled")
    return false;
  return debt.remainingAmount > 0;
}

/** Parse one debt record; null when the record has no usable name. */
export function parseDebt(value: unknown): Debt | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (!name) return null;
  return {
    id:
      typeof record.id === "string" && record.id
        ? record.id
        : `${name}::${typeof record.lender === "string" ? record.lender : ""}`,
    name,
    lender: typeof record.lender === "string" ? record.lender : "",
    totalAmount: toNumber(record.totalAmount),
    remainingAmount: toNumber(record.remainingAmount),
    interestRateApr: toNullableNumber(record.interestRateApr),
    emiAmount: toNumber(record.emiAmount),
    dueDay: toNumber(record.dueDay),
    status: typeof record.status === "string" ? record.status : "active",
  };
}

/**
 * Parse the GET /api/debts body: `{ debts: [...] }` or a bare array.
 * Anything else is an unexpected response, not an empty list.
 */
export function parseDebtsResponse(data: unknown): Debt[] | null {
  let list: unknown[] | null = null;
  if (Array.isArray(data)) {
    list = data;
  } else if (typeof data === "object" && data !== null) {
    const debts = (data as Record<string, unknown>).debts;
    if (Array.isArray(debts)) list = debts;
  }
  if (list === null) return null;
  return list
    .map((item) => parseDebt(item))
    .filter((debt): debt is Debt => debt !== null);
}

/** Normalise a payoff-progress value to a 0–100 percent. */
export function normalizePayoffProgress(value: unknown): number {
  const parsed = toNumber(value, Number.NaN);
  if (!Number.isFinite(parsed)) return 0;
  const percent = parsed > 0 && parsed <= 1 ? parsed * 100 : parsed;
  return Math.min(100, Math.max(0, percent));
}

/** Parse the GET /api/debts/summary body; null when it is unusable. */
export function parseDebtSummaryResponse(data: unknown): DebtSummary | null {
  if (typeof data !== "object" || data === null) return null;
  const record = data as Record<string, unknown>;
  if (
    record.totalRemaining === undefined &&
    record.totalMonthlyEmi === undefined &&
    record.payoffProgress === undefined
  ) {
    return null;
  }
  return {
    totalRemaining: toNumber(record.totalRemaining),
    totalMonthlyEmi: toNumber(record.totalMonthlyEmi),
    payoffProgress: normalizePayoffProgress(record.payoffProgress),
  };
}

/**
 * Derive the summary from the debt list: what is still owed, the
 * monthly EMI across active debts, and the share of the original
 * borrowing already paid off.
 */
export function deriveDebtSummary(debts: Debt[]): DebtSummary {
  const active = debts.filter(isActiveDebt);
  const totalRemaining = active.reduce(
    (sum, debt) => sum + Math.max(0, debt.remainingAmount),
    0,
  );
  const totalMonthlyEmi = active.reduce(
    (sum, debt) => sum + Math.max(0, debt.emiAmount),
    0,
  );
  // Active debts only, matching the backend summary: a paid-off debt
  // must not inflate the original-borrowing denominator, or the
  // payoff % would jump whenever the summary endpoint falls back
  // to this derivation.
  const totalBorrowed = active.reduce(
    (sum, debt) => sum + Math.max(0, debt.totalAmount),
    0,
  );
  const totalPaid = Math.max(0, totalBorrowed - totalRemaining);
  const payoffProgress =
    totalBorrowed > 0 ? (totalPaid / totalBorrowed) * 100 : 0;
  return { totalRemaining, totalMonthlyEmi, payoffProgress };
}

/** The largest active debts first, for the dashboard card's top list. */
export function topDebts(debts: Debt[], count = 3): Debt[] {
  return [...debts.filter(isActiveDebt)]
    .sort((a, b) => b.remainingAmount - a.remainingAmount)
    .slice(0, count);
}
