import { BadRequestException } from '@nestjs/common';
import {
  EmergencyFundMonths,
  EmploymentType,
  Prisma,
  RiskTolerance,
} from '@prisma/client';
import { validateTransaction } from '../activity/activity.validation';

/**
 * Sync-payload validation (app sync v1). The phone sends camelCase
 * partial updates — a profile it may omit budgetSplit/displayName/
 * riskTolerance/alreadyInvesting/emergencyFundMonths (TEAM-SYNC-PLAN
 * Q1/Q2) — so this validator only checks the fields that are present
 * and leaves everything else untouched. Where a rule exists in
 * validateProfile / validateTransaction it is reused verbatim
 * (same message, same limits); the profile rules are re-implemented
 * here in camelCase because validateProfile requires a complete
 * profile (goals, all amounts) and rejects partial saves.
 *
 * The app's budgetSplit is needs/wants/savings (3 keys), NOT the
 * web's 12-category split: fixed expenses = income x needs,
 * variable expenses = income x wants, savings target = income x
 * savings. The 3-key split is never written into the stored
 * budget_split column (a later web save that omits its split would
 * inherit it and validateProfile would reject the 3-key shape) —
 * only the three derived amounts are stored.
 */

export interface SyncBudgetSplit {
  needs: number;
  wants: number;
  savings: number;
}

export interface ValidatedSyncProfile {
  /** Prisma update data: only the fields the phone actually sent. */
  data: Record<string, unknown>;
  /** Display name goes on the owner User row, not the profile. */
  displayName?: string;
  /** The split the response should echo (sent split, or null). */
  budgetSplit: SyncBudgetSplit | null;
}

export interface ValidatedSyncTransaction {
  clientId: string;
  name: string;
  amount: string;
  date: Date;
  category: string;
}

export interface ValidatedSyncPayload {
  baseRevision: number;
  deviceId?: string;
  /** Raw profile object — validated in the service against the stored
   * profile (the split derivation needs the existing amounts). */
  rawProfile?: unknown;
  upsertedTransactions: ValidatedSyncTransaction[];
  deletedTransactionIds: string[];
}

const MAX_SYNC_RECORDS = 500;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(errors: Record<string, string>): never {
  throw new BadRequestException({
    message: 'Please correct the highlighted fields.',
    errors,
  });
}

function amountValue(
  value: unknown,
  path: string,
  errors: Record<string, string>,
): Prisma.Decimal | null | undefined {
  // Absent (undefined) leaves the stored value untouched; an
  // explicit null/'' clears a nullable amount. Anything else must
  // match the amount shape validateProfile enforces.
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (
    (typeof value !== 'string' && typeof value !== 'number') ||
    !/^\d{1,10}(\.\d{1,2})?$/.test(String(value))
  ) {
    errors[path] =
      'Enter an amount from 0 to 9,999,999,999.99 with at most two decimal places.';
    return undefined;
  }
  return new Prisma.Decimal(value);
}

/**
 * Largest-remainder paise split of incomeCents by percentage —
 * the same allocation validateProfile uses for the 12-category
 * split, so income x split always sums back to exactly the income.
 */
export function deriveBudgetAmounts(
  incomeCents: number,
  split: SyncBudgetSplit,
): {
  fixed_expenses: Prisma.Decimal;
  variable_expenses: Prisma.Decimal;
  monthly_savings_target: Prisma.Decimal;
} {
  const buckets = [
    { pct: split.needs, index: 0 },
    { pct: split.wants, index: 1 },
    { pct: split.savings, index: 2 },
  ].map((bucket) => ({
    ...bucket,
    cents: Math.floor((incomeCents * bucket.pct) / 100),
    remainder: (incomeCents * bucket.pct) % 100,
  }));
  const remainder =
    incomeCents - buckets.reduce((sum, bucket) => sum + bucket.cents, 0);
  const ranked = [...buckets].sort(
    (a, b) => b.remainder - a.remainder || a.index - b.index,
  );
  for (let index = 0; index < remainder; index++) ranked[index].cents++;
  const cents = Object.fromEntries(
    buckets.map((bucket) => [bucket.index, bucket.cents]),
  );
  return {
    fixed_expenses: new Prisma.Decimal(cents[0]).div(100),
    variable_expenses: new Prisma.Decimal(cents[1]).div(100),
    monthly_savings_target: new Prisma.Decimal(cents[2]).div(100),
  };
}

/**
 * Rebuild the needs/wants/savings split from the three stored
 * amounts, as their ratio (largest remainder, sums to 100). Returns
 * null when nothing is allocated — a null split is honest "unknown",
 * never an invented 50/30/20.
 */
export function budgetSplitFromAmounts(
  fixed: Prisma.Decimal | number | string,
  variable: Prisma.Decimal | number | string,
  savings: Prisma.Decimal | number | string,
): SyncBudgetSplit | null {
  const cents = [fixed, variable, savings].map((value) =>
    Math.round(Number(value) * 100),
  );
  const total = cents.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return null;
  const buckets = cents.map((value, index) => ({
    index,
    pct: Math.floor((value * 100) / total),
    remainder: (value * 100) % total,
  }));
  const remainder =
    100 - buckets.reduce((sum, bucket) => sum + bucket.pct, 0);
  const ranked = [...buckets].sort(
    (a, b) => b.remainder - a.remainder || a.index - b.index,
  );
  for (let index = 0; index < remainder; index++) ranked[index].pct++;
  return {
    needs: buckets[0].pct,
    wants: buckets[1].pct,
    savings: buckets[2].pct,
  };
}

function validateBudgetSplit(
  value: unknown,
  errors: Record<string, string>,
): SyncBudgetSplit | null {
  if (value === undefined) return null;
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  const keys = ['needs', 'wants', 'savings'];
  if (
    !raw ||
    Object.keys(raw).length !== keys.length ||
    keys.some(
      (key) =>
        !Object.hasOwn(raw, key) ||
        typeof raw[key] !== 'number' ||
        !Number.isInteger(raw[key]) ||
        Number(raw[key]) < 0 ||
        Number(raw[key]) > 100,
    ) ||
    keys.reduce((sum, key) => sum + Number(raw[key]), 0) !== 100
  ) {
    errors.budgetSplit =
      'Assign a whole percentage to every category, adding up to exactly 100%.';
    return null;
  }
  return {
    needs: raw.needs as number,
    wants: raw.wants as number,
    savings: raw.savings as number,
  };
}

export function validateSyncProfile(
  input: unknown,
  existing: {
    monthly_income?: Prisma.Decimal | null;
    other_monthly_income?: Prisma.Decimal | null;
    fixed_expenses?: Prisma.Decimal | null;
    variable_expenses?: Prisma.Decimal | null;
    monthly_savings_target?: Prisma.Decimal | null;
  } | null,
): ValidatedSyncProfile {
  const errors: Record<string, string> = {};
  const body =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  for (const key of Object.keys(body)) {
    if (
      ![
        'displayName',
        'monthlyIncome',
        'otherMonthlyIncome',
        'budgetSplit',
        'employmentType',
        'riskTolerance',
        'alreadyInvesting',
        'emergencyFundMonths',
        'payday',
        'updatedAt',
      ].includes(key)
    )
      errors[key] = 'This field is not accepted.';
  }

  let displayName: string | undefined;
  if (body.displayName !== undefined) {
    displayName =
      typeof body.displayName === 'string' ? body.displayName.trim() : '';
    if (!displayName || displayName.length > 80)
      errors.displayName = 'Enter a display name of 1 to 80 characters.';
  }

  let payday: number | undefined;
  if (body.payday !== undefined) {
    if (
      typeof body.payday !== 'number' ||
      !Number.isInteger(body.payday) ||
      body.payday < 1 ||
      body.payday > 31
    )
      errors.payday = 'Choose a payday between 1 and 31.';
    else payday = body.payday;
  }

  // The app sends "moderate"; the server enum is low/medium/high.
  let riskTolerance: RiskTolerance | null | undefined;
  if (body.riskTolerance !== undefined) {
    if (
      body.riskTolerance === null ||
      body.riskTolerance === '' ||
      body.riskTolerance === 'moderate'
    ) {
      riskTolerance =
        body.riskTolerance === 'moderate' ? RiskTolerance.medium : null;
    } else if (
      typeof body.riskTolerance === 'string' &&
      Object.hasOwn(RiskTolerance, body.riskTolerance)
    ) {
      riskTolerance = body.riskTolerance as RiskTolerance;
    } else {
      errors.riskTolerance = 'Choose a valid option.';
    }
  }

  let employmentType: EmploymentType | null | undefined;
  if (body.employmentType !== undefined) {
    if (
      body.employmentType === null ||
      body.employmentType === '' ||
      body.employmentType === 'self-employed'
    ) {
      employmentType =
        body.employmentType === 'self-employed'
          ? EmploymentType.self_employed
          : null;
    } else if (
      typeof body.employmentType === 'string' &&
      Object.hasOwn(EmploymentType, body.employmentType)
    ) {
      employmentType = body.employmentType as EmploymentType;
    } else {
      errors.employmentType = 'Choose a valid option.';
    }
  }

  let emergencyFundMonths: EmergencyFundMonths | null | undefined;
  if (body.emergencyFundMonths !== undefined) {
    const mapping: Record<string, EmergencyFundMonths> = {
      '0': EmergencyFundMonths.zero,
      '1-3': EmergencyFundMonths.one_to_three,
      '3-6': EmergencyFundMonths.three_to_six,
      '6+': EmergencyFundMonths.six_plus,
    };
    if (
      body.emergencyFundMonths === null ||
      body.emergencyFundMonths === ''
    ) {
      emergencyFundMonths = null;
    } else if (
      typeof body.emergencyFundMonths === 'string' &&
      Object.hasOwn(mapping, body.emergencyFundMonths)
    ) {
      emergencyFundMonths = mapping[body.emergencyFundMonths];
    } else {
      errors.emergencyFundMonths = 'Choose a valid option.';
    }
  }

  let alreadyInvesting: boolean | undefined;
  if (body.alreadyInvesting !== undefined) {
    if (typeof body.alreadyInvesting !== 'boolean')
      errors.alreadyInvesting = 'Choose whether you already invest.';
    else alreadyInvesting = body.alreadyInvesting;
  }

  const monthlyIncome = amountValue(body.monthlyIncome, 'monthlyIncome', errors);
  if (body.monthlyIncome === null)
    errors.monthlyIncome =
      'Enter an amount from 0 to 9,999,999,999.99 with at most two decimal places.';
  const otherMonthlyIncome = amountValue(
    body.otherMonthlyIncome,
    'otherMonthlyIncome',
    errors,
  );
  const budgetSplit = validateBudgetSplit(body.budgetSplit, errors);

  // Effective income for the split derivation: the incoming value, or
  // the stored one when the phone only sends a split.
  const effectiveIncome = monthlyIncome ?? existing?.monthly_income ?? null;
  let derived: ReturnType<typeof deriveBudgetAmounts> | null = null;
  if (budgetSplit) {
    if (!effectiveIncome || effectiveIncome.lessThanOrEqualTo(0)) {
      errors.monthlyIncome = 'Enter a monthly income greater than ₹0.';
    } else {
      derived = deriveBudgetAmounts(
        effectiveIncome.times(100).toNumber(),
        budgetSplit,
      );
    }
  }

  // Cross-field budget check (same messages as validateProfile),
  // against the effective amounts: derived when a split was sent,
  // otherwise the stored ones.
  const fixed = derived?.fixed_expenses ?? existing?.fixed_expenses ?? null;
  const variable =
    derived?.variable_expenses ?? existing?.variable_expenses ?? null;
  const savings =
    derived?.monthly_savings_target ??
    existing?.monthly_savings_target ??
    null;
  const income = monthlyIncome ?? existing?.monthly_income ?? null;
  const other = otherMonthlyIncome ?? existing?.other_monthly_income ?? null;
  if (income && fixed && variable) {
    const total = income.plus(other ?? 0);
    const expenses = fixed.plus(variable);
    if (expenses.greaterThan(total))
      errors.variable_expenses =
        'Fixed and variable expenses cannot exceed total monthly income.';
    if (savings && expenses.plus(savings).greaterThan(total))
      errors.monthly_savings_target =
        'Expenses and savings target together cannot exceed total monthly income.';
  }

  if (Object.keys(errors).length) fail(errors);

  // Omitted (undefined) leaves the stored value untouched; an
  // explicit null clears it — Prisma ignores undefined and writes
  // null, so the distinction must survive this object.
  const data: Record<string, unknown> = {
    ...(payday !== undefined ? { payday } : {}),
    ...(riskTolerance !== undefined ? { risk_tolerance: riskTolerance } : {}),
    ...(employmentType !== undefined
      ? { employment_type: employmentType }
      : {}),
    ...(emergencyFundMonths !== undefined
      ? { emergency_fund_months: emergencyFundMonths }
      : {}),
    ...(alreadyInvesting !== undefined
      ? { already_investing: alreadyInvesting }
      : {}),
    ...(monthlyIncome !== undefined
      ? { monthly_income: monthlyIncome }
      : {}),
    ...(otherMonthlyIncome !== undefined
      ? { other_monthly_income: otherMonthlyIncome }
      : {}),
    ...(derived ? { ...derived } : {}),
  };
  return { data, displayName, budgetSplit };
}

function validateSyncTransaction(
  raw: unknown,
  index: number,
): ValidatedSyncTransaction {
  const prefix = `upsertedTransactions.${index}`;
  const body =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  if (typeof body.clientId !== 'string' || !UUID_RE.test(body.clientId)) {
    throw new BadRequestException({
      message: 'Please correct the highlighted fields.',
      errors: { [`${prefix}.clientId`]: 'Send a valid transaction ID.' },
    });
  }
  try {
    const validated = validateTransaction(body);
    return {
      clientId: body.clientId,
      name: validated.name,
      amount: validated.amount,
      date: validated.date,
      category: validated.category,
    };
  } catch (error) {
    if (error instanceof BadRequestException) {
      // NestJS wraps a string throw into an object body
      // ({ message, error, statusCode }), so getResponse() is never a
      // string — the specific message lives on error.message.
      const message =
        typeof error.message === 'string' && error.message
          ? error.message
          : 'Enter a valid transaction.';
      throw new BadRequestException({
        message: 'Please correct the highlighted fields.',
        errors: { [prefix]: message as string },
      });
    }
    throw error;
  }
}

export function validateSyncPayload(input: unknown): ValidatedSyncPayload {
  const errors: Record<string, string> = {};
  const body =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  if (typeof body.baseRevision !== 'number' || !Number.isInteger(body.baseRevision) || body.baseRevision < 0) {
    errors.baseRevision = 'Send a valid revision.';
  }
  if (
    body.deviceId !== undefined &&
    (typeof body.deviceId !== 'string' || !body.deviceId.trim())
  ) {
    errors.deviceId = 'Send a valid device ID.';
  }
  if (
    body.profile !== undefined &&
    body.profile !== null &&
    (typeof body.profile !== 'object' || Array.isArray(body.profile))
  ) {
    errors.profile = 'Send a valid profile.';
  }
  if (
    body.upsertedTransactions !== undefined &&
    !Array.isArray(body.upsertedTransactions)
  ) {
    errors.upsertedTransactions = 'Send a list of transactions.';
  } else if (
    Array.isArray(body.upsertedTransactions) &&
    body.upsertedTransactions.length > MAX_SYNC_RECORDS
  ) {
    errors.upsertedTransactions = 'Send at most 500 transactions per sync.';
  }
  if (
    body.deletedTransactionIds !== undefined &&
    !Array.isArray(body.deletedTransactionIds)
  ) {
    errors.deletedTransactionIds = 'Send a list of transaction IDs.';
  } else if (
    Array.isArray(body.deletedTransactionIds) &&
    body.deletedTransactionIds.length > MAX_SYNC_RECORDS
  ) {
    errors.deletedTransactionIds = 'Send at most 500 deletions per sync.';
  }
  if (Object.keys(errors).length) fail(errors);

  const deletedTransactionIds: string[] = [];
  for (const [index, entry] of (
    (body.deletedTransactionIds ?? []) as unknown[]
  ).entries()) {
    if (typeof entry !== 'string' || !UUID_RE.test(entry)) {
      throw new BadRequestException({
        message: 'Please correct the highlighted fields.',
        errors: {
          [`deletedTransactionIds.${index}`]: 'Send a valid transaction ID.',
        },
      });
    }
    deletedTransactionIds.push(entry);
  }

  const upsertedTransactions = (
    (body.upsertedTransactions ?? []) as unknown[]
  ).map((entry, index) => validateSyncTransaction(entry, index));

  return {
    baseRevision: body.baseRevision as number,
    deviceId:
      typeof body.deviceId === 'string' ? body.deviceId : undefined,
    rawProfile:
      body.profile === null || body.profile === undefined
        ? undefined
        : body.profile,
    upsertedTransactions,
    deletedTransactionIds,
  };
}
