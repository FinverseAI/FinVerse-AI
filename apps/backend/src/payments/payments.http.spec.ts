import { createHmac } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SessionGuard } from '../auth/session.guard';
import { PrismaService } from '../prisma/prisma.service';
import { CashfreeClient } from './cashfree.client';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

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
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    payment: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    idempotencyKey: {
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
      create: jest.fn(),
    },
    // Runs the writes like a transaction would: the callback receives
    // the client and each write executes in order.
    $transaction: jest.fn(async (fn: unknown): Promise<unknown> => {
      if (typeof fn === 'function') {
        return (fn as (client: unknown) => unknown)(prisma);
      }
      return fn;
    }),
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
        CashfreeClient,
        SessionGuard,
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
    prisma.payment.create.mockImplementation(async (args: any) => ({
      ...args.data,
      id: 'pay_1',
      created_at: new Date(),
      updated_at: new Date(),
    }));
    prisma.payment.findUnique.mockResolvedValue(null);
    prisma.idempotencyKey.findFirst.mockResolvedValue(null);
    prisma.idempotencyKey.deleteMany.mockResolvedValue({ count: 0 });
    prisma.idempotencyKey.create.mockImplementation(async (args: any) => ({
      ...args.data,
      id: 'idem_1',
      created_at: new Date(),
    }));
    global.fetch = jest.fn(async (url: any, init: any) => {
      const urlString = String(url);
      if (urlString.includes('/api/auth/get-session')) {
        return Response.json({
          user: { id: 'owner' },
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
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body));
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
});
