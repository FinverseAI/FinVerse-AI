import { BadRequestException } from '@nestjs/common';
import {
  EmploymentType,
  EmergencyFundMonths,
  GoalPriority,
  InvestmentExperience,
  Prisma,
  RiskTolerance,
} from '@prisma/client';

const budgetCategoryIds = [
  'food',
  'groceries',
  'transport',
  'shopping',
  'bills',
  'rent',
  'health',
  'entertainment',
  'travel',
  'education',
  'investments',
  'others',
];

export function validateProfile(
  body: unknown,
  existingGoalDates: ReadonlyMap<string, string> = new Map(),
) {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const errors: Record<string, string> = {};
  const input =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const allowed = new Set([
    'employment_type',
    'monthly_income',
    'other_monthly_income',
    'fixed_expenses',
    'variable_expenses',
    'existing_debt_total',
    'current_savings',
    'monthly_savings_target',
    'investment_experience',
    'risk_tolerance',
    'already_investing',
    'invested_amount',
    'emergency_fund_months',
    'goals',
    'display_name',
    'payday',
    'budget_split',
    // Bank-account fields (missing-functionality audit, 4 Dec 2026):
    // identification only — no bank connection, no validation against
    // any bank. masked_account_number is NOT accepted here: the server
    // derives it from account_number (last 4 digits) so a client can
    // never forge the display form.
    'bank_name',
    'account_number',
    'ifsc',
    'upi_id',
  ]);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) errors[key] = 'This field is not accepted.';
  }

  function amount(
    source: Record<string, unknown>,
    key: string,
    optional = false,
    path = key,
  ): Prisma.Decimal | null {
    const value = source[key];
    if (optional && (value === null || value === undefined || value === ''))
      return null;
    if (
      (typeof value !== 'string' && typeof value !== 'number') ||
      !/^\d{1,10}(\.\d{1,2})?$/.test(String(value))
    ) {
      errors[path] =
        'Enter an amount from 0 to 9,999,999,999.99 with at most two decimal places.';
      return null;
    }
    return new Prisma.Decimal(value);
  }

  // B47: an enum question that was not asked has no honest answer.
  // Absent/null/empty stores as NULL ("unknown") instead of forcing
  // the client to assert a false value; a present-but-invalid value
  // is still an error. The first value is only a fallback so the
  // remaining fields can still be validated and reported together.
  function choice<T extends string>(
    key: string,
    choices: Record<string, T>,
  ): T | null {
    const value = input[key];
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || !Object.hasOwn(choices, value)) {
      errors[key] = 'Choose a valid option.';
      return null;
    }
    return choices[value];
  }

  let displayName: string | undefined;
  if (input.display_name !== undefined) {
    displayName =
      typeof input.display_name === 'string' ? input.display_name.trim() : '';
    if (!displayName || displayName.length > 80)
      errors.display_name = 'Enter a display name of 1 to 80 characters.';
  }
  let payday: number | undefined;
  if (input.payday !== undefined) {
    if (
      typeof input.payday !== 'number' ||
      !Number.isInteger(input.payday) ||
      input.payday < 1 ||
      input.payday > 31
    )
      errors.payday = 'Choose a payday between 1 and 31.';
    else payday = input.payday;
  }
  let budgetSplit: Record<string, number> | undefined;
  if (input.budget_split !== undefined) {
    const raw = input.budget_split;
    if (
      !raw ||
      typeof raw !== 'object' ||
      Array.isArray(raw) ||
      Object.keys(raw).length !== budgetCategoryIds.length ||
      budgetCategoryIds.some(
        (key) =>
          !Object.hasOwn(raw, key) ||
          typeof (raw as Record<string, unknown>)[key] !== 'number' ||
          !Number.isInteger((raw as Record<string, unknown>)[key]) ||
          Number((raw as Record<string, unknown>)[key]) < 0 ||
          Number((raw as Record<string, unknown>)[key]) > 100,
      ) ||
      Object.values(raw).reduce(
        (sum: number, value) => sum + Number(value),
        0,
      ) !== 100
    ) {
      errors.budget_split =
        'Assign a whole percentage to every category, adding up to exactly 100%.';
    } else budgetSplit = raw as Record<string, number>;
  }

  // Bank-account fields (missing-functionality audit, 4 Dec 2026):
  // identification only. Format checks only — an IFSC is 4 letters +
  // 0 + 6 alphanumerics and a UPI ID is handle@bank by construction;
  // nothing here contacts or validates against any bank. An empty
  // string clears the field; an omitted field leaves it untouched.
  function optionalText(
    key: string,
    maxLength: number,
  ): string | null | undefined {
    const value = input[key];
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    if (typeof value !== 'string' || value.trim() === '') {
      errors[key] = 'Enter text, or leave this field empty.';
      return undefined;
    }
    if (value.trim().length > maxLength) {
      errors[key] = `Enter at most ${maxLength} characters.`;
      return undefined;
    }
    return value.trim();
  }
  const bankName = optionalText('bank_name', 100);
  const accountNumber = optionalText('account_number', 34);
  let maskedAccountNumber: string | null | undefined;
  if (accountNumber) {
    const digits = accountNumber.replace(/\D/g, '');
    if (digits.length < 4) {
      errors.account_number = 'Enter an account number with at least 4 digits.';
    } else {
      maskedAccountNumber = `•••• ${digits.slice(-4)}`;
    }
  } else if (accountNumber === null) {
    maskedAccountNumber = null;
  }
  const ifsc = optionalText('ifsc', 11);
  if (ifsc && !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(ifsc)) {
    errors.ifsc = 'Enter a valid IFSC, e.g. SBIN0001234.';
  }
  const upiId = optionalText('upi_id', 100);
  if (upiId && !/^[\w.-]{2,}@[A-Za-z]{2,}$/.test(upiId)) {
    errors.upi_id = 'Enter a valid UPI ID, e.g. name@okhdfcbank.';
  }

  // Omitted (undefined) leaves the stored value untouched; an
  // explicit null clears it — Prisma ignores undefined and writes
  // null, so the distinction must survive this object.
  const profile = {
    payday,
    budget_split: budgetSplit,
    bank_name: bankName,
    account_number: accountNumber,
    masked_account_number: maskedAccountNumber,
    ifsc:
      ifsc === undefined
        ? undefined
        : ifsc === null
          ? null
          : ifsc.toUpperCase(),
    upi_id: upiId,
    employment_type: choice('employment_type', {
      salaried: EmploymentType.salaried,
      'self-employed': EmploymentType.self_employed,
      student: EmploymentType.student,
      other: EmploymentType.other,
    }),
    monthly_income: amount(input, 'monthly_income')!,
    other_monthly_income: amount(input, 'other_monthly_income', true),
    fixed_expenses: amount(input, 'fixed_expenses')!,
    variable_expenses: amount(input, 'variable_expenses')!,
    existing_debt_total: amount(input, 'existing_debt_total', true),
    // B47: current_savings is optional — a user who was never asked
    // how much they have saved stores NULL (unknown), not ₹0.
    current_savings: amount(input, 'current_savings', true),
    monthly_savings_target: amount(input, 'monthly_savings_target')!,
    investment_experience: choice(
      'investment_experience',
      InvestmentExperience,
    ),
    risk_tolerance: choice('risk_tolerance', RiskTolerance),
    already_investing: input.already_investing === true,
    invested_amount: amount(input, 'invested_amount', true),
    emergency_fund_months: choice('emergency_fund_months', {
      '0': EmergencyFundMonths.zero,
      '1-3': EmergencyFundMonths.one_to_three,
      '3-6': EmergencyFundMonths.three_to_six,
      '6+': EmergencyFundMonths.six_plus,
    }),
  };
  // B42: when a budget split is present it OWNS the three derived
  // amounts — fixed expenses, variable expenses and the savings
  // target are recomputed from income × split and any submitted
  // values for them are ignored, not stored. This is deliberate
  // (the split is the single source of truth, so the totals can never
  // diverge from the allocation), and the effective split is returned
  // in the save response (profile.budget_split) so the caller can see
  // which split produced the amounts. A save that omits the split
  // inherits the stored one (profile.service.ts).
  if (budgetSplit && profile.monthly_income) {
    const incomeCents = profile.monthly_income.times(100).toNumber();
    const allocations = budgetCategoryIds.map((key, index) => ({
      key,
      index,
      cents: Math.floor((incomeCents * budgetSplit[key]) / 100),
      remainder: (incomeCents * budgetSplit[key]) % 100,
    }));
    const remainder =
      incomeCents - allocations.reduce((sum, item) => sum + item.cents, 0);
    const ranked = [...allocations].sort(
      (a, b) => b.remainder - a.remainder || a.index - b.index,
    );
    for (let index = 0; index < remainder; index++) ranked[index].cents++;
    const amounts = Object.fromEntries(
      allocations.map((item) => [item.key, item.cents]),
    );
    const fixed = amounts.rent + amounts.bills;
    profile.fixed_expenses = new Prisma.Decimal(fixed).div(100);
    profile.monthly_savings_target = new Prisma.Decimal(
      amounts.investments,
    ).div(100);
    profile.variable_expenses = new Prisma.Decimal(
      incomeCents - fixed - amounts.investments,
    ).div(100);
  }
  if (typeof input.already_investing !== 'boolean')
    errors.already_investing = 'Choose whether you already invest.';
  if (!profile.already_investing && profile.invested_amount?.greaterThan(0))
    errors.invested_amount =
      'Select Yes for already investing, or leave this amount empty.';

  if (
    profile.monthly_income &&
    profile.fixed_expenses &&
    profile.variable_expenses &&
    profile.monthly_savings_target
  ) {
    const income = profile.monthly_income.plus(
      profile.other_monthly_income ?? 0,
    );
    const expenses = profile.fixed_expenses.plus(profile.variable_expenses);
    if (expenses.greaterThan(income))
      errors.variable_expenses =
        'Fixed and variable expenses cannot exceed total monthly income.';
    if (expenses.plus(profile.monthly_savings_target).greaterThan(income))
      errors.monthly_savings_target =
        'Expenses and savings target together cannot exceed total monthly income.';
  }

  const rawGoals = Array.isArray(input.goals) ? input.goals : [];
  if (!rawGoals.length || rawGoals.length > 50)
    errors.goals = 'Add between 1 and 50 goals.';
  const goals = rawGoals.slice(0, 50).map((raw: unknown, index: number) => {
    const goal =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : {};
    const prefix = `goals.${index}`;
    for (const key of Object.keys(goal)) {
      if (
        ![
          'id',
          'name',
          'target_amount',
          'target_date',
          'priority',
          'start_date',
        ].includes(key)
      )
        errors[`${prefix}.${key}`] = 'This field is not accepted.';
    }
    // The id is accepted so an existing goal keeps its identity (and its
    // contributions) across profile saves; it is never trusted for
    // creation — the service recreates goals without it when it matches
    // nothing owned by the user.
    const id =
      typeof goal.id === 'string' && goal.id.trim()
        ? goal.id.trim()
        : undefined;
    if (
      goal.id !== undefined &&
      (typeof goal.id !== 'string' || !goal.id.trim() || goal.id.length > 64)
    )
      errors[`${prefix}.id`] =
        'Goal IDs must be text of at most 64 characters.';
    const name = typeof goal.name === 'string' ? goal.name.trim() : '';
    if (!name || name.length > 100)
      errors[`${prefix}.name`] = 'Enter a goal name of 1 to 100 characters.';
    const target = amount(
      goal,
      'target_amount',
      false,
      `${prefix}.target_amount`,
    );
    if (target?.lessThanOrEqualTo(0))
      errors[`${prefix}.target_amount`] =
        'Goal target must be greater than zero.';
    const date =
      typeof goal.target_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(goal.target_date)
        ? new Date(`${goal.target_date}T00:00:00.000Z`)
        : new Date(NaN);
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== goal.target_date ||
      date.getUTCFullYear() < 1900
    ) {
      errors[`${prefix}.target_date`] =
        'Enter a valid target date (YYYY-MM-DD), from year 1900 onwards.';
    } else if (
      typeof goal.target_date === 'string' &&
      goal.target_date <= today &&
      (!id || existingGoalDates.get(id) !== goal.target_date)
    ) {
      errors[`${prefix}.target_date`] = 'Choose a target date in the future.';
    }
    if (
      typeof goal.priority !== 'string' ||
      !Object.hasOwn(GoalPriority, goal.priority)
    )
      errors[`${prefix}.priority`] = 'Choose low, medium, or high priority.';
    // Start of the savings schedule (missing-functionality audit,
    // 4 Dec 2026): optional — a goal created before this field
    // existed has none. When present it must be a real date, no later
    // than today and no later than the target date. Omitted here, the
    // service leaves the stored start date untouched (an update must
    // never silently wipe it); a new goal without one is created with
    // NULL and goalPace() falls back to the old verdict.
    let startDate: Date | undefined;
    if (
      goal.start_date !== undefined &&
      goal.start_date !== null &&
      goal.start_date !== ''
    ) {
      const start =
        typeof goal.start_date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(goal.start_date)
          ? new Date(`${goal.start_date}T00:00:00.000Z`)
          : new Date(NaN);
      if (
        !Number.isFinite(start.getTime()) ||
        start.toISOString().slice(0, 10) !== goal.start_date
      ) {
        errors[`${prefix}.start_date`] =
          'Enter a valid start date (YYYY-MM-DD).';
      } else if (goal.start_date > today) {
        errors[`${prefix}.start_date`] =
          'Choose a start date no later than today.';
      } else if (
        typeof goal.target_date === 'string' &&
        goal.start_date > goal.target_date
      ) {
        errors[`${prefix}.start_date`] =
          'Choose a start date no later than the target date.';
      } else {
        startDate = start;
      }
    }
    return {
      id,
      name,
      target_amount: target!,
      target_date: date,
      priority: goal.priority as GoalPriority,
      ...(startDate !== undefined ? { start_date: startDate } : {}),
    };
  });
  // B43: two goals sharing one id would both update the same row and
  // only one would survive, so duplicate ids are rejected.
  const goalIds = goals
    .map((goal) => goal.id)
    .filter((id): id is string => Boolean(id));
  if (new Set(goalIds).size !== goalIds.length)
    errors.goals = 'Each goal can only appear once.';
  if (Object.keys(errors).length)
    throw new BadRequestException({
      message: 'Please correct the highlighted fields.',
      errors,
    });
  if (budgetSplit && profile.monthly_income.lessThanOrEqualTo(0))
    throw new BadRequestException({
      message: 'Please correct the highlighted fields.',
      errors: { monthly_income: 'Enter a monthly income greater than ₹0.' },
    });
  return { profile, goals, displayName };
}

/**
 * Standalone goal create (POST /api/goals — missing-functionality
 * audit, 4 Dec 2026): one goal, not a whole profile save. Same field
 * rules as the goals inside validateProfile, but priority defaults to
 * "medium" and start_date defaults to today (IST) when omitted, so
 * the goals page can create a goal from just a name, a target amount
 * and a target date.
 */
export function validateSingleGoal(body: unknown) {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const errors: Record<string, string> = {};
  const input =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  for (const key of Object.keys(input)) {
    if (
      ![
        'name',
        'target_amount',
        'target_date',
        'priority',
        'start_date',
      ].includes(key)
    )
      errors[key] = 'This field is not accepted.';
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 100)
    errors.name = 'Enter a goal name of 1 to 100 characters.';
  let target: Prisma.Decimal | null = null;
  const rawTarget = input.target_amount;
  if (
    (typeof rawTarget !== 'string' && typeof rawTarget !== 'number') ||
    !/^\d{1,10}(\.\d{1,2})?$/.test(String(rawTarget))
  ) {
    errors.target_amount =
      'Enter an amount from 0 to 9,999,999,999.99 with at most two decimal places.';
  } else {
    target = new Prisma.Decimal(rawTarget);
    if (target.lessThanOrEqualTo(0))
      errors.target_amount = 'Goal target must be greater than zero.';
  }
  const targetDate =
    typeof input.target_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.target_date)
      ? new Date(`${input.target_date}T00:00:00.000Z`)
      : new Date(NaN);
  if (
    !Number.isFinite(targetDate.getTime()) ||
    targetDate.toISOString().slice(0, 10) !== input.target_date ||
    targetDate.getUTCFullYear() < 1900
  ) {
    errors.target_date =
      'Enter a valid target date (YYYY-MM-DD), from year 1900 onwards.';
  } else if (
    typeof input.target_date === 'string' &&
    input.target_date <= today
  ) {
    errors.target_date = 'Choose a target date in the future.';
  }
  let priority: GoalPriority = GoalPriority.medium;
  if (input.priority !== undefined && input.priority !== null) {
    if (
      typeof input.priority !== 'string' ||
      !Object.hasOwn(GoalPriority, input.priority)
    )
      errors.priority = 'Choose low, medium, or high priority.';
    else priority = input.priority as GoalPriority;
  }
  let startDate = new Date(`${today}T00:00:00.000Z`);
  if (
    input.start_date !== undefined &&
    input.start_date !== null &&
    input.start_date !== ''
  ) {
    const start =
      typeof input.start_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(input.start_date)
        ? new Date(`${input.start_date}T00:00:00.000Z`)
        : new Date(NaN);
    if (
      !Number.isFinite(start.getTime()) ||
      start.toISOString().slice(0, 10) !== input.start_date
    ) {
      errors.start_date = 'Enter a valid start date (YYYY-MM-DD).';
    } else if (input.start_date > today) {
      errors.start_date = 'Choose a start date no later than today.';
    } else if (
      typeof input.target_date === 'string' &&
      input.start_date > input.target_date
    ) {
      errors.start_date = 'Choose a start date no later than the target date.';
    } else {
      startDate = start;
    }
  }
  if (Object.keys(errors).length)
    throw new BadRequestException({
      message: 'Please correct the highlighted fields.',
      errors,
    });
  return {
    name,
    target_amount: target!,
    target_date: targetDate,
    priority,
    start_date: startDate,
  };
}

/** A planning-plan month is "YYYY-MM" (MonthlyPlanAllocation.month). */
export function validatePlanMonth(month: string | undefined): string {
  const value = month ?? new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    throw new BadRequestException('Choose a month (YYYY-MM).');
  return value;
}

/**
 * Monthly plan save (PUT /api/planning/plan — missing-functionality
 * audit, 4 Dec 2026): the whole month's allocations at once. `key`
 * is the stable PlanAllocation.id from apps/web/lib/planning.ts
 * ("emergency"/"goal"/"debt"/"investments"); `label` is the display
 * label; `amount` is whole rupees (planning.ts works in rupees, not
 * paise). An empty list clears the month's saved plan, so the next
 * load falls back to the defaults.
 */
export function validatePlanAllocations(body: unknown) {
  const input =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const raw = input.allocations;
  if (!Array.isArray(raw))
    throw new BadRequestException('Send the allocations as a list.');
  if (raw.length > 20)
    throw new BadRequestException('Send at most 20 allocations.');
  const seen = new Set<string>();
  const allocations = raw.map((entry: unknown, index: number) => {
    const item =
      entry && typeof entry === 'object' && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {};
    const prefix = `allocations.${index}`;
    const key = typeof item.key === 'string' ? item.key.trim() : '';
    if (!key || key.length > 40)
      throw new BadRequestException({
        message: 'Please correct the highlighted fields.',
        errors: {
          [`${prefix}.key`]:
            'Each allocation needs a key of 1 to 40 characters.',
        },
      });
    if (seen.has(key))
      throw new BadRequestException({
        message: 'Please correct the highlighted fields.',
        errors: {
          [`${prefix}.key`]: 'Each allocation key can only appear once.',
        },
      });
    seen.add(key);
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    if (!label || label.length > 120)
      throw new BadRequestException({
        message: 'Please correct the highlighted fields.',
        errors: {
          [`${prefix}.label`]:
            'Each allocation needs a label of 1 to 120 characters.',
        },
      });
    const amount = item.amount;
    if (
      typeof amount !== 'number' ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      amount > 100000000 ||
      Math.round(amount * 100) !== amount * 100
    )
      throw new BadRequestException({
        message: 'Please correct the highlighted fields.',
        errors: {
          [`${prefix}.amount`]:
            'Each allocation needs an amount from 0 to 100,000,000 with at most two decimal places.',
        },
      });
    return { key, label, amount: new Prisma.Decimal(amount.toFixed(2)) };
  });
  return allocations;
}
