/**
 * Pro gating helpers (Cashfree Phase B).
 *
 * What Pro includes — decided by Vivek, 5 Dec 2026, monthly only:
 * AI explain & chat, advanced market features, and PDF export, for
 * ₹99/month. The price itself lives in the Cashfree Plan and is read
 * live (see `PaymentConfig.proPlan`); this file holds only the
 * feature list and the gate decision, never a price.
 *
 * Enforcement today: AI explain is gated server-side (the AI route
 * returns 402 PRO_REQUIRED when a plan is configured and the user is
 * not Pro); PDF export is gated in the dashboard report dialog;
 * "advanced market features" is not gated yet — the exact features
 * it covers still need naming, and the Groww market features were
 * built as free, so nothing there is locked behind Pro silently.
 */

export const PRO_FEATURES: string[] = [
  "AI explain & chat",
  "Advanced market features",
  "PDF export",
];

/**
 * Whether a signed-in user may use a Pro feature.
 *
 * - Guests never hit the gate: the demo shows everything, and the
 *   subscription status endpoint refuses the demo anyway.
 * - Until a Pro plan is configured, every Pro feature stays open to
 *   everyone (the AI route behaves the same way).
 * - A failed status load (`status === null`) fails OPEN: a transient
 *   error must never lock a paying user out of a feature.
 */
export function canUseProFeature(input: {
  guest: boolean;
  proConfigured: boolean;
  isPro: boolean | null;
}): boolean {
  if (input.guest) return true;
  if (!input.proConfigured) return true;
  if (input.isPro === null) return true;
  return input.isPro;
}
