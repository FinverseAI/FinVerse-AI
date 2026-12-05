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

export type CashfreeEnvironment = 'production' | 'sandbox';

export interface CashfreeConfig {
  /** True only when both the App ID and the Secret Key are set. */
  configured: boolean;
  baseUrl: string;
  appId: string | undefined;
  secretKey: string | undefined;
  apiVersion: string;
  environment: CashfreeEnvironment;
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
  };
}
