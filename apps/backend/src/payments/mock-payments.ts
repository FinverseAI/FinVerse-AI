import { createHash, randomUUID } from 'node:crypto';

/**
 * Mock (demo) payment gateway — presentation/demo mode only.
 *
 * Enabled ONLY by MOCK_PAYMENTS_ENABLED=true (same pattern as
 * GUEST_LOGIN_ENABLED). When on, the mock endpoints record a PAID
 * order + Payment in the SAME Neon tables a Cashfree payment uses
 * and apply the SAME money effects (wallet ledger, goal
 * contribution, bill fund, Pro subscription) — so a demo payment
 * shows up in the wallet, goals, bills and billing history on web
 * and phone through the database. No real money moves and Cashfree
 * is never called.
 *
 * Honesty marking, using only existing schema fields (no migration):
 * - PaymentOrder.order_id starts with `demo_` (Cashfree orders are
 *   `fv_…`), cf_order_id / payment_session_id stay null.
 * - Payment.cf_payment_id starts with `demo_pay_`, method is
 *   `DEMO_UPI` / `DEMO_CARD` / `DEMO_NETBANKING`, event_type is
 *   MOCK_PAYMENT_SUCCESS and raw_payload carries { demo: true }.
 * - Wallet ledger / goal contribution notes say demo explicitly;
 *   the top-up transaction row is named "Wallet top-up (Demo)".
 * - Subscription.subscription_id starts with `demo_sub_`, plan_id is
 *   the demo plan below, cf_subscription_id stays null.
 * The frontend keys its visible "Demo" tags off these markers (the
 * history/status responses also expose an explicit `demo` boolean).
 */

export const DEMO_ORDER_PREFIX = 'demo_';
export const DEMO_PAYMENT_PREFIX = 'demo_pay_';
export const DEMO_SUBSCRIPTION_PREFIX = 'demo_sub_';
export const DEMO_SUBSCRIPTION_PAYMENT_PREFIX = 'demo_subpay_';
export const DEMO_PLAN_ID = 'finverse_pro_monthly_demo';
/** FinVerse Pro demo price: ₹99/month (Vivek's decided price, 5 Dec 2026). */
export const DEMO_PRO_AMOUNT_MINOR = 9900;

export type MockPaymentMethod = 'UPI' | 'CARD' | 'NETBANKING';

export function mockPaymentsEnabled(
  get: (key: string) => string | undefined,
): boolean {
  return get('MOCK_PAYMENTS_ENABLED')?.trim().toLowerCase() === 'true';
}

export function isDemoOrderId(orderId: string | null | undefined): boolean {
  return typeof orderId === 'string' && orderId.startsWith(DEMO_ORDER_PREFIX);
}

export function isDemoPaymentId(
  cfPaymentId: string | null | undefined,
): boolean {
  return (
    typeof cfPaymentId === 'string' &&
    cfPaymentId.startsWith(DEMO_PAYMENT_PREFIX)
  );
}

export function isDemoSubscriptionId(
  subscriptionId: string | null | undefined,
): boolean {
  return (
    typeof subscriptionId === 'string' &&
    subscriptionId.startsWith(DEMO_SUBSCRIPTION_PREFIX)
  );
}

/**
 * Deterministic demo id from an idempotency key: replaying the same
 * (user, endpoint, key) derives the same order/subscription id, so
 * the UNIQUE constraint + a find-first check make the replay return
 * the original record instead of double-crediting. Without a key a
 * random id is minted (each call is a new demo payment).
 */
export function demoId(
  prefix: string,
  userId: string,
  endpoint: string,
  idempotencyKey: string | undefined,
): string {
  if (!idempotencyKey) {
    return `${prefix}${randomUUID().replace(/-/g, '')}`;
  }
  const digest = createHash('sha256')
    .update(`${userId}\n${endpoint}\n${idempotencyKey}`)
    .digest('hex')
    .slice(0, 32);
  return `${prefix}${digest}`;
}

/** Validate the cosmetic checkout method label (never card details). */
export function validateMockMethod(input: unknown): MockPaymentMethod {
  if (typeof input !== 'object' || input === null) return 'UPI';
  const method = (input as Record<string, unknown>).method;
  if (method === undefined || method === null) return 'UPI';
  if (method === 'UPI' || method === 'CARD' || method === 'NETBANKING') {
    return method;
  }
  return 'UPI';
}

/** Idempotency key from the header, or the body's idempotencyKey. */
export function mockIdempotencyKey(
  input: unknown,
  headerKey: string | undefined,
): string | undefined {
  if (headerKey && headerKey.trim()) return headerKey.trim();
  if (typeof input === 'object' && input !== null) {
    const key = (input as Record<string, unknown>).idempotencyKey;
    if (typeof key === 'string' && key.trim()) return key.trim();
  }
  return undefined;
}
