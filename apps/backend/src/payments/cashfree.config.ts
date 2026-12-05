/**
 * Cashfree configuration, resolved from environment variables.
 *
 * Cashfree authenticates every Payment Gateway call with two headers —
 * `x-client-id` (the App ID) and `x-client-secret` (the Secret Key) —
 * plus `x-api-version`. The keys are optional: without them the
 * payment endpoints answer 503 (`configured: false`) instead of
 * crashing, so the rest of the app keeps working — the same degrade-
 * gracefully pattern as the AI config (see ai.config.ts). Set keys in
 * Render env vars, never in the repo, never in a test, never in a log.
 *
 * `CASHFREE_ENV` selects the base URL: `production` (the default) is
 * https://api.cashfree.com/pg, `sandbox` is
 * https://sandbox.cashfree.com/pg. A half-configured pair (only one of
 * App ID / Secret Key set) or an unknown environment fails loudly at
 * resolve time instead of producing calls that Cashfree rejects.
 *
 * API version verified against Cashfree's API reference on 2026-12-05
 * (migrate-from-razorpay reference + subscription webhook FAQ both name
 * 2026-01-01 as the current version).
 */
export const CASHFREE_API_VERSION = '2026-01-01';
export const CASHFREE_PROD_BASE_URL = 'https://api.cashfree.com/pg';
export const CASHFREE_SANDBOX_BASE_URL = 'https://sandbox.cashfree.com/pg';
// Payouts is a SEPARATE Cashfree product with its own base URL and its
// own credentials (from the payout dashboard, not the PG dashboard).
// Verified against Cashfree's Payouts docs on 2026-12-05
// (telr-docs Standard Transfer + Direct Transfer v1 reference).
export const CASHFREE_PAYOUT_PROD_BASE_URL = 'https://payout-api.cashfree.com';
export const CASHFREE_PAYOUT_TEST_BASE_URL =
  'https://payout-gamma.cashfree.com';

export type CashfreeEnvironment = 'production' | 'sandbox';

export interface CashfreeConfig {
  /** True only when both the App ID and the Secret Key are set. */
  configured: boolean;
  baseUrl: string;
  appId: string | undefined;
  secretKey: string | undefined;
  apiVersion: string;
  environment: CashfreeEnvironment;
  /**
   * Cashfree Plan id for the Pro subscription (Phase B). The Plan
   * itself — created in the Cashfree dashboard — holds the price;
   * this code NEVER invents one. Undefined means Pro is not
   * configured yet and subscription creation is refused honestly.
   */
  proPlanId: string | undefined;
  /** True only when CASHFREE_PRO_PLAN_ID is set. */
  proConfigured: boolean;
  /** Cron secret for the subscription reconciliation job (optional). */
  subscriptionCronSecret: string | undefined;
  /** Payouts credentials (separate dashboard) — both or neither. */
  payoutClientId: string | undefined;
  payoutClientSecret: string | undefined;
  /** True only when both Payouts credentials are set. */
  payoutsConfigured: boolean;
  payoutBaseUrl: string;
}

export function resolveCashfreeConfig(
  get: (key: string) => string | undefined,
): CashfreeConfig {
  const environmentRaw = (get('CASHFREE_ENV') ?? 'production')
    .trim()
    .toLowerCase();
  if (environmentRaw !== 'production' && environmentRaw !== 'sandbox') {
    throw new Error('CASHFREE_ENV must be "production" or "sandbox" when set.');
  }
  const environment = environmentRaw as CashfreeEnvironment;
  const appId = get('CASHFREE_APP_ID')?.trim() || undefined;
  const secretKey = get('CASHFREE_SECRET_KEY')?.trim() || undefined;
  if ((appId === undefined) !== (secretKey === undefined)) {
    throw new Error(
      'CASHFREE_APP_ID and CASHFREE_SECRET_KEY must be set together.',
    );
  }
  const proPlanId = get('CASHFREE_PRO_PLAN_ID')?.trim() || undefined;
  const subscriptionCronSecret =
    get('SUBSCRIPTION_CRON_SECRET')?.trim() || undefined;
  const payoutClientId = get('CASHFREE_PAYOUT_CLIENT_ID')?.trim() || undefined;
  const payoutClientSecret =
    get('CASHFREE_PAYOUT_CLIENT_SECRET')?.trim() || undefined;
  if ((payoutClientId === undefined) !== (payoutClientSecret === undefined)) {
    throw new Error(
      'CASHFREE_PAYOUT_CLIENT_ID and CASHFREE_PAYOUT_CLIENT_SECRET must be set together.',
    );
  }
  return {
    configured: appId !== undefined && secretKey !== undefined,
    baseUrl:
      environment === 'sandbox'
        ? CASHFREE_SANDBOX_BASE_URL
        : CASHFREE_PROD_BASE_URL,
    appId,
    secretKey,
    apiVersion: CASHFREE_API_VERSION,
    environment,
    proPlanId,
    proConfigured: proPlanId !== undefined,
    subscriptionCronSecret,
    payoutClientId,
    payoutClientSecret,
    payoutsConfigured:
      payoutClientId !== undefined && payoutClientSecret !== undefined,
    payoutBaseUrl:
      environment === 'sandbox'
        ? CASHFREE_PAYOUT_TEST_BASE_URL
        : CASHFREE_PAYOUT_PROD_BASE_URL,
  };
}
