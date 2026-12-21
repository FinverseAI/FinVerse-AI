/**
 * Week 3 (20 Dec 2026). The version of the privacy notice and terms a
 * user must accept. Change it whenever /legal/privacy or /legal/terms
 * changes in a way users must agree to again: everyone is then asked to
 * accept the new version on their next visit. It must equal
 * POLICY_VERSION in apps/web/lib/legal.ts (a web test checks this).
 */
export const POLICY_VERSION = '2026-12-20';

/** Retention periods enforced by RetentionService, in days. */
export const RETENTION_DAYS = {
  guardrailChecks: 180,
  companionRuns: 90,
  companionUpdates: 90,
  companionMessages: 365,
  idempotencyKeys: 7,
  appSyncIdempotencyKeys: 30,
  /** Week 5: daily AI usage counts behind the cost cap. */
  aiUsageDays: 90,
  /** Week 7: account activity log shown in Settings. */
  auditEvents: 365,
  /** Week 8: payments reconciliation and sweep runs. */
  reconciliationRuns: 365,
} as const;

export const MAINTENANCE_CRON_SECRET_HEADER = 'x-maintenance-cron-secret';
