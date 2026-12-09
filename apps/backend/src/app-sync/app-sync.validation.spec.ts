import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  budgetSplitFromAmounts,
  validateSyncPayload,
  validateSyncProfile,
} from './app-sync.validation';

function errorsOf(run: () => unknown): Record<string, string> {
  try {
    run();
  } catch (error) {
    if (error instanceof BadRequestException) {
      const response = error.getResponse() as {
        errors?: Record<string, string>;
      };
      return response.errors ?? {};
    }
    throw error;
  }
  throw new Error('expected a BadRequestException');
}

describe('validateSyncProfile', () => {
  it('maps the app "moderate" to the server medium enum', () => {
    const result = validateSyncProfile({ riskTolerance: 'moderate' }, null);
    expect(result.data.risk_tolerance).toBe('medium');
  });

  it('maps self-employed and emergency-fund bands to the server enums', () => {
    const result = validateSyncProfile(
      { employmentType: 'self-employed', emergencyFundMonths: '3-6' },
      null,
    );
    expect(result.data.employment_type).toBe('self_employed');
    expect(result.data.emergency_fund_months).toBe('three_to_six');
  });

  it('rejects a split that does not add up to 100', () => {
    const errors = errorsOf(() =>
      validateSyncProfile(
        { budgetSplit: { needs: 50, wants: 30, savings: 10 } },
        null,
      ),
    );
    expect(errors.budgetSplit).toMatch(/exactly 100%/);
  });

  it('derives fixed/variable/savings from income x split', () => {
    const result = validateSyncProfile(
      {
        monthlyIncome: 90000,
        budgetSplit: { needs: 50, wants: 30, savings: 20 },
      },
      null,
    );
    expect(String(result.data.fixed_expenses)).toBe('45000');
    expect(String(result.data.variable_expenses)).toBe('27000');
    expect(String(result.data.monthly_savings_target)).toBe('18000');
    expect(result.budgetSplit).toEqual({ needs: 50, wants: 30, savings: 20 });
  });

  it('leaves omitted fields out of the update data', () => {
    const result = validateSyncProfile(
      { payday: 15 },
      { monthly_income: new Prisma.Decimal(90000) },
    );
    expect(result.data).toEqual({ payday: 15 });
  });

  it('rejects an unknown field and a bad payday with per-field messages', () => {
    const errors = errorsOf(() =>
      validateSyncProfile({ payday: 32, nope: true }, null),
    );
    expect(errors.payday).toMatch(/between 1 and 31/);
    expect(errors.nope).toBe('This field is not accepted.');
  });
});

describe('budgetSplitFromAmounts', () => {
  it('rebuilds the split from stored amounts', () => {
    expect(
      budgetSplitFromAmounts(
        new Prisma.Decimal(45000),
        new Prisma.Decimal(27000),
        new Prisma.Decimal(18000),
      ),
    ).toEqual({ needs: 50, wants: 30, savings: 20 });
  });

  it('returns null when nothing is allocated', () => {
    expect(
      budgetSplitFromAmounts(
        new Prisma.Decimal(0),
        new Prisma.Decimal(0),
        new Prisma.Decimal(0),
      ),
    ).toBeNull();
  });
});

describe('validateSyncPayload', () => {
  it('rejects a negative baseRevision', () => {
    const errors = errorsOf(() => validateSyncPayload({ baseRevision: -1 }));
    expect(errors.baseRevision).toBeDefined();
  });

  it('rejects a non-UUID clientId', () => {
    const errors = errorsOf(() =>
      validateSyncPayload({
        baseRevision: 0,
        upsertedTransactions: [
          {
            clientId: 'not-a-uuid',
            name: 'Tea',
            category: 'Food & Dining',
            amount: -50,
            date: '2026-12-05',
          },
        ],
      }),
    );
    expect(errors['upsertedTransactions.0.clientId']).toBeDefined();
  });

  it('rejects a positive amount on a spending category (sign rule)', () => {
    const errors = errorsOf(() =>
      validateSyncPayload({
        baseRevision: 0,
        upsertedTransactions: [
          {
            clientId: '550e8400-e29b-41d4-a716-446655440000',
            name: 'Tea',
            category: 'Food & Dining',
            amount: 50,
            date: '2026-12-05',
          },
        ],
      }),
    );
    expect(errors['upsertedTransactions.0']).toMatch(/negative amount/);
  });

  it('accepts a minimal valid payload', () => {
    const result = validateSyncPayload({ baseRevision: 0 });
    expect(result).toEqual({
      baseRevision: 0,
      deviceId: undefined,
      rawProfile: undefined,
      upsertedTransactions: [],
      deletedTransactionIds: [],
    });
  });
});
