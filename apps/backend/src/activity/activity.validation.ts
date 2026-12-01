import { BadRequestException } from '@nestjs/common';

/**
 * The canonical transaction categories: the twelve setup labels
 * (apps/web/lib/onboarding.ts) plus Income for money coming in.
 * Transaction entry offers exactly this list.
 */
const categories = new Set([
  'Income',
  'Food & Dining',
  'Groceries',
  'Transport',
  'Shopping',
  'Bills & Utilities',
  'Rent',
  'Health',
  'Entertainment',
  'Travel',
  'Education',
  'Investments',
  'Others',
]);

const incomeCategories = new Set([
  'Income',
  'Salary',
  'Freelancing',
  'Business',
  'Investment income',
  'Other income',
]);

/**
 * Labels saved before the categories were unified (November 2026).
 * They are still accepted and mapped to their canonical label, so
 * records saved under the old names keep working.
 */
const LEGACY_CATEGORIES: Record<string, string> = {
  Housing: 'Rent',
  Transportation: 'Transport',
  Utilities: 'Bills & Utilities',
  Other: 'Others',
};

/** Map a saved or submitted category label to its canonical form. */
export function normalizeCategory(category: string): string {
  return Object.hasOwn(LEGACY_CATEGORIES, category)
    ? LEGACY_CATEGORIES[category]
    : category;
}

function record(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('Send a valid record.');
  }
  return input as Record<string, unknown>;
}

function name(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) {
    throw new BadRequestException('Enter a name between 1 and 80 characters.');
  }
  return value.trim();
}

function amount(value: unknown, signed = false, allowZero = false) {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    !/^-?\d+(\.\d{1,2})?$/.test(String(value)) ||
    !Number.isFinite(Number(value)) ||
    Math.abs(Number(value)) > 100000000 ||
    (signed
      ? Number(value) === 0
      : allowZero
        ? Number(value) < 0
        : Number(value) <= 0)
  ) {
    throw new BadRequestException(
      'Enter a valid amount with at most two decimal places.',
    );
  }
  return Number(value).toFixed(2);
}

/**
 * DATE CONVENTION (B35/B39/B41): all bill/profile dates are UTC
 * date-only values ("YYYY-MM-DD", midnight UTC). The server's "today"
 * is the UTC calendar date, never a local date: mixing toISOString()
 * (UTC) with local-day arithmetic shifts dates by a day between
 * 00:00–05:30 IST. A client may send its local date, which can be up
 * to one day ahead of the server UTC date around midnight IST, so
 * dates up to today + 1 day are accepted as the caller's today; any
 * date further in the future is rejected.
 */
function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function maxAcceptedDateKey(): string {
  const max = new Date(`${todayUtcKey()}T00:00:00.000Z`);
  max.setUTCDate(max.getUTCDate() + 1);
  return max.toISOString().slice(0, 10);
}

function date(value: unknown, options: { allowFuture?: boolean } = {}) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException('Enter a valid date.');
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value ||
    value < '1900-01-01' ||
    value > '9999-12-31'
  ) {
    throw new BadRequestException('Enter a valid date.');
  }
  // B41: a record dated after today would land in a future month's
  // spending/balance, so it is rejected (one day of grace for the
  // caller's local date, see the convention above). Bill due dates
  // are exempt — they may legitimately be in the future.
  if (!options.allowFuture && value > maxAcceptedDateKey()) {
    throw new BadRequestException('Enter a date no later than today.');
  }
  return parsed;
}

export function validateBill(input: unknown) {
  const body = record(input);
  if (typeof body.autoPay !== 'boolean') {
    throw new BadRequestException('Choose whether this bill uses auto-pay.');
  }
  // Monthly is the only recurrence today; anything else is rejected
  // rather than stored, so a typo can never create a bill that never
  // recurs. Absent or null means a one-off bill.
  const recurrence = body.recurrence;
  if (
    recurrence !== undefined &&
    recurrence !== null &&
    recurrence !== 'monthly'
  ) {
    throw new BadRequestException('Choose whether this bill repeats monthly.');
  }
  return {
    name: name(body.name),
    amount: amount(body.amount),
    // B41: a bill due date may legitimately be in the future.
    due_date: date(body.dueDate, { allowFuture: true }),
    auto_pay: body.autoPay,
    recurrence: recurrence === 'monthly' ? 'monthly' : null,
  };
}

/**
 * The auto-pay run takes the caller's local date ("today"): a bill is
 * due by the user's calendar, not the server's UTC clock. When the
 * date is missing it defaults to the server's current UTC date.
 *
 * B35: `today` is clamped server-side and never trusted blindly. A
 * date up to one day ahead of the server UTC date is the caller's
 * local date around midnight IST, so it is clamped back to the server
 * date; anything further ahead (e.g. 9999-12-31) is rejected, so one
 * forged request can never mass-pay every future bill. Past dates are
 * accepted as sent — they can only pay bills already due by then.
 */
export function validateAutoPayRun(input: unknown) {
  const now = new Date();
  const fallback = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  if (input === undefined || input === null || input === '')
    return { today: fallback };
  const body = record(input);
  if (body.today === undefined || body.today === null)
    return { today: fallback };
  const today = date(body.today, { allowFuture: true });
  if (today.toISOString().slice(0, 10) > maxAcceptedDateKey()) {
    throw new BadRequestException(
      'Enter an auto-pay date no later than today.',
    );
  }
  return { today: today > fallback ? fallback : today };
}

export function validateGoalContribution(input: unknown) {
  const body = record(input);
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (
    body.note !== undefined &&
    (typeof body.note !== 'string' || note.length > 140)
  )
    throw new BadRequestException('Keep the note to 140 characters or fewer.');
  return {
    amount: amount(body.amount),
    date: date(body.date),
    note: note || null,
  };
}

export function validateBillPayment(input: unknown) {
  const body = record(input);
  return {
    amount: amount(body.amount),
    paid_date: date(body.paidDate),
  };
}

/** Debt names allow 100 characters (loans carry longer names than bills). */
function debtName(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) {
    throw new BadRequestException('Enter a name between 1 and 100 characters.');
  }
  return value.trim();
}

function optionalText(value: unknown, maxLength: number, label: string) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string')
    throw new BadRequestException(`${label} must be text.`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength)
    throw new BadRequestException(
      `Keep ${label.toLowerCase()} to ${maxLength} characters or fewer.`,
    );
  return trimmed;
}

function optionalAmount(value: unknown) {
  if (value === undefined || value === null) return null;
  return amount(value);
}

/**
 * An annual interest rate in percent (0–100, at most two decimals).
 * Absent or null means the debt carries no recorded rate (for example
 * a zero-interest family loan) — never a default 0, which would read
 * as a verified interest-free loan.
 */
function interestRateApr(value: unknown) {
  if (value === undefined || value === null) return null;
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    !/^\d+(\.\d{1,2})?$/.test(String(value)) ||
    !Number.isFinite(Number(value)) ||
    Number(value) < 0 ||
    Number(value) > 100
  ) {
    throw new BadRequestException(
      'Enter an interest rate between 0 and 100 percent.',
    );
  }
  return Number(value).toFixed(2);
}

function dueDay(value: unknown) {
  if (value === undefined || value === null) return null;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 31
  ) {
    throw new BadRequestException('Enter a due day between 1 and 31.');
  }
  return value;
}

/**
 * A debt (loan / credit balance). The remaining amount is optional
 * on create — a new loan starts owing its full total — and optional
 * on update, where an omitted value keeps what is stored. When both
 * amounts are given, the remaining amount can never exceed the total:
 * a debt cannot owe more than it was.
 * The status is never accepted from the client: the service derives
 * it from the remaining amount (zero means paid off).
 */
export function validateDebt(input: unknown) {
  const body = record(input);
  const totalAmount = amount(body.totalAmount);
  // Zero is allowed here: a fully paid-off debt owes nothing, and a
  // new debt recorded as already paid off starts at zero remaining.
  const remainingAmount =
    body.remainingAmount === undefined || body.remainingAmount === null
      ? null
      : amount(body.remainingAmount, false, true);
  if (
    remainingAmount !== null &&
    Math.round(Number(remainingAmount) * 100) >
      Math.round(Number(totalAmount) * 100)
  ) {
    throw new BadRequestException(
      'The remaining amount cannot be more than the total amount.',
    );
  }
  return {
    name: debtName(body.name),
    lender: optionalText(body.lender, 100, 'Lender'),
    total_amount: totalAmount,
    remaining_amount: remainingAmount,
    interest_rate_apr: interestRateApr(body.interestRateApr),
    emi_amount: optionalAmount(body.emiAmount),
    due_day: dueDay(body.dueDay),
  };
}

/** A payment against a debt: same shape as a bill payment. */
export function validateDebtPayment(input: unknown) {
  return validateBillPayment(input);
}

export function validateTransaction(input: unknown) {
  const body = record(input);
  if (typeof body.category !== 'string') {
    throw new BadRequestException('Choose a valid category.');
  }
  // Older records carry legacy labels; they map to the canonical label
  // on the way in, so an edit never fails on a saved category.
  const rawCategory = body.category.trim().replace(/ +/g, ' ');
  const normalized = normalizeCategory(rawCategory);
  const category =
    [...categories, ...incomeCategories].find(
      (label) => label.toLowerCase() === normalized.toLowerCase(),
    ) ?? normalized;
  const isIncome = incomeCategories.has(category);
  const custom =
    body.customCategory === true &&
    /^[\p{L}\p{N}][\p{L}\p{N} &'’()./-]{0,39}$/u.test(category);
  if (!categories.has(category) && !isIncome && !custom) {
    throw new BadRequestException('Choose a valid category.');
  }
  const amountValue = amount(body.amount, true);
  // B40: sign and category are reconciled cross-field — Income is
  // money in (amount > 0), every other category is money out
  // (amount < 0). Downstream (budgets, AI tools, readiness) filters
  // purely on sign, so a positive "Food & Dining" entry would
  // otherwise be silently counted as income.
  if (isIncome ? Number(amountValue) <= 0 : Number(amountValue) >= 0) {
    throw new BadRequestException(
      isIncome
        ? 'Income must be a positive amount.'
        : 'Spending must be a negative amount.',
    );
  }
  return {
    name: name(body.name),
    amount: amountValue,
    date: date(body.date),
    category,
  };
}
