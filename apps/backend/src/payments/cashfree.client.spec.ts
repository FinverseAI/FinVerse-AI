import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import {
  resolveCashfreeConfig,
  CASHFREE_API_VERSION,
  CASHFREE_PROD_BASE_URL,
  CASHFREE_SANDBOX_BASE_URL,
} from './cashfree.config';
import {
  CashfreeClient,
  verifyCashfreeWebhookSignature,
} from './cashfree.client';

/**
 * Cashfree config resolution + webhook signature verification.
 *
 * The signature vector below is a fixed HMAC-SHA256 computed over a
 * dummy test secret (`test-secret-key`) — it is hardcoded, not
 * recomputed by the code under test, so the test actually pins the
 * algorithm. No real key is used anywhere in this file.
 */
describe('resolveCashfreeConfig', () => {
  const get = (values: Record<string, string | undefined>) => (key: string) =>
    values[key];

  it('defaults to production with no keys and reports unconfigured', () => {
    const config = resolveCashfreeConfig(get({}));
    expect(config.configured).toBe(false);
    expect(config.environment).toBe('production');
    expect(config.baseUrl).toBe(CASHFREE_PROD_BASE_URL);
    expect(config.apiVersion).toBe(CASHFREE_API_VERSION);
    expect(config.appId).toBeUndefined();
    expect(config.secretKey).toBeUndefined();
  });

  it('resolves sandbox when CASHFREE_ENV=sandbox', () => {
    const config = resolveCashfreeConfig(
      get({
        CASHFREE_ENV: 'sandbox',
        CASHFREE_APP_ID: 'app-id',
        CASHFREE_SECRET_KEY: 'secret',
      }),
    );
    expect(config.configured).toBe(true);
    expect(config.environment).toBe('sandbox');
    expect(config.baseUrl).toBe(CASHFREE_SANDBOX_BASE_URL);
  });

  it('fails loudly on a half-configured key pair', () => {
    expect(() =>
      resolveCashfreeConfig(get({ CASHFREE_APP_ID: 'app-id' })),
    ).toThrow('must be set together');
    expect(() =>
      resolveCashfreeConfig(get({ CASHFREE_SECRET_KEY: 'secret' })),
    ).toThrow('must be set together');
  });

  it('fails loudly on an unknown CASHFREE_ENV value', () => {
    expect(() =>
      resolveCashfreeConfig(get({ CASHFREE_ENV: 'staging' })),
    ).toThrow('must be "production" or "sandbox"');
  });
});

describe('verifyCashfreeWebhookSignature', () => {
  const timestamp = '1617695238078';
  const body =
    '{"data":{"order":{"order_id":"order_1234","order_amount":500},"payment":{"cf_payment_id":9876543210,"payment_status":"SUCCESS","payment_amount":500}},"type":"PAYMENT_SUCCESS"}';
  const secret = 'test-secret-key';
  // Precomputed with node:crypto over timestamp + body with the secret
  // above — hardcoded so the test pins the algorithm, not itself.
  const signature = 'KKNLWF1RL0OwKEKTEg278gVnQhjY2gHbFgyx1XTkY2U=';

  it('accepts a signature Cashfree would send', () => {
    expect(
      verifyCashfreeWebhookSignature(signature, timestamp, body, secret),
    ).toBe(true);
  });

  it('accepts a Buffer raw body', () => {
    expect(
      verifyCashfreeWebhookSignature(
        signature,
        timestamp,
        Buffer.from(body, 'utf8'),
        secret,
      ),
    ).toBe(true);
  });

  it('rejects a tampered body', () => {
    expect(
      verifyCashfreeWebhookSignature(
        signature,
        timestamp,
        body.replace('500', '501'),
        secret,
      ),
    ).toBe(false);
  });

  it('rejects a wrong signature', () => {
    expect(
      verifyCashfreeWebhookSignature(
        'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
        timestamp,
        body,
        secret,
      ),
    ).toBe(false);
  });

  it('rejects a wrong secret', () => {
    expect(
      verifyCashfreeWebhookSignature(signature, timestamp, body, 'other'),
    ).toBe(false);
  });

  it('fails closed on missing headers or secret', () => {
    expect(
      verifyCashfreeWebhookSignature(undefined, timestamp, body, secret),
    ).toBe(false);
    expect(
      verifyCashfreeWebhookSignature(signature, undefined, body, secret),
    ).toBe(false);
    expect(
      verifyCashfreeWebhookSignature(signature, timestamp, body, undefined),
    ).toBe(false);
  });

  it('matches an independently computed HMAC for a second vector', () => {
    const secondBody = '{"type":"PAYMENT_FAILED","data":{}}';
    const secondTimestamp = '1700000000000';
    const expected = createHmac('sha256', secret)
      .update(secondTimestamp + secondBody)
      .digest('base64');
    expect(
      verifyCashfreeWebhookSignature(
        expected,
        secondTimestamp,
        secondBody,
        secret,
      ),
    ).toBe(true);
  });
});

describe('CashfreeClient without keys', () => {
  const unconfigured = new CashfreeClient({
    get: () => undefined,
  } as unknown as ConfigService);

  it('reports unconfigured and refuses to create an order', async () => {
    expect(unconfigured.configured).toBe(false);
    await expect(
      unconfigured.createOrder({
        orderId: 'fv_test',
        amountMinor: 100,
        currency: 'INR',
        customerId: 'owner',
      }),
    ).rejects.toThrow('not configured');
  });

  it('fails webhook verification closed without a secret', () => {
    expect(unconfigured.verifyWebhookSignature('sig', 'ts', '{}')).toBe(false);
  });
});

describe('CashfreeClient subscriptions and refunds (mocked fetch)', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();
  const client = new CashfreeClient({
    get: (key: string) =>
      ({
        CASHFREE_APP_ID: 'test-app-id',
        CASHFREE_SECRET_KEY: 'test-secret-key',
        CASHFREE_ENV: 'sandbox',
      })[key],
  } as unknown as ConfigService);

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  it('creates a subscription at POST /pg/subscriptions with the plan id', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        subscription_id: 'fv_sub_test',
        cf_subscription_id: 'cf_sub_123',
        subscription_session_id: 'sub_session_123',
        subscription_status: 'INITIALIZED',
      }),
    );
    const created = await client.createSubscription({
      subscriptionId: 'fv_sub_test',
      planId: 'plan_123',
      customerId: 'owner',
      customerEmail: 'test@example.com',
      returnUrl: 'http://localhost:3000/settings?subscription=return',
    });
    expect(created.subscriptionSessionId).toBe('sub_session_123');
    expect(created.cfSubscriptionId).toBe('cf_sub_123');
    expect(created.status).toBe('INITIALIZED');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${CASHFREE_SANDBOX_BASE_URL}/subscriptions`);
    expect(init.method).toBe('POST');
    const sent = JSON.parse(init.body as string);
    expect(sent.plan_details.plan_id).toBe('plan_123');
    expect(sent.customer_details.customer_email).toBe('test@example.com');
    expect(sent.subscription_meta.return_url).toBe(
      'http://localhost:3000/settings?subscription=return',
    );
    expect((init.headers as Record<string, string>)['x-api-version']).toBe(
      '2026-01-01',
    );
  });

  it('fetches a subscription and reads the recurring plan amount', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        subscription_id: 'fv_sub_test',
        subscription_status: 'ACTIVE',
        plan_details: { plan_id: 'plan_123', plan_recurring_amount: 499 },
      }),
    );
    const fetched = await client.fetchSubscription('fv_sub_test');
    expect(fetched.status).toBe('ACTIVE');
    expect(fetched.planAmount).toBe(499);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${CASHFREE_SANDBOX_BASE_URL}/subscriptions/fv_sub_test`);
    expect(init.method).toBe('GET');
  });

  it('fetches a plan and normalises the ₹99 monthly price to paise', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        plan_id: 'finverse_pro_monthly',
        plan_name: 'FinVerse Pro',
        plan_type: 'PERIODIC',
        plan_currency: 'INR',
        plan_recurring_amount: 99,
        plan_max_amount: 99,
        plan_intervals: 1,
        plan_interval_type: 'MONTH',
        plan_status: 'ACTIVE',
      }),
    );
    const plan = await client.fetchPlan('finverse_pro_monthly');
    expect(plan.planId).toBe('finverse_pro_monthly');
    expect(plan.planName).toBe('FinVerse Pro');
    expect(plan.planType).toBe('PERIODIC');
    // ₹99/month → 9900 paise: the price the UI shows comes from
    // this live plan read, never from a hard-coded number.
    expect(plan.recurringAmountMinor).toBe(9900);
    expect(plan.intervalType).toBe('MONTH');
    expect(plan.intervals).toBe(1);
    expect(plan.status).toBe('ACTIVE');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${CASHFREE_SANDBOX_BASE_URL}/plans/finverse_pro_monthly`);
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>)['x-api-version']).toBe(
      '2026-01-01',
    );
  });

  it('fetching a missing plan surfaces Cashfree’s 404 as a 502', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ message: 'Plan not found' }, 404),
    );
    await expect(client.fetchPlan('no_such_plan')).rejects.toThrow(
      'Plan not found',
    );
  });

  it('manages a subscription with the CANCEL action', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        subscription_id: 'fv_sub_test',
        subscription_status: 'CANCELLED',
      }),
    );
    const managed = await client.manageSubscription('fv_sub_test', 'CANCEL');
    expect(managed.status).toBe('CANCELLED');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${CASHFREE_SANDBOX_BASE_URL}/subscriptions/fv_sub_test/manage`,
    );
    expect(JSON.parse(init.body as string)).toEqual({ action: 'CANCEL' });
  });

  it('lists subscription payments and normalises the charge rows', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          cf_payment_id: 'cf_pay_1',
          subscription_payment_amount: 499,
          subscription_payment_status: 'SUCCESS',
          subscription_payment_time: '2026-12-01T10:00:00Z',
        },
      ]),
    );
    const payments = await client.fetchSubscriptionPayments('fv_sub_test');
    expect(payments).toHaveLength(1);
    expect(payments[0].cfPaymentId).toBe('cf_pay_1');
    expect(payments[0].amount).toBe(499);
    expect(payments[0].status).toBe('SUCCESS');
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${CASHFREE_SANDBOX_BASE_URL}/subscriptions/fv_sub_test/payments`,
    );
  });

  it('creates a refund in rupees at POST /pg/orders/{id}/refunds', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        cf_refund_id: 'cf_rf_1',
        refund_id: 'fv_rf_test',
        refund_status: 'SUCCESS',
        refund_amount: 500,
      }),
    );
    const refund = await client.createRefund('fv_testorder', {
      refundId: 'fv_rf_test',
      amountMinor: 50000,
      note: 'Test refund',
    });
    expect(refund.cfRefundId).toBe('cf_rf_1');
    expect(refund.status).toBe('SUCCESS');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${CASHFREE_SANDBOX_BASE_URL}/orders/fv_testorder/refunds`,
    );
    const sent = JSON.parse(init.body as string);
    // refund_amount is in RUPEES (500.00), not paise.
    expect(sent.refund_amount).toBe(500);
    expect(sent.refund_id).toBe('fv_rf_test');
    expect(sent.refund_note).toBe('Test refund');
  });

  it('fetches a refund by its merchant id', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        cf_refund_id: 'cf_rf_1',
        refund_id: 'fv_rf_test',
        refund_status: 'PENDING',
        refund_amount: 500,
      }),
    );
    const refund = await client.fetchRefund('fv_testorder', 'fv_rf_test');
    expect(refund.status).toBe('PENDING');
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${CASHFREE_SANDBOX_BASE_URL}/orders/fv_testorder/refunds/fv_rf_test`,
    );
  });

  it('surfaces Cashfree rejections as 502s with the provider message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ message: 'Refund amount exceeds the payment.' }, 400),
    );
    await expect(
      client.createRefund('fv_testorder', {
        refundId: 'fv_rf_test',
        amountMinor: 50000,
      }),
    ).rejects.toThrow('Refund amount exceeds the payment.');
  });
});
