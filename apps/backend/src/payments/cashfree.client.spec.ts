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
