import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { CashfreeClient } from './cashfree.client';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionService } from './subscriptions.service';

const TEST_SECRET = 'test-subscription-webhook-secret-0123456789abcdef';

/**
 * Pro subscriptions (Cashfree Phase B) — the real SubscriptionService
 * against a mocked Prisma client and a mocked Cashfree client.
 *
 * Covers the price rule (no plan configured → honest 503, never a
 * made-up price), the one-active-subscription rule, the AI gate
 * (402 only when a plan is configured), reconciliation healing a
 * missed webhook, and the subscription webhook (status change +
 * charge dedupe). Cashfree's own HTTP shape is covered in
 * cashfree.client.spec.ts.
 */
describe('SubscriptionService', () => {
  let service: SubscriptionService;

  const storedSubscription = () => ({
    id: 'sub_1',
    user_id: 'owner',
    subscription_id: 'fv_sub_test',
    cf_subscription_id: 'cf_sub_123',
    plan_id: 'plan_123',
    plan_amount_minor: 49900,
    status: 'ACTIVE',
    created_at: new Date(),
    updated_at: new Date(),
    cancelled_at: null,
  });

  let currentSubscription: ReturnType<typeof storedSubscription> | null;
  let charges: Array<Record<string, unknown>>;

  const prisma = {
    user: { findUnique: jest.fn() },
    subscription: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    subscriptionPayment: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  const cashfree = {
    configured: true,
    proConfigured: false,
    proPlanId: undefined as string | undefined,
    subscriptionCronSecret: 'test-sub-cron-secret',
    createSubscription: jest.fn(),
    fetchSubscription: jest.fn(),
    manageSubscription: jest.fn(),
    fetchSubscriptionPayments: jest.fn(),
    verifyWebhookSignature: jest.fn(
      (
        signature: string | undefined,
        timestamp: string | undefined,
        body: Buffer | string,
      ) => {
        if (!signature || !timestamp) return false;
        const raw = typeof body === 'string' ? body : body.toString('utf8');
        const expected = createHmac('sha256', TEST_SECRET)
          .update(timestamp + raw)
          .digest('base64');
        return signature === expected;
      },
    ),
  };

  const config = {
    get: jest.fn((key: string) =>
      key === 'BETTER_AUTH_URL' ? 'http://localhost:3000' : undefined,
    ),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    currentSubscription = null;
    charges = [];
    cashfree.proConfigured = false;
    cashfree.proPlanId = undefined;
    prisma.user.findUnique.mockResolvedValue({
      id: 'owner',
      name: 'Test User',
      email: 'test@example.com',
    });
    prisma.subscription.findFirst.mockImplementation(
      async () => currentSubscription,
    );
    prisma.subscription.findUnique.mockImplementation(async (args: any) => {
      if (!currentSubscription) return null;
      return args.where.subscription_id === currentSubscription.subscription_id
        ? currentSubscription
        : null;
    });
    prisma.subscription.create.mockImplementation(async (args: any) => {
      currentSubscription = {
        ...args.data,
        id: 'sub_1',
        plan_amount_minor: null,
        created_at: new Date(),
        updated_at: new Date(),
        cancelled_at: null,
      };
      return currentSubscription;
    });
    prisma.subscription.update.mockImplementation(async (args: any) => {
      currentSubscription = { ...currentSubscription, ...args.data };
      return currentSubscription;
    });
    prisma.subscription.findMany.mockImplementation(async () =>
      currentSubscription ? [currentSubscription] : [],
    );
    prisma.subscriptionPayment.findUnique.mockImplementation(
      async (args: any) =>
        charges.find(
          (charge) => charge.cf_payment_id === args.where.cf_payment_id,
        ) ?? null,
    );
    prisma.subscriptionPayment.create.mockImplementation(async (args: any) => {
      const charge = { ...args.data, id: `sp_${charges.length + 1}` };
      charges.push(charge);
      return charge;
    });
    prisma.subscriptionPayment.update.mockImplementation(async (args: any) => {
      const charge = charges.find((item) => item.id === args.where.id);
      if (charge) Object.assign(charge, args.data);
      return charge;
    });
    cashfree.createSubscription.mockResolvedValue({
      cfSubscriptionId: 'cf_sub_123',
      subscriptionSessionId: 'sub_session_123',
      status: 'INITIALIZED',
    });
    cashfree.fetchSubscription.mockResolvedValue({
      status: 'ACTIVE',
      planAmount: 499,
    });
    cashfree.manageSubscription.mockResolvedValue({ status: 'CANCELLED' });
    cashfree.fetchSubscriptionPayments.mockResolvedValue([]);
  });

  beforeAll(() => {
    service = new SubscriptionService(
      prisma as unknown as PrismaService,
      cashfree as unknown as CashfreeClient,
      config as unknown as ConfigService,
    );
  });

  it('refuses to create a subscription while no Pro plan is configured', async () => {
    await expect(service.create('owner')).rejects.toMatchObject({
      status: 503,
    });
    expect(cashfree.createSubscription).not.toHaveBeenCalled();
    expect(prisma.subscription.create).not.toHaveBeenCalled();
  });

  it('creates a subscription from the configured plan and returns the session id', async () => {
    cashfree.proConfigured = true;
    cashfree.proPlanId = 'plan_123';
    const created = await service.create('owner');
    expect(created.subscriptionId).toMatch(/^fv_sub_[0-9a-f]{32}$/);
    expect(created.subscriptionSessionId).toBe('sub_session_123');
    expect(created.status).toBe('INITIALIZED');
    expect(cashfree.createSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ planId: 'plan_123' }),
    );
    expect(currentSubscription?.plan_id).toBe('plan_123');
  });

  it('refuses a second subscription while one is active', async () => {
    cashfree.proConfigured = true;
    cashfree.proPlanId = 'plan_123';
    currentSubscription = storedSubscription();
    await expect(service.create('owner')).rejects.toMatchObject({
      status: 409,
    });
    expect(cashfree.createSubscription).not.toHaveBeenCalled();
  });

  it('never gates AI while no plan is configured, and gates it once one is', async () => {
    // No plan: AI stays exactly as-is for everyone.
    await expect(
      service.requireProIfConfigured('owner'),
    ).resolves.toBeUndefined();
    cashfree.proConfigured = true;
    // Plan configured, no subscription: 402 PRO_REQUIRED.
    await expect(service.requireProIfConfigured('owner')).rejects.toMatchObject(
      {
        status: 402,
      },
    );
    // Plan configured + ACTIVE subscription: allowed.
    currentSubscription = storedSubscription();
    await expect(
      service.requireProIfConfigured('owner'),
    ).resolves.toBeUndefined();
  });

  it('reconciles a stored INITIALIZED subscription to live ACTIVE', async () => {
    currentSubscription = { ...storedSubscription(), status: 'INITIALIZED' };
    const status = await service.status('owner');
    expect(status.subscription?.status).toBe('ACTIVE');
    expect(status.subscription?.planAmountMinor).toBe(49900);
    expect(currentSubscription?.status).toBe('ACTIVE');
  });

  it('leaves the stored row untouched when the live fetch fails', async () => {
    currentSubscription = { ...storedSubscription(), status: 'INITIALIZED' };
    cashfree.fetchSubscription.mockRejectedValue(new Error('boom'));
    const status = await service.status('owner');
    expect(status.subscription?.status).toBe('INITIALIZED');
  });

  it('applies a status-change webhook and normalises CUSTOMER_CANCELLED', async () => {
    currentSubscription = storedSubscription();
    const payload = JSON.stringify({
      type: 'SUBSCRIPTION_STATUS_CHANGED',
      data: {
        subscription: {
          subscription_id: 'fv_sub_test',
          subscription_status: 'CUSTOMER_CANCELLED',
        },
      },
    });
    const signature = createHmac('sha256', TEST_SECRET)
      .update('1617695238078' + payload)
      .digest('base64');
    const response = await service.handleWebhook(
      Buffer.from(payload),
      signature,
      '1617695238078',
    );
    expect(response.status).toBe('CANCELLED');
    expect(currentSubscription?.status).toBe('CANCELLED');
    expect(currentSubscription?.cancelled_at).not.toBeNull();
  });

  it('records a subscription charge once and dedupes the retry', async () => {
    currentSubscription = storedSubscription();
    const payload = JSON.stringify({
      type: 'SUBSCRIPTION_PAYMENT_SUCCESS',
      data: {
        subscription_id: 'fv_sub_test',
        payment: {
          cf_payment_id: 'cf_pay_1',
          subscription_payment_amount: 499,
        },
      },
    });
    const signature = createHmac('sha256', TEST_SECRET)
      .update('1617695238078' + payload)
      .digest('base64');
    const first = await service.handleWebhook(
      Buffer.from(payload),
      signature,
      '1617695238078',
    );
    expect(first.status).toBe('SUCCESS');
    const second = await service.handleWebhook(
      Buffer.from(payload),
      signature,
      '1617695238078',
    );
    expect(second.duplicate).toBe(true);
    expect(charges).toHaveLength(1);
    expect(charges[0].amount_minor).toBe(49900);
  });

  it('rejects a subscription webhook with a bad signature', async () => {
    currentSubscription = storedSubscription();
    await expect(
      service.handleWebhook(
        Buffer.from(JSON.stringify({ type: 'SUBSCRIPTION_STATUS_CHANGED' })),
        'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
        '1617695238078',
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(prisma.subscription.update).not.toHaveBeenCalled();
  });
});
