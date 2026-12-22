import { createHmac } from 'node:crypto';
import { INestApplication, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { ActivityService } from '../activity/activity.service';
import { SessionGuard } from '../auth/session.guard';
import { PrismaService } from '../prisma/prisma.service';
import { CashfreeClient } from './cashfree.client';
import { CashfreePayoutsClient } from './cashfree.payouts';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { SubscriptionService } from './subscriptions.service';
import { WalletService } from './wallet.service';

/**
 * Payments endpoints over HTTP (Phase A).
 *
 * The Cashfree client is REAL, pointed at test keys via the mocked
 * ConfigService — the values below are dummy test keys, never real
 * ones. `global.fetch` is a dispatcher: the session guard's
 * get-session call gets a session, Cashfree API calls get a canned
 * order response. The app is created with `{ rawBody: true }` exactly
 * like the production factory, so the webhook tests exercise the real
 * raw-body signature path.
 */
describe('payments endpoints', () => {
  /** Week 2: what the faked get-session reports for emailVerified. */
  let emailVerified = true;
  let app: INestApplication;
  const originalFetch = global.fetch;
  const TEST_SECRET = 'test-secret-key';

  const storedOrder = () => ({
    id: 'po_1',
    user_id: 'owner',
    order_id: 'fv_testorder',
    cf_order_id: 'cf_123',
    amount_minor: 50000,
    currency: 'INR',
    purpose: 'general',
    reference_id: null as string | null,
    status: 'ACTIVE',
    payment_session_id: 'session_test_123',
    created_at: new Date(),
    updated_at: new Date(),
  });

  let currentOrder: ReturnType<typeof storedOrder> | null;
  let liveOrderStatus = 'PAID';
  let cashfreeShouldFail = false;
  let lastCashfreeInit: {
    url: string;
    init: { method?: string; body?: unknown; headers: Record<string, string> };
  } | null = null;

  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
    paymentOrder: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    payment: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    walletLedger: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    subscription: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    subscriptionPayment: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    refund: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    payout: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    userGoal: {
      findFirst: jest.fn(),
    },
    userGoalContribution: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    userBill: {
      create: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    userBillPayment: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    userTransaction: {
      create: jest.fn(),
      findFirst: jest.fn(),
    },
    idempotencyKey: {
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    $queryRaw: jest.fn(async () => []),
    // Runs the writes like a transaction would: the callback receives
    // the client and each write executes in order.
    $transaction: jest.fn(async (fn: unknown): Promise<unknown> => {
      if (typeof fn === 'function') {
        return (fn as (client: unknown) => unknown)(prisma);
      }
      return fn;
    }),
  };

  // Wallet ledger entries the real WalletService sums (TOP_UP credits
  // the wallet; GOAL_CONTRIBUTION / PAYOUT debits spend it).
  let ledgerEntries: Array<{
    id: string;
    kind: string;
    amount_minor: number;
    payment_id: string | null;
  }> = [];

  // The goal / bill the contribute / fund routes load.
  let currentGoal: { id: string; target_amount: string } | null = null;
  let currentBill: {
    id: string;
    amount: string;
    payment_status: string;
    recurrence: string;
  } | null = null;
  let billPayments: Array<{ amount: string }> = [];

  // Mocked ActivityService: the real one has many dependencies; the
  // payment effects only need its three public methods.
  const activity = {
    recordContribution: jest.fn(),
    recordPayment: jest.fn(),
    pruneMilestones: jest.fn(),
  };

  // Mocked SubscriptionService: the real one's logic is covered in
  // subscriptions.service.spec.ts; here the controller wiring and
  // the unconfigured-Pro refusal are what matter.
  const subscriptions = {
    cronSecret: 'test-sub-cron-secret',
    status: jest.fn(),
    create: jest.fn(),
    mockCreate: jest.fn(),
    cancel: jest.fn(),
    reconcileAll: jest.fn(),
    isPro: jest.fn(),
    requireProIfConfigured: jest.fn(),
  };

  // Mocked Payouts client: the real client's HTTP shape is covered
  // in cashfree.payouts.spec.ts.
  const payouts = {
    configured: false,
    directTransfer: jest.fn(),
    getTransferStatus: jest.fn(),
  };

  const configValues: Record<string, string | undefined> = {
    BETTER_AUTH_URL: 'http://localhost:3000',
    CASHFREE_APP_ID: 'test-app-id',
    CASHFREE_SECRET_KEY: TEST_SECRET,
    CASHFREE_ENV: undefined,
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [
        PaymentsService,
        WalletService,
        CashfreeClient,
        SessionGuard,
        { provide: ActivityService, useValue: activity },
        { provide: SubscriptionService, useValue: subscriptions },
        { provide: CashfreePayoutsClient, useValue: payouts },
        {
          provide: ConfigService,
          useValue: { get: (key: string) => configValues[key] },
        },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    // Same raw-body option as the production factory (app.factory.ts):
    // without it the webhook route never sees req.rawBody.
    app = module.createNestApplication({ rawBody: true });
    await app.init();
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    currentOrder = null;
    liveOrderStatus = 'PAID';
    cashfreeShouldFail = false;
    lastCashfreeInit = null;
    prisma.user.findUnique.mockResolvedValue({
      id: 'owner',
      name: 'Test User',
      email: 'test@example.com',
    });
    prisma.paymentOrder.create.mockImplementation(async (args: any) => {
      currentOrder = {
        ...args.data,
        id: 'po_1',
        cf_order_id: null,
        payment_session_id: null,
        created_at: new Date(),
        updated_at: new Date(),
      };
      return currentOrder;
    });
    prisma.paymentOrder.findUnique.mockImplementation(async (args: any) => {
      if (!currentOrder) return null;
      if (args.where.order_id) {
        return args.where.order_id === currentOrder.order_id
          ? currentOrder
          : null;
      }
      if (args.where.id) {
        return args.where.id === currentOrder.id ? currentOrder : null;
      }
      return null;
    });
    prisma.paymentOrder.update.mockImplementation(async (args: any) => {
      currentOrder = { ...currentOrder, ...args.data };
      return currentOrder;
    });
    // Week 8: conditional status change (only from an allowed status).
    prisma.paymentOrder.updateMany.mockImplementation(async (args: any) => {
      const allowed: string[] | undefined = args.where.status?.in;
      if (
        !currentOrder ||
        args.where.id !== currentOrder.id ||
        (allowed && !allowed.includes(currentOrder.status))
      )
        return { count: 0 };
      currentOrder = { ...currentOrder, ...args.data };
      return { count: 1 };
    });
    prisma.payment.create.mockImplementation(async (args: any) => ({
      ...args.data,
      id: 'pay_1',
      created_at: new Date(),
      updated_at: new Date(),
    }));
    prisma.payment.findUnique.mockResolvedValue(null);
    prisma.payment.findFirst.mockResolvedValue(null);
    prisma.payment.findMany.mockResolvedValue([]);
    prisma.paymentOrder.findMany.mockResolvedValue([]);
    prisma.idempotencyKey.findFirst.mockResolvedValue(null);
    prisma.idempotencyKey.deleteMany.mockResolvedValue({ count: 0 });
    prisma.idempotencyKey.create.mockImplementation(async (args: any) => ({
      ...args.data,
      id: 'idem_1',
      created_at: new Date(),
    }));
    ledgerEntries = [];
    currentGoal = null;
    currentBill = null;
    billPayments = [];
    prisma.walletLedger.findMany.mockImplementation(async () => [
      ...ledgerEntries,
    ]);
    prisma.walletLedger.findFirst.mockImplementation(async (args: any) => {
      const where = args?.where ?? {};
      return (
        ledgerEntries.find(
          (entry) =>
            (!where.payment_id || entry.payment_id === where.payment_id) &&
            (!where.kind || entry.kind === where.kind),
        ) ?? null
      );
    });
    prisma.walletLedger.create.mockImplementation(async (args: any) => {
      const entry = {
        id: `wl_${ledgerEntries.length + 1}`,
        ...args.data,
        created_at: new Date(),
      };
      ledgerEntries.push(entry);
      return entry;
    });
    prisma.userGoal.findFirst.mockImplementation(async () => currentGoal);
    prisma.userBill.findFirst.mockImplementation(async () => currentBill);
    prisma.userBillPayment.findMany.mockImplementation(async () => [
      ...billPayments,
    ]);
    prisma.userBillPayment.findFirst.mockResolvedValue(null);
    prisma.userBillPayment.create.mockImplementation(async (args: any) => ({
      ...args.data,
      id: 'ubp_1',
      created_at: new Date(),
    }));
    prisma.userBillPayment.update.mockImplementation(async (args: any) => ({
      ...args.data,
      id: 'ubp_1',
    }));
    prisma.userBill.update.mockImplementation(async (args: any) => ({
      ...currentBill,
      ...args.data,
    }));
    prisma.userBill.updateMany.mockResolvedValue({ count: 1 });
    prisma.userGoalContribution.findFirst.mockResolvedValue(null);
    prisma.userGoalContribution.update.mockImplementation(
      async (args: any) => ({ ...args.data, id: 'ugc_1' }),
    );
    prisma.userTransaction.create.mockImplementation(async (args: any) => ({
      ...args.data,
      id: 'txn_1',
      created_at: new Date(),
    }));
    prisma.userTransaction.findFirst.mockResolvedValue(null);
    prisma.subscription.findFirst.mockResolvedValue(null);
    prisma.subscription.findMany.mockResolvedValue([]);
    prisma.refund.findMany.mockResolvedValue([]);
    prisma.refund.findUnique.mockResolvedValue(null);
    prisma.refund.findFirst.mockResolvedValue(null);
    prisma.refund.create.mockImplementation(async (args: any) => ({
      ...args.data,
      id: 'rf_1',
      cf_refund_id: null,
      reversal_applied: false,
      created_at: new Date(),
    }));
    prisma.refund.update.mockImplementation(async (args: any) => ({
      id: 'rf_1',
      refund_id: 'fv_rf_test',
      user_id: 'owner',
      payment_id: 'pay_1',
      amount_minor: 50000,
      currency: 'INR',
      status: args.data.status ?? 'PENDING',
      reason: null,
      cf_refund_id: args.data.cf_refund_id ?? null,
      reversal_applied: args.data.reversal_applied ?? false,
      created_at: new Date(),
    }));
    prisma.payout.findMany.mockResolvedValue([]);
    prisma.payout.findUnique.mockResolvedValue(null);
    prisma.payout.create.mockImplementation(async (args: any) => ({
      ...args.data,
      id: 'payout_1',
      cf_reference_id: null,
      utr: null,
      created_at: new Date(),
    }));
    prisma.payout.update.mockImplementation(async (args: any) => ({
      id: 'payout_1',
      transfer_id: 'fv_pay_test',
      user_id: 'owner',
      amount_minor: 5000,
      mode: 'upi',
      bene_name: 'Test',
      status: args.data.status ?? 'PENDING',
      cf_reference_id: args.data.cf_reference_id ?? null,
      utr: args.data.utr ?? null,
      created_at: new Date(),
    }));
    prisma.subscriptionPayment.findMany.mockResolvedValue([]);
    activity.recordContribution.mockImplementation(async () => ({
      created: {
        id: 'ugc_1',
        amount: '500.00',
        date: new Date('2026-12-05T00:00:00.000Z'),
      },
      newlyCrossed: [],
    }));
    activity.recordPayment.mockImplementation(async () => ({
      payment: { id: 'ubp_1' },
      nextBill: null,
    }));
    activity.pruneMilestones.mockResolvedValue(undefined);
    subscriptions.status.mockResolvedValue({
      proConfigured: false,
      proPlanId: null,
      subscription: null,
    });
    subscriptions.create.mockImplementation(async () => {
      throw new ServiceUnavailableException({
        message: 'Pro pricing is not configured yet.',
        code: 'PRO_NOT_CONFIGURED',
      });
    });
    subscriptions.cancel.mockResolvedValue({ cancelled: true });
    subscriptions.reconcileAll.mockResolvedValue({
      checked: 0,
      healed: 0,
      failed: 0,
    });
    subscriptions.isPro.mockResolvedValue(false);
    subscriptions.requireProIfConfigured.mockResolvedValue(undefined);
    payouts.configured = false;
    payouts.directTransfer.mockResolvedValue({
      status: 'SUCCESS',
      referenceId: 'cf_ref_123',
      utr: 'UTR123',
    });
    payouts.getTransferStatus.mockResolvedValue({
      status: 'SUCCESS',
      referenceId: 'cf_ref_123',
      utr: 'UTR123',
    });
    emailVerified = true;
    global.fetch = jest.fn(async (url: any, init: any) => {
      const urlString = String(url);
      if (urlString.includes('/api/auth/get-session')) {
        return Response.json({
          user: { id: 'owner', emailVerified },
          session: { expiresAt: new Date(Date.now() + 60000).toISOString() },
        });
      }
      if (urlString.includes('cashfree.com')) {
        lastCashfreeInit = { url: urlString, init };
        if (cashfreeShouldFail) {
          return new Response(JSON.stringify({ message: 'boom' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (urlString.includes('/refunds')) {
          const body = init?.body ? JSON.parse(init.body as string) : {};
          if (init?.method === 'POST') {
            return Response.json({
              cf_refund_id: 'cf_rf_1',
              refund_id: body.refund_id,
              refund_status: 'SUCCESS',
              refund_amount: body.refund_amount,
            });
          }
          return Response.json({
            cf_refund_id: 'cf_rf_1',
            refund_id: 'fv_rf_test',
            refund_status: 'SUCCESS',
            refund_amount: 500,
          });
        }
        if (init?.method === 'POST') {
          const body = JSON.parse(init.body as string);
          return Response.json({
            cf_order_id: 'cf_123',
            order_id: body.order_id,
            entity: 'order',
            order_currency: 'INR',
            order_amount: body.order_amount,
            order_status: 'ACTIVE',
            payment_session_id: 'session_test_123',
            order_expiry_time: '2026-12-05T12:00:00+05:30',
          });
        }
        return Response.json({
          cf_order_id: 'cf_123',
          order_id: 'fv_testorder',
          order_status: liveOrderStatus,
          order_amount: 500,
          order_currency: 'INR',
        });
      }
      throw new Error(`unexpected fetch: ${urlString}`);
    }) as unknown as typeof fetch;
  });

  const session = (req: request.Test) =>
    req.set('Cookie', 'session=test').set('Origin', 'http://localhost:3000');

  const signWebhook = (raw: string, timestamp = '1617695238078') =>
    createHmac('sha256', TEST_SECRET)
      .update(timestamp + raw)
      .digest('base64');

  const webhookPayload = {
    data: {
      order: { order_id: 'fv_testorder', order_amount: 500 },
      payment: {
        cf_payment_id: 9876543210,
        payment_status: 'SUCCESS',
        payment_amount: 500,
        payment_currency: 'INR',
        payment_method: { upi: { channel: 'collect', upi_id: 'user@upi' } },
      },
    },
    event_time: '2026-12-05T10:30:05+05:30',
    type: 'PAYMENT_SUCCESS',
  };

  const seedActiveOrder = () => {
    currentOrder = storedOrder();
  };

  it('requires authentication for the order and status routes', async () => {
    await request(app.getHttpServer())
      .post('/api/payments/order')
      .send({ amountMinor: 100 })
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/payments/fv_testorder/status')
      .expect(401);
  });

  it('mock (demo) routes need auth and refuse while the flag is off', async () => {
    // No session: the same SessionGuard as the real payment routes.
    await request(app.getHttpServer())
      .post('/api/payments/mock/topup')
      .send({ amountMinor: 50000 })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/payments/mock/subscription')
      .send({})
      .expect(401);
    // Signed in but MOCK_PAYMENTS_ENABLED unset in this spec's
    // config: the demo gateway refuses honestly instead of paying.
    await session(request(app.getHttpServer()).post('/api/payments/mock/topup'))
      .send({ amountMinor: 50000 })
      .expect(403);
  });

  it('rejects invalid order amounts', async () => {
    for (const body of [
      { amountMinor: 50 },
      { amountMinor: 10000001 },
      { amountMinor: 10.5 },
      { amountMinor: '100' },
      {},
    ]) {
      await session(request(app.getHttpServer()).post('/api/payments/order'))
        .send(body)
        .expect(400);
    }
    await session(request(app.getHttpServer()).post('/api/payments/order'))
      .send({ amountMinor: 100, currency: 'EUR' })
      .expect(400);
  });

  it('creates an order with the server-validated amount and never leaks the secret', async () => {
    const response = await session(
      request(app.getHttpServer()).post('/api/payments/order'),
    )
      .send({ amountMinor: 100 })
      .expect(201);
    expect(response.body.orderId).toMatch(/^fv_[0-9a-f]{32}$/);
    expect(response.body.paymentSessionId).toBe('session_test_123');
    expect(response.body.status).toBe('ACTIVE');
    expect(response.body.amountMinor).toBe(100);
    expect(response.text).not.toContain(TEST_SECRET);
    expect(response.text).not.toContain('test-app-id');
    // The Cashfree call carried exactly ₹1 (100 paise) as 1.00.
    const sent = JSON.parse(String(lastCashfreeInit?.init.body));
    expect(sent.order_amount).toBe(1);
    expect(sent.order_currency).toBe('INR');
    expect(sent.customer_details.customer_id).toBe('owner');
    expect(lastCashfreeInit?.init.headers['x-api-version']).toBe('2026-01-01');
    expect(prisma.paymentOrder.create).toHaveBeenCalledTimes(1);
  });

  it('rejects a replayed idempotency key with 409', async () => {
    prisma.idempotencyKey.findFirst.mockResolvedValue({
      id: 'idem_1',
      user_id: 'owner',
      key: 'replayed-key',
      endpoint: 'POST /api/payments/order',
      created_at: new Date(),
    });
    await session(request(app.getHttpServer()).post('/api/payments/order'))
      .set('x-idempotency-key', 'replayed-key')
      .send({ amountMinor: 100 })
      .expect(409);
    expect(prisma.paymentOrder.create).not.toHaveBeenCalled();
  });

  it('rejects webhooks without a signature', async () => {
    await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(webhookPayload))
      .expect(401);
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it('rejects webhooks with a bad signature', async () => {
    const raw = JSON.stringify(webhookPayload);
    await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set(
        'x-webhook-signature',
        'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      )
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(401);
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it('applies a valid PAYMENT_SUCCESS webhook and marks the order PAID', async () => {
    seedActiveOrder();
    const raw = JSON.stringify(webhookPayload);
    const response = await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
    expect(response.body.received).toBe(true);
    expect(response.body.status).toBe('PAID');
    expect(prisma.payment.create).toHaveBeenCalledTimes(1);
    const created = prisma.payment.create.mock.calls[0][0].data;
    expect(created.cf_payment_id).toBe('9876543210');
    expect(created.amount_minor).toBe(50000);
    expect(created.method).toBe('upi');
    expect(currentOrder?.status).toBe('PAID');
  });

  it('acknowledges a retried webhook without applying it twice', async () => {
    seedActiveOrder();
    prisma.payment.findUnique.mockResolvedValue({
      id: 'pay_1',
      cf_payment_id: '9876543210',
      status: 'SUCCESS',
    });
    const raw = JSON.stringify(webhookPayload);
    const response = await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
    expect(response.body.duplicate).toBe(true);
    expect(prisma.payment.create).not.toHaveBeenCalled();
    expect(prisma.paymentOrder.update).not.toHaveBeenCalled();
  });

  it('records but does not honour an amount-mismatched webhook', async () => {
    seedActiveOrder();
    const mismatched = {
      ...webhookPayload,
      data: {
        ...webhookPayload.data,
        payment: {
          ...webhookPayload.data.payment,
          payment_amount: 499,
        },
      },
    };
    const raw = JSON.stringify(mismatched);
    const response = await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
    expect(response.body.ignored).toBe('amount mismatch');
    expect(prisma.payment.create).toHaveBeenCalledTimes(1);
    expect(currentOrder?.status).toBe('ACTIVE');
  });

  it('acknowledges a webhook for an unknown order without applying it', async () => {
    currentOrder = null;
    const raw = JSON.stringify(webhookPayload);
    const response = await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
    expect(response.body.ignored).toBe('unknown order');
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it('returns 404 for a status lookup of another user’s order', async () => {
    seedActiveOrder();
    await session(
      request(app.getHttpServer()).get('/api/payments/fv_other/status'),
    ).expect(404);
  });

  it('heals a stored ACTIVE order from the live PAID status', async () => {
    seedActiveOrder();
    const response = await session(
      request(app.getHttpServer()).get('/api/payments/fv_testorder/status'),
    ).expect(200);
    expect(response.body.status).toBe('PAID');
    expect(response.body.live).toBe(true);
    expect(response.body.liveStatus).toBe('PAID');
    expect(currentOrder?.status).toBe('PAID');
  });

  it('falls back to the stored status when the live fetch fails', async () => {
    seedActiveOrder();
    cashfreeShouldFail = true;
    const response = await session(
      request(app.getHttpServer()).get('/api/payments/fv_testorder/status'),
    ).expect(200);
    expect(response.body.status).toBe('ACTIVE');
    expect(response.body.live).toBe(false);
    expect(response.body.liveStatus).toBeNull();
  });

  // ---- Week 8: webhook edge cases ----

  const failedPayload = {
    ...webhookPayload,
    data: {
      ...webhookPayload.data,
      payment: {
        ...webhookPayload.data.payment,
        cf_payment_id: 1111111111,
        payment_status: 'FAILED',
      },
    },
    type: 'PAYMENT_FAILED',
  };

  const sendWebhook = async (payload: unknown) => {
    const raw = JSON.stringify(payload);
    return request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
  };

  const topUpCredits = () =>
    prisma.walletLedger.create.mock.calls.filter(
      (call: any) => call[0].data.kind === 'TOP_UP',
    );

  it('ignores a failure webhook that arrives after the order was paid', async () => {
    currentOrder = {
      ...storedOrder(),
      purpose: 'wallet_topup',
      status: 'PAID',
    };
    const response = await sendWebhook(failedPayload);
    expect(response.body.status).toBe('PAID');
    expect(currentOrder?.status).toBe('PAID');
    expect(topUpCredits()).toHaveLength(0);
  });

  it('settles and credits a successful retry after a failed attempt', async () => {
    currentOrder = { ...storedOrder(), purpose: 'wallet_topup' };
    await sendWebhook(failedPayload);
    expect(currentOrder?.status).toBe('FAILED');
    expect(topUpCredits()).toHaveLength(0);
    const response = await sendWebhook(webhookPayload);
    expect(response.body.status).toBe('PAID');
    expect(currentOrder?.status).toBe('PAID');
    expect(topUpCredits()).toHaveLength(1);
    expect(topUpCredits()[0][0].data.amount_minor).toBe(50000);
  });

  it('heals a stored FAILED order when Cashfree reports PAID, but never expires it', async () => {
    currentOrder = { ...storedOrder(), status: 'FAILED' };
    await session(
      request(app.getHttpServer()).get('/api/payments/fv_testorder/status'),
    ).expect(200);
    expect(currentOrder?.status).toBe('PAID');

    currentOrder = { ...storedOrder(), status: 'FAILED' };
    liveOrderStatus = 'EXPIRED';
    await session(
      request(app.getHttpServer()).get('/api/payments/fv_testorder/status'),
    ).expect(200);
    expect(currentOrder?.status).toBe('FAILED');
  });

  it('lets only one of a racing webhook and sweeper settle the order', async () => {
    // The webhook settled the order; the sweeper still holds its older
    // ACTIVE copy. Its conditional update matches nothing, so it heals
    // nothing and applies no second effect.
    const stale = storedOrder();
    currentOrder = { ...stale, purpose: 'wallet_topup', status: 'PAID' };
    const service = app.get(PaymentsService);
    const result = await service.syncOrderWithGateway(stale as never);
    expect(result.healed).toBeNull();
    expect(result.order.status).toBe('PAID');
    expect(topUpCredits()).toHaveLength(0);
  });

  it('expires an abandoned checkout through the gateway sync', async () => {
    currentOrder = { ...storedOrder(), purpose: 'wallet_topup' };
    liveOrderStatus = 'EXPIRED';
    const service = app.get(PaymentsService);
    const result = await service.syncOrderWithGateway(currentOrder as never);
    expect(result.healed).toBe('EXPIRED');
    expect(currentOrder?.status).toBe('EXPIRED');
    expect(topUpCredits()).toHaveLength(0);
  });

  // ---- Phase B/C/E ----

  it('returns the public payment config without any secret', async () => {
    const response = await session(
      request(app.getHttpServer()).get('/api/payments/config'),
    ).expect(200);
    expect(response.body.configured).toBe(true);
    // CASHFREE_ENV is unset in this spec's config, and the client
    // defaults to production — the default is pinned here, not a
    // sandbox assumption.
    expect(response.body.environment).toBe('production');
    expect(response.body.proConfigured).toBe(false);
    expect(response.body.payoutsConfigured).toBe(false);
    expect(response.body.mockPaymentsEnabled).toBe(false);
    expect(response.body.demoProPlan).toBeNull();
    expect(response.text).not.toContain(TEST_SECRET);
  });

  it('returns an empty wallet until a top-up is credited', async () => {
    const response = await session(
      request(app.getHttpServer()).get('/api/payments/wallet'),
    ).expect(200);
    expect(response.body.balanceMinor).toBe(0);
    expect(response.body.entries).toEqual([]);
  });

  it('refuses a wallet top-up until the email is verified (week 2)', async () => {
    emailVerified = false;
    for (const path of ['/api/payments/topup', '/api/payments/mock/topup']) {
      const response = await session(request(app.getHttpServer()).post(path))
        .send({ amountMinor: 50000 })
        .expect(403);
      expect(response.body.message).toMatch(/Confirm your email address/);
    }
    expect(prisma.paymentOrder.create).not.toHaveBeenCalled();
  });

  it('creates a wallet top-up order and rejects out-of-range amounts', async () => {
    const response = await session(
      request(app.getHttpServer()).post('/api/payments/topup'),
    )
      .send({ amountMinor: 50000 })
      .expect(201);
    expect(response.body.status).toBe('ACTIVE');
    expect(response.body.paymentSessionId).toBe('session_test_123');
    const created = prisma.paymentOrder.create.mock.calls[0][0].data;
    expect(created.purpose).toBe('wallet_topup');
    expect(created.amount_minor).toBe(50000);
    for (const body of [{ amountMinor: 50 }, { amountMinor: 10000001 }]) {
      await session(request(app.getHttpServer()).post('/api/payments/topup'))
        .send(body)
        .expect(400);
    }
  });

  it('turns a database connection blip during top-up into a friendly 503', async () => {
    prisma.paymentOrder.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Can't reach database server", {
        code: 'P1001',
        clientVersion: '6.16.3',
      }),
    );
    const response = await session(
      request(app.getHttpServer()).post('/api/payments/topup'),
    )
      .send({ amountMinor: 5000 })
      .expect(503);
    expect(response.body.message).toBe(
      'The database is waking up. Please try again in a few seconds.',
    );
    expect(prisma.paymentOrder.create).toHaveBeenCalledTimes(1);
  });

  it('turns a non-KnownRequest Prisma throw into the same friendly 503', async () => {
    const blip = new Error('Unknown request error');
    blip.name = 'PrismaClientUnknownRequestError';
    prisma.user.findUnique.mockRejectedValueOnce(blip);
    const response = await session(
      request(app.getHttpServer()).post('/api/payments/topup'),
    )
      .send({ amountMinor: 5000 })
      .expect(503);
    expect(response.body.message).toBe(
      'The database is waking up. Please try again in a few seconds.',
    );
  });

  it('still surfaces a Cashfree rejection as 502 with its own message', async () => {
    cashfreeShouldFail = true;
    const response = await session(
      request(app.getHttpServer()).post('/api/payments/order'),
    )
      .send({ amountMinor: 100 })
      .expect(502);
    expect(response.body.message).toBe('Cashfree rejected the request: boom');
  });

  it('credits the wallet on a top-up webhook and credits nothing for an abandoned order', async () => {
    // Abandoned checkout: the order exists, no webhook arrives, the
    // wallet stays empty — nothing is credited on order creation.
    await session(request(app.getHttpServer()).post('/api/payments/topup'))
      .send({ amountMinor: 50000 })
      .expect(201);
    expect(prisma.walletLedger.create).not.toHaveBeenCalled();

    currentOrder = { ...storedOrder(), purpose: 'wallet_topup' };
    const raw = JSON.stringify(webhookPayload);
    const response = await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
    expect(response.body.status).toBe('PAID');
    const credit = prisma.walletLedger.create.mock.calls.find(
      (call: any) => call[0].data.kind === 'TOP_UP',
    );
    expect(credit).toBeDefined();
    expect(credit[0].data.amount_minor).toBe(50000);
    expect(credit[0].data.payment_id).toBe('pay_1');
    const topUpRow = prisma.userTransaction.create.mock.calls.find(
      (call: any) => call[0].data.name === 'Wallet top-up',
    );
    expect(topUpRow).toBeDefined();
    expect(Number(topUpRow[0].data.amount)).toBe(500);
  });

  it('applies the effect when the status check healed the order before its webhook', async () => {
    // P1 audit: GET /status sees Cashfree PAID first and heals the
    // order with no Payment row to work from, so it applies nothing.
    // The webhook that arrives afterwards must still credit the wallet.
    currentOrder = {
      ...storedOrder(),
      purpose: 'wallet_topup',
      status: 'PAID',
    };
    prisma.payment.findFirst.mockResolvedValue(null);
    const raw = JSON.stringify(webhookPayload);
    await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
    const credit = prisma.walletLedger.create.mock.calls.find(
      (call: any) => call[0].data.kind === 'TOP_UP',
    );
    expect(credit).toBeDefined();
    expect(credit[0].data.amount_minor).toBe(50000);
  });

  it('does not re-apply the effect for a second success on an already-paid order', async () => {
    currentOrder = {
      ...storedOrder(),
      purpose: 'wallet_topup',
      status: 'PAID',
    };
    prisma.payment.findFirst.mockResolvedValue({
      id: 'pay_earlier',
      status: 'SUCCESS',
    });
    const raw = JSON.stringify(webhookPayload);
    await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
    const credit = prisma.walletLedger.create.mock.calls.find(
      (call: any) => call[0].data.kind === 'TOP_UP',
    );
    expect(credit).toBeUndefined();
  });

  it('funds a goal from the wallet and refuses when the balance is short', async () => {
    currentGoal = { id: 'goal_1', target_amount: '10000' };
    ledgerEntries = [
      { id: 'wl_1', kind: 'TOP_UP', amount_minor: 100000, payment_id: 'pay_0' },
    ];
    const response = await session(
      request(app.getHttpServer()).post(
        '/api/payments/goals/goal_1/contribute',
      ),
    )
      .send({ amountMinor: 50000, source: 'wallet' })
      .expect(201);
    expect(response.body.source).toBe('wallet');
    expect(response.body.goalId).toBe('goal_1');
    const debit = prisma.walletLedger.create.mock.calls.find(
      (call: any) => call[0].data.kind === 'GOAL_CONTRIBUTION',
    );
    expect(debit).toBeDefined();
    expect(debit[0].data.amount_minor).toBe(-50000);
    expect(activity.recordContribution).toHaveBeenCalledTimes(1);

    // Same goal, empty wallet: the debit fails the whole request.
    ledgerEntries = [];
    await session(
      request(app.getHttpServer()).post(
        '/api/payments/goals/goal_1/contribute',
      ),
    )
      .send({ amountMinor: 100, source: 'wallet' })
      .expect(400);
  });

  it('funds a goal by checkout and applies the contribution on webhook success', async () => {
    currentGoal = { id: 'goal_1', target_amount: '10000' };
    const response = await session(
      request(app.getHttpServer()).post(
        '/api/payments/goals/goal_1/contribute',
      ),
    )
      .send({ amountMinor: 50000, source: 'checkout' })
      .expect(201);
    expect(response.body.status).toBe('ACTIVE');
    const created = prisma.paymentOrder.create.mock.calls[0][0].data;
    expect(created.purpose).toBe('goal_contribution');
    expect(created.reference_id).toBe('goal_1');

    currentOrder = {
      ...storedOrder(),
      purpose: 'goal_contribution',
      reference_id: 'goal_1',
    };
    const raw = JSON.stringify(webhookPayload);
    await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
    expect(activity.recordContribution).toHaveBeenCalledTimes(1);
    expect(prisma.userGoalContribution.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { payment_id: 'pay_1' } }),
    );
  });

  it('collects a bill fund by checkout and marks the bill funded on webhook success', async () => {
    currentBill = {
      id: 'bill_1',
      amount: '500.00',
      payment_status: 'UNFUNDED',
      recurrence: 'once',
    };
    const response = await session(
      request(app.getHttpServer()).post('/api/payments/bills/bill_1/fund'),
    )
      .send({})
      .expect(201);
    expect(response.body.status).toBe('ACTIVE');
    const created = prisma.paymentOrder.create.mock.calls[0][0].data;
    expect(created.purpose).toBe('bill_fund');
    expect(created.amount_minor).toBe(50000);

    currentOrder = {
      ...storedOrder(),
      purpose: 'bill_fund',
      reference_id: 'bill_1',
    };
    const raw = JSON.stringify(webhookPayload);
    await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signWebhook(raw))
      .set('x-webhook-timestamp', '1617695238078')
      .send(raw)
      .expect(200);
    expect(activity.recordPayment).toHaveBeenCalledTimes(1);
    expect(prisma.userBill.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ payment_status: 'FUNDED' }),
      }),
    );
  });

  it('refuses to fund a bill that is already funded', async () => {
    currentBill = {
      id: 'bill_1',
      amount: '500.00',
      payment_status: 'FUNDED',
      recurrence: 'once',
    };
    await session(
      request(app.getHttpServer()).post('/api/payments/bills/bill_1/fund'),
    )
      .send({})
      .expect(409);
  });

  it('refuses a subscription create while no Pro plan is configured', async () => {
    const response = await session(
      request(app.getHttpServer()).post('/api/payments/subscription/create'),
    )
      .send({})
      .expect(503);
    expect(response.body.message).toContain('Pro pricing is not configured');
  });

  it('returns the subscription status from the service', async () => {
    subscriptions.status.mockResolvedValue({
      proConfigured: false,
      proPlanId: null,
      subscription: null,
    });
    const response = await session(
      request(app.getHttpServer()).get('/api/payments/subscription/status'),
    ).expect(200);
    expect(response.body.proConfigured).toBe(false);
    expect(response.body.subscription).toBeNull();
  });

  it('requests a refund as PENDING and executes it only on confirm', async () => {
    currentOrder = { ...storedOrder(), status: 'PAID' };
    prisma.payment.findUnique.mockResolvedValue({
      id: 'pay_1',
      status: 'SUCCESS',
      amount_minor: 50000,
      currency: 'INR',
      payment_order_id: 'po_1',
    });
    const requested = await session(
      request(app.getHttpServer()).post('/api/payments/refunds'),
    )
      .send({ paymentId: 'pay_1' })
      .expect(201);
    expect(requested.body.status).toBe('PENDING');
    expect(requested.body.refundId).toMatch(/^fv_rf_[0-9a-f]{32}$/);
    // The request alone moves no money at Cashfree.
    expect(lastCashfreeInit).toBeNull();

    prisma.refund.findUnique.mockResolvedValue({
      id: 'rf_1',
      refund_id: requested.body.refundId,
      user_id: 'owner',
      payment_id: 'pay_1',
      amount_minor: 50000,
      currency: 'INR',
      status: 'PENDING',
      reason: null,
      cf_refund_id: null,
      reversal_applied: false,
    });
    const confirmed = await session(
      request(app.getHttpServer()).post(
        `/api/payments/refunds/${requested.body.refundId}/confirm`,
      ),
    ).expect(201);
    expect(confirmed.body.status).toBe('SUCCESS');
    expect(confirmed.body.cfRefundId).toBe('cf_rf_1');
    expect(String(lastCashfreeInit?.url)).toContain('/refunds');
  });

  it('refuses to refund a wallet top-up that was already spent (week 9)', async () => {
    currentOrder = {
      ...storedOrder(),
      purpose: 'wallet_topup',
      status: 'PAID',
    };
    prisma.payment.findUnique.mockResolvedValue({
      id: 'pay_1',
      status: 'SUCCESS',
      amount_minor: 50000,
      currency: 'INR',
      payment_order_id: 'po_1',
    });
    // ₹500 topped up, ₹400 already spent on a goal: ₹100 left.
    ledgerEntries = [
      { id: 'l1', kind: 'TOP_UP', amount_minor: 50000, payment_id: 'pay_1' },
      {
        id: 'l2',
        kind: 'GOAL_CONTRIBUTION',
        amount_minor: -40000,
        payment_id: null,
      },
    ];
    const refused = await session(
      request(app.getHttpServer()).post('/api/payments/refunds'),
    )
      .send({ paymentId: 'pay_1' })
      .expect(400);
    expect(refused.body.message).toContain('₹100.00');
    expect(prisma.refund.create).not.toHaveBeenCalled();
    // The unspent part can still be refunded.
    await session(request(app.getHttpServer()).post('/api/payments/refunds'))
      .send({ paymentId: 'pay_1', amountMinor: 10000 })
      .expect(201);
  });

  it('refuses a payout while Payouts are unconfigured and pays when configured', async () => {
    ledgerEntries = [
      { id: 'wl_1', kind: 'TOP_UP', amount_minor: 100000, payment_id: 'pay_0' },
    ];
    await session(request(app.getHttpServer()).post('/api/payments/reimburse'))
      .send({
        amountMinor: 5000,
        mode: 'upi',
        beneName: 'Test',
        beneVpa: 'test@upi',
      })
      .expect(503);

    payouts.configured = true;
    const response = await session(
      request(app.getHttpServer()).post('/api/payments/reimburse'),
    )
      .send({
        amountMinor: 5000,
        mode: 'upi',
        beneName: 'Test',
        beneVpa: 'test@upi',
      })
      .expect(201);
    expect(response.body.transferId).toMatch(/^fv_pay_[0-9a-f]{28}$/);
    expect(response.body.status).toBe('SUCCESS');
    expect(response.body.cfReferenceId).toBe('cf_ref_123');
    const debit = prisma.walletLedger.create.mock.calls.find(
      (call: any) => call[0].data.kind === 'PAYOUT',
    );
    expect(debit).toBeDefined();
    expect(debit[0].data.amount_minor).toBe(-5000);
  });

  it('returns billing history grouped by kind', async () => {
    const response = await session(
      request(app.getHttpServer()).get('/api/payments/history'),
    ).expect(200);
    expect(response.body.orders).toEqual([]);
    expect(response.body.payments).toEqual([]);
    expect(response.body.refunds).toEqual([]);
    expect(response.body.payouts).toEqual([]);
    expect(response.body.subscriptions).toEqual([]);
  });
});
