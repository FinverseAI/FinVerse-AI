import { WalletService } from './wallet.service';

/**
 * Wallet ledger invariant (Cashfree Phase C).
 *
 * The balance is ALWAYS the derived sum of the ledger rows — there
 * is no stored balance column, so it can never drift. These tests
 * run the REAL WalletService against an in-memory ledger: a top-up
 * credits exactly once per payment, a debit can never overdraw, a
 * refund reverses exactly once, and an abandoned checkout (an order
 * with no confirmed payment) credits nothing — because nothing here
 * ever credits without a Payment.
 */
describe('WalletService ledger invariant', () => {
  type Entry = {
    id: string;
    user_id: string;
    kind: string;
    amount_minor: number;
    currency: string;
    payment_id: string | null;
    goal_id: string | null;
    bill_id: string | null;
    note: string | null;
    created_at: Date;
  };

  let entries: Entry[];
  let transactions: Array<Record<string, unknown>>;
  let service: WalletService;

  const prisma = {
    $queryRaw: jest.fn(async () => []),
    walletLedger: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    userTransaction: {
      create: jest.fn(),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    entries = [];
    transactions = [];
    prisma.walletLedger.findMany.mockImplementation(async (args: any) => {
      const where = args?.where ?? {};
      return entries.filter(
        (entry) =>
          (!where.user_id || entry.user_id === where.user_id) &&
          (!where.kind || entry.kind === where.kind) &&
          (!where.payment_id || entry.payment_id === where.payment_id),
      );
    });
    prisma.walletLedger.findFirst.mockImplementation(async (args: any) => {
      const rows = await prisma.walletLedger.findMany(args);
      return rows[0] ?? null;
    });
    prisma.walletLedger.create.mockImplementation(async (args: any) => {
      const entry: Entry = {
        id: `wl_${entries.length + 1}`,
        user_id: args.data.user_id,
        kind: args.data.kind,
        amount_minor: args.data.amount_minor,
        currency: args.data.currency ?? 'INR',
        payment_id: args.data.payment_id ?? null,
        goal_id: args.data.goal_id ?? null,
        bill_id: args.data.bill_id ?? null,
        note: args.data.note ?? null,
        created_at: new Date(),
      };
      entries.push(entry);
      return entry;
    });
    prisma.userTransaction.create.mockImplementation(async (args: any) => {
      const row = { ...args.data, id: `txn_${transactions.length + 1}` };
      transactions.push(row);
      return row;
    });
    prisma.userTransaction.deleteMany.mockImplementation(async (args: any) => {
      const before = transactions.length;
      transactions = transactions.filter(
        (row) =>
          !(
            row.user_id === args.where.user_id &&
            row.payment_id === args.where.payment_id
          ),
      );
      return { count: before - transactions.length };
    });
    service = new WalletService(prisma as never);
  });

  it('starts at zero and sums credits minus debits to the paisa', async () => {
    expect(await service.balanceMinor('owner')).toBe(0);
    await service.creditTopUpTx(
      prisma as never,
      'owner',
      'pay_1',
      50000,
      new Date('2026-12-05T00:00:00.000Z'),
    );
    await service.debitTx(
      prisma as never,
      'owner',
      'GOAL_CONTRIBUTION',
      12345,
      {
        goalId: 'goal_1',
      },
    );
    expect(await service.balanceMinor('owner')).toBe(50000 - 12345);
    const view = await service.wallet('owner');
    expect(view.balanceMinor).toBe(37655);
    expect(view.entries).toHaveLength(2);
  });

  it('credits a top-up exactly once per payment, even when called twice', async () => {
    const date = new Date('2026-12-05T00:00:00.000Z');
    await service.creditTopUpTx(prisma as never, 'owner', 'pay_1', 50000, date);
    await service.creditTopUpTx(prisma as never, 'owner', 'pay_1', 50000, date);
    expect(await service.balanceMinor('owner')).toBe(50000);
    expect(entries.filter((entry) => entry.kind === 'TOP_UP')).toHaveLength(1);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].name).toBe('Wallet top-up');
    expect(transactions[0].amount).toBe('500.00');
  });

  it('refuses a debit that would overdraw and writes nothing', async () => {
    await service.creditTopUpTx(
      prisma as never,
      'owner',
      'pay_1',
      10000,
      new Date(),
    );
    await expect(
      service.debitTx(prisma as never, 'owner', 'PAYOUT', 10001, {}),
    ).rejects.toThrow('not enough');
    expect(await service.balanceMinor('owner')).toBe(10000);
    expect(entries).toHaveLength(1);
  });

  it('locks the user row before reading the balance for a debit', async () => {
    await service.creditTopUpTx(
      prisma as never,
      'owner',
      'pay_1',
      10000,
      new Date(),
    );
    prisma.$queryRaw.mockClear();
    prisma.walletLedger.findMany.mockClear();
    await service.debitTx(prisma as never, 'owner', 'PAYOUT', 5000, {});
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const sql = (prisma.$queryRaw.mock.calls[0] as unknown[])[0] as string[];
    expect(sql.join('?')).toMatch(/FROM "User" WHERE "id" = \? FOR UPDATE/);
    // The lock is taken before the balance is read, or it protects nothing.
    expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.walletLedger.findMany.mock.invocationCallOrder[0],
    );
  });

  it('reverses a refunded top-up exactly once and removes its income row', async () => {
    await service.creditTopUpTx(
      prisma as never,
      'owner',
      'pay_1',
      50000,
      new Date(),
    );
    expect(
      await service.reverseTopUpTx(prisma as never, 'owner', 'pay_1', 50000),
    ).toBe(true);
    expect(await service.balanceMinor('owner')).toBe(0);
    expect(transactions).toHaveLength(0);
    // A second reversal is a no-op — the money is already back.
    expect(
      await service.reverseTopUpTx(prisma as never, 'owner', 'pay_1', 50000),
    ).toBe(false);
    expect(await service.balanceMinor('owner')).toBe(0);
    expect(
      entries.filter((entry) => entry.kind === 'REFUND_REVERSAL'),
    ).toHaveLength(1);
  });

  it('reverses each partial refund once, capped at the credited amount (week 9)', async () => {
    prisma.userTransaction.updateMany.mockImplementation(async (args: any) => {
      for (const row of transactions) {
        if (row.payment_id === args.where.payment_id)
          Object.assign(row, args.data);
      }
      return { count: 1 };
    });
    await service.creditTopUpTx(
      prisma as never,
      'owner',
      'pay_1',
      50000,
      new Date(),
    );
    // ₹200 refunded, then ₹300: both come out of the wallet.
    expect(
      await service.reverseTopUpTx(prisma as never, 'owner', 'pay_1', 20000),
    ).toBe(true);
    expect(await service.balanceMinor('owner')).toBe(30000);
    expect(transactions[0]?.amount).toBe('300.00');
    expect(
      await service.reverseTopUpTx(prisma as never, 'owner', 'pay_1', 30000),
    ).toBe(true);
    expect(await service.balanceMinor('owner')).toBe(0);
    expect(transactions).toHaveLength(0);
    // Nothing is left to reverse.
    expect(
      await service.reverseTopUpTx(prisma as never, 'owner', 'pay_1', 100),
    ).toBe(false);
    expect(await service.balanceMinor('owner')).toBe(0);
  });

  it('reverses nothing for a payment that never credited the wallet', async () => {
    // An abandoned checkout: the order was created, the user walked
    // away, no payment exists — there is nothing to take back.
    expect(
      await service.reverseTopUpTx(prisma as never, 'owner', 'pay_9', 50000),
    ).toBe(false);
    expect(await service.balanceMinor('owner')).toBe(0);
    expect(entries).toHaveLength(0);
  });
});
