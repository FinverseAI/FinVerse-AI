import { BadRequestException } from '@nestjs/common';
import { ImportService } from './import.service';
import { RecurringService } from './recurring.service';

/** An in-memory stand-in for the tables these services touch. */
function fakeDb() {
  let seq = 0;
  const rules: Record<string, any>[] = [];
  const txns: Record<string, any>[] = [];
  const catRules: Record<string, any>[] = [];
  const matches = (row: Record<string, any>, where: Record<string, any>) =>
    Object.entries(where).every(([k, v]) => {
      if (v && typeof v === 'object' && !(v instanceof Date)) {
        if ('lte' in v && !(row[k] <= v.lte)) return false;
        if ('gte' in v && !(row[k] >= v.gte)) return false;
        return true;
      }
      if (v instanceof Date) return row[k]?.getTime() === v.getTime();
      return row[k] === v;
    });
  return {
    rules,
    txns,
    catRules,
    recurringTransaction: {
      findMany: jest.fn(async ({ where }) =>
        rules.filter((r) => matches(r, where)),
      ),
      findFirst: jest.fn(
        async ({ where }) => rules.find((r) => matches(r, where)) ?? null,
      ),
      findUniqueOrThrow: jest.fn(async ({ where }) =>
        rules.find((r) => r.id === where.id),
      ),
      count: jest.fn(
        async ({ where }) => rules.filter((r) => matches(r, where)).length,
      ),
      create: jest.fn(async ({ data }) => {
        const rule = { id: `r${++seq}`, active: true, end_date: null, ...data };
        rules.push(rule);
        return rule;
      }),
      update: jest.fn(async ({ where, data }) => {
        const rule = rules.find((r) => r.id === where.id)!;
        Object.assign(rule, data);
        return rule;
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        const hit = rules.filter((r) => matches(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
      delete: jest.fn(async ({ where }) => {
        rules.splice(
          rules.findIndex((r) => r.id === where.id),
          1,
        );
      }),
    },
    userTransaction: {
      findMany: jest.fn(async ({ where }) => {
        const { deleted_at: _deleted, ...rest } = where;
        return txns.filter((t) => matches(t, rest) && !t.deleted_at);
      }),
      // Honours the unique (recurring_id, date) index like Postgres.
      createMany: jest.fn(async ({ data, skipDuplicates }) => {
        let count = 0;
        for (const row of data) {
          const clash =
            row.recurring_id &&
            txns.some(
              (t) =>
                t.recurring_id === row.recurring_id &&
                t.date.getTime() === row.date.getTime(),
            );
          if (clash) {
            if (!skipDuplicates) throw new Error('unique violation');
            continue;
          }
          txns.push({ id: `t${++seq}`, ...row });
          count += 1;
        }
        return { count };
      }),
    },
    categorisationRule: {
      findMany: jest.fn(async () => catRules),
    },
  };
}

const TODAY = '2026-12-21';
const keys = (rows: Record<string, any>[]) =>
  rows
    .map((t) => t.date.toISOString().slice(0, 10))
    .sort((a, b) => a.localeCompare(b));

describe('RecurringService (week 6)', () => {
  it('backfills due occurrences once, even when caught up twice', async () => {
    const db = fakeDb();
    const service = new RecurringService(db as never);
    const created = await service.create(
      'u1',
      {
        name: 'Salary',
        amount: 50000,
        category: 'Salary',
        frequency: 'monthly',
        startDate: '2026-10-01',
      },
      TODAY,
    );
    expect(created.added).toBe(3);
    expect(keys(db.txns)).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
    expect(created.nextDate).toBe('2027-01-01');
    // A second catch-up the same day adds nothing.
    expect(await service.catchUp('u1', TODAY)).toBe(0);
    // Simulate two racing catch-ups that both saw the old next date.
    db.rules[0].next_date = new Date('2026-10-01T00:00:00Z');
    expect(await service.catchUp('u1', TODAY)).toBe(0);
    expect(db.txns).toHaveLength(3);
    // Next month the January occurrence appears.
    db.rules[0].next_date = new Date('2027-01-01T00:00:00Z');
    expect(await service.catchUp('u1', '2027-01-02')).toBe(1);
  });

  it('stops after the end date and keeps added rows when deleted', async () => {
    const db = fakeDb();
    const service = new RecurringService(db as never);
    const rule = await service.create(
      'u1',
      {
        name: 'Gym',
        amount: -1500,
        category: 'Health',
        frequency: 'weekly',
        startDate: '2026-12-01',
        endDate: '2026-12-15',
      },
      TODAY,
    );
    expect(keys(db.txns)).toEqual(['2026-12-01', '2026-12-08', '2026-12-15']);
    expect(rule.active).toBe(false);
    expect(rule.nextDate).toBeNull();
    await service.remove('u1', rule.id);
    expect(db.txns).toHaveLength(3);
  });

  it('adds nothing for a future start, and resuming does not backfill', async () => {
    const db = fakeDb();
    const service = new RecurringService(db as never);
    const rule = await service.create(
      'u1',
      {
        name: 'Netflix',
        amount: -649,
        category: 'Entertainment',
        frequency: 'monthly',
        startDate: '2026-12-25',
      },
      TODAY,
    );
    expect(rule.added).toBe(0);
    await service.update('u1', rule.id, { active: false }, TODAY);
    const resumed = await service.update(
      'u1',
      rule.id,
      { active: true },
      '2027-03-10',
    );
    expect(resumed.nextDate).toBe('2027-03-25');
    expect(db.txns).toHaveLength(0);
  });

  it.each([
    [{ frequency: 'daily' }, /weekly, monthly or yearly/],
    [{ startDate: '2025-01-01' }, /at most a year ago/],
    [
      { startDate: '2026-12-01', endDate: '2026-11-01' },
      /on or after the start/,
    ],
    [{ amount: 500 }, /Spending must be a negative amount/],
    [{ category: 'Salary', amount: -10 }, /Income must be a positive amount/],
  ])('rejects bad input %#', async (patch, message) => {
    const service = new RecurringService(fakeDb() as never);
    await expect(
      service.create(
        'u1',
        {
          name: 'Rent',
          amount: -20000,
          category: 'Rent',
          frequency: 'monthly',
          startDate: '2026-12-01',
          ...patch,
        },
        TODAY,
      ),
    ).rejects.toThrow(message);
  });

  it('only lets the owner change a rule', async () => {
    const db = fakeDb();
    const service = new RecurringService(db as never);
    const rule = await service.create(
      'u1',
      {
        name: 'SIP',
        amount: -5000,
        category: 'Investments',
        frequency: 'monthly',
        startDate: '2026-12-25',
      },
      TODAY,
    );
    await expect(service.remove('someone-else', rule.id)).rejects.toThrow(
      /not found/,
    );
  });
});

describe('ImportService (week 6)', () => {
  it('imports rows, applies defaults and rules, and skips duplicates', async () => {
    const db = fakeDb();
    db.catRules.push({
      id: 'c1',
      merchant_pattern: 'swiggy',
      category: 'Food & Dining',
    });
    db.txns.push({
      id: 'old',
      user_id: 'u1',
      name: 'Rent December',
      amount: -20000,
      date: new Date('2026-12-01T00:00:00Z'),
      deleted_at: null,
    });
    const result = await new ImportService(db as never).importTransactions(
      'u1',
      {
        rows: [
          { date: '2026-12-01', name: 'RENT DECEMBER', amount: -20000 },
          { date: '2026-12-02', name: 'SWIGGY order 123', amount: -350 },
          { date: '2026-12-02', name: 'Swiggy order 123', amount: -350 },
          { date: '2026-12-05', name: 'Salary credit', amount: 50000 },
          {
            date: '2026-12-06',
            name: 'Metro card',
            amount: -200,
            category: 'Transport',
          },
        ],
      },
    );
    expect(result).toEqual({ imported: 3, duplicates: 2, rulesApplied: 2 });
    const added = db.txns.filter((t) => t.id !== 'old');
    expect(added.map((t) => [t.name, t.category])).toEqual([
      ['SWIGGY order 123', 'Food & Dining'],
      ['Salary credit', 'Income'],
      ['Metro card', 'Transport'],
    ]);
    expect(added.every((t) => t.user_id === 'u1')).toBe(true);
  });

  it('imports nothing when any row is invalid, and lists the bad rows', async () => {
    const db = fakeDb();
    const error = await new ImportService(db as never)
      .importTransactions('u1', {
        rows: [
          { date: '2026-12-01', name: 'OK', amount: -10 },
          { date: '01/12/2026', name: 'Bad date', amount: -10 },
          { date: '2026-12-02', name: 'Bad amount', amount: 'ten' },
        ],
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    const body = (error as BadRequestException).getResponse() as {
      errors: { row: number }[];
    };
    expect(body.errors.map((e) => e.row)).toEqual([2, 3]);
    expect(db.userTransaction.createMany).not.toHaveBeenCalled();
  });

  it('rejects an empty or oversized import', async () => {
    const service = new ImportService(fakeDb() as never);
    await expect(
      service.importTransactions('u1', { rows: [] }),
    ).rejects.toThrow(/no rows/);
    const rows = Array.from({ length: 1001 }, () => ({
      date: '2026-12-01',
      name: 'x',
      amount: -1,
    }));
    await expect(service.importTransactions('u1', { rows })).rejects.toThrow(
      /at most 1000/,
    );
  });
});
