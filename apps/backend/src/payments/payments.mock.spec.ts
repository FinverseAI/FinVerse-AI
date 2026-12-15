import { ConfigService } from '@nestjs/config';
import { PaymentsService } from './payments.service';
import { SubscriptionService } from './subscriptions.service';
import { WalletService } from './wallet.service';

/**
 * Mock (demo) payment gateway — MOCK_PAYMENTS_ENABLED only.
 *
 * The real PaymentsService / SubscriptionService / WalletService run
 * against an in-memory Prisma fake. A demo payment must behave like
 * a webhook-confirmed Cashfree payment in the database (PAID order,
 * SUCCESS payment, wallet/goal/bill effects, Pro activation) while
 * Cashfree is never called and every row is demo-marked. Replays of
 * the same idempotency key must never double-credit.
 */

type Row = Record<string, any>;

function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      if ('in' in value) return value.in.includes(row[key]);
      if ('notIn' in value) return !value.notIn.includes(row[key]);
      return true;
    }
    return row[key] === value;
  });
}

function table(rows: Row[], prefix: string) {
  let seq = 0;
  return {
    findMany: jest.fn(async (args: any = {}) =>
      rows.filter((row) => matches(row, args.where)),
    ),
    findFirst: jest.fn(
      async (args: any = {}) =>
        rows.find((row) => matches(row, args.where)) ?? null,
    ),
    findUnique: jest.fn(
      async (args: any = {}) =>
        rows.find((row) => matches(row, args.where)) ?? null,
    ),
    create: jest.fn(async (args: any) => {
      seq += 1;
      const row: Row = {
        id: `${prefix}_${seq}`,
        created_at: new Date(),
        updated_at: new Date(),
        ...args.data,
      };
      rows.push(row);
      return row;
    }),
    update: jest.fn(async (args: any) => {
      const row = rows.find((item) => matches(item, args.where));
      if (!row) throw new Error('record not found');
      Object.assign(row, args.data, { updated_at: new Date() });
      return row;
    }),
    updateMany: jest.fn(async (args: any) => {
      const hit = rows.filter((row) => matches(row, args.where));
      hit.forEach((row) => Object.assign(row, args.data));
      return { count: hit.length };
    }),
    deleteMany: jest.fn(async (args: any = {}) => {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (matches(rows[i], args.where)) rows.splice(i, 1);
      }
      return { count: before - rows.length };
    }),
  };
}

describe('mock (demo) payment gateway', () => {
  let payments: PaymentsService;
  let subscriptions: SubscriptionService;
  let mockEnabled: boolean;

  const orders: Row[] = [];
  const paymentRows: Row[] = [];
  const ledger: Row[] = [];
  const transactions: Row[] = [];
  const contributions: Row[] = [];
  const billPayments: Row[] = [];
  const subscriptionRows: Row[] = [];
  const subscriptionPayments: Row[] = [];
  let bill: Row;

  const prisma: any = {
    user: {
      findUnique: jest.fn(async () => ({
        id: 'owner',
        name: 'Test User',
        email: 'test@example.com',
      })),
    },
    paymentOrder: table(orders, 'po'),
    payment: table(paymentRows, 'pay'),
    walletLedger: table(ledger, 'wl'),
    userTransaction: table(transactions, 'txn'),
    userGoal: {
      findFirst: jest.fn(async () => ({ id: 'goal_1', user_id: 'owner' })),
    },
    userGoalContribution: table(contributions, 'ugc'),
    userBill: {
      findFirst: jest.fn(async () => bill),
      update: jest.fn(async (args: any) => Object.assign(bill, args.data)),
    },
    userBillPayment: table(billPayments, 'ubp'),
    subscription: table(subscriptionRows, 'sub'),
    subscriptionPayment: table(subscriptionPayments, 'sp'),
    refund: table([], 'rf'),
    payout: table([], 'po2'),
    idempotencyKey: table([], 'ik'),
    $queryRaw: jest.fn(async () => []),
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  };

  const cashfree: any = {
    configured: true,
    environment: 'production',
    proConfigured: false,
    proPlanId: undefined,
    payoutsConfigured: false,
    subscriptionCronSecret: 'test-secret',
    createOrder: jest.fn(),
    fetchOrder: jest.fn(),
    fetchPlan: jest.fn(),
    createSubscription: jest.fn(),
    fetchSubscription: jest.fn(),
    manageSubscription: jest.fn(),
    fetchSubscriptionPayments: jest.fn(),
    verifyWebhookSignature: jest.fn(() => false),
  };

  const activity: any = {
    recordContribution: jest.fn(
      async (_tx: any, userId: string, goalId: string, input: any) => {
        const created = await prisma.userGoalContribution.create({
          data: {
            user_id: userId,
            goal_id: goalId,
            amount: input.amount,
            date: input.date,
            note: input.note,
            payment_id: null,
          },
        });
        return { created, newlyCrossed: [] };
      },
    ),
    recordPayment: jest.fn(
      async (_tx: any, userId: string, billRow: Row, amount: string) => {
        const payment = await prisma.userBillPayment.create({
          data: {
            user_id: userId,
            bill_id: billRow.id,
            amount,
            paid_date: new Date(),
            payment_order_id: null,
          },
        });
        return { payment, nextBill: null };
      },
    ),
  };

  const config = {
    get: jest.fn((key: string) =>
      key === 'MOCK_PAYMENTS_ENABLED' && mockEnabled ? 'true' : undefined,
    ),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockEnabled = true;
    orders.length = 0;
    paymentRows.length = 0;
    ledger.length = 0;
    transactions.length = 0;
    contributions.length = 0;
    billPayments.length = 0;
    subscriptionRows.length = 0;
    subscriptionPayments.length = 0;
    bill = {
      id: 'bill_1',
      user_id: 'owner',
      amount: '1200.00',
      payment_status: null,
      funded_at: null,
    };
    const wallet = new WalletService(prisma);
    subscriptions = new SubscriptionService(
      prisma,
      cashfree,
      config as unknown as ConfigService,
    );
    payments = new PaymentsService(
      prisma,
      cashfree,
      wallet,
      activity,
      { configured: false } as never,
      subscriptions,
      config as unknown as ConfigService,
    );
  });

  it('refuses every mock endpoint while the flag is off', async () => {
    mockEnabled = false;
    await expect(
      payments.mockTopUp('owner', { amountMinor: 50000 }, 'k1'),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      payments.mockContributeToGoal(
        'owner',
        'goal_1',
        { amountMinor: 50000 },
        'k2',
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      payments.mockFundBill('owner', 'bill_1', {}, 'k3'),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      subscriptions.mockCreate('owner', {}, 'k4'),
    ).rejects.toMatchObject({ status: 403 });
    expect(orders).toHaveLength(0);
    expect(subscriptionRows).toHaveLength(0);
  });

  it('demo top-up credits the wallet exactly once, replay-safe', async () => {
    const first = await payments.mockTopUp(
      'owner',
      { amountMinor: 50000, method: 'UPI' },
      'topup-key-1',
    );
    expect(first.status).toBe('PAID');
    expect(first.demo).toBe(true);
    expect(first.duplicate).toBe(false);
    expect(first.orderId.startsWith('demo_')).toBe(true);
    expect(first.balanceMinor).toBe(50000);

    const replay = await payments.mockTopUp(
      'owner',
      { amountMinor: 50000, method: 'UPI' },
      'topup-key-1',
    );
    expect(replay.duplicate).toBe(true);
    expect(replay.orderId).toBe(first.orderId);
    expect(replay.balanceMinor).toBe(50000);

    expect(orders).toHaveLength(1);
    expect(paymentRows).toHaveLength(1);
    expect(paymentRows[0].cf_payment_id.startsWith('demo_pay_')).toBe(true);
    expect(paymentRows[0].method).toBe('DEMO_UPI');
    expect(paymentRows[0].raw_payload.demo).toBe(true);
    expect(ledger).toHaveLength(1);
    expect(ledger[0].note).toContain('Demo');
    expect(transactions[0].name).toBe('Wallet top-up (Demo)');
    expect(cashfree.createOrder).not.toHaveBeenCalled();

    const wallet = await payments.walletBalance('owner');
    expect(wallet.balanceMinor).toBe(50000);
  });

  it('validates demo amounts with the real endpoint bounds', async () => {
    await expect(
      payments.mockTopUp('owner', { amountMinor: 50 }, 'small'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      payments.mockContributeToGoal(
        'owner',
        'goal_1',
        { amountMinor: 10.5 },
        'fraction',
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(orders).toHaveLength(0);
  });

  it('demo goal contribution records the contribution once', async () => {
    const result = await payments.mockContributeToGoal(
      'owner',
      'goal_1',
      { amountMinor: 25000, method: 'CARD' },
      'goal-key-1',
    );
    expect(result.status).toBe('PAID');
    expect(result.purpose).toBe('goal_contribution');
    await payments.mockContributeToGoal(
      'owner',
      'goal_1',
      { amountMinor: 25000, method: 'CARD' },
      'goal-key-1',
    );
    expect(contributions).toHaveLength(1);
    expect(contributions[0].amount).toBe('250.00');
    expect(contributions[0].note).toContain('Demo');
    expect(contributions[0].payment_id).toBe(paymentRows[0].id);
  });

  it('demo bill fund marks the bill FUNDED for its remaining amount', async () => {
    const result = await payments.mockFundBill(
      'owner',
      'bill_1',
      { method: 'NETBANKING' },
      'bill-key-1',
    );
    expect(result.status).toBe('PAID');
    expect(result.amountMinor).toBe(120000);
    expect(bill.payment_status).toBe('FUNDED');
    expect(billPayments).toHaveLength(1);
    expect(billPayments[0].payment_order_id).toBe(result.orderId);
    // A second fund (fresh key) is refused like the real path.
    await expect(
      payments.mockFundBill('owner', 'bill_1', {}, 'bill-key-2'),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('demo subscription activates Pro, cancels locally, reconcile is safe', async () => {
    const created = await subscriptions.mockCreate('owner', {}, 'sub-key-1');
    expect(created.status).toBe('ACTIVE');
    expect(created.demo).toBe(true);
    expect(created.planAmountMinor).toBe(9900);
    expect(created.subscriptionId.startsWith('demo_sub_')).toBe(true);
    expect(await subscriptions.isPro('owner')).toBe(true);
    expect(subscriptionPayments).toHaveLength(1);
    expect(subscriptionPayments[0].status).toBe('SUCCESS');

    const replay = await subscriptions.mockCreate('owner', {}, 'sub-key-1');
    expect(replay.duplicate).toBe(true);
    expect(subscriptionRows).toHaveLength(1);
    expect(subscriptionPayments).toHaveLength(1);

    // Reconciliation never asks Cashfree about a demo subscription.
    const reconciled = await subscriptions.reconcileUser('owner');
    expect(reconciled?.status).toBe('ACTIVE');
    const all = await subscriptions.reconcileAll();
    expect(all.checked).toBe(0);
    expect(cashfree.fetchSubscription).not.toHaveBeenCalled();

    const cancelled = await subscriptions.cancel('owner');
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.demo).toBe(true);
    expect(await subscriptions.isPro('owner')).toBe(false);
    expect(cashfree.manageSubscription).not.toHaveBeenCalled();
  });

  it('history and order status expose the demo marker', async () => {
    const topUp = await payments.mockTopUp(
      'owner',
      { amountMinor: 10000 },
      'hist-key',
    );
    const history = await payments.history('owner');
    expect(history.orders[0].demo).toBe(true);
    expect(history.payments[0].demo).toBe(true);

    const status = await payments.orderStatus('owner', topUp.orderId);
    expect(status.status).toBe('PAID');
    expect(status.demo).toBe(true);
    expect(cashfree.fetchOrder).not.toHaveBeenCalled();

    const config = await payments.paymentConfig();
    expect(config.mockPaymentsEnabled).toBe(true);
    expect(config.demoProPlan?.amountMinor).toBe(9900);
  });

  it('demo payments cannot be refunded', async () => {
    await payments.mockTopUp('owner', { amountMinor: 10000 }, 'refund-key');
    await expect(
      payments.requestRefund('owner', { paymentId: paymentRows[0].id }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
