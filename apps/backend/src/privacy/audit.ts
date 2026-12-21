/**
 * Week 7: the account activity log (audit_events). The same event types
 * are written by the web app's sign-in hooks (apps/web/auth/audit.ts);
 * a web test checks both lists match, and a database CHECK enforces it.
 */
export const AUDIT_EVENT_TYPES = [
  'account_created',
  'sign_in',
  'password_changed',
  'password_reset',
  'two_factor_enabled',
  'two_factor_disabled',
  'data_exported',
  'payment',
] as const;

export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

/** Rows shown in Settings: the most recent ones, newest first. */
export const AUDIT_LIST_LIMIT = 50;

interface AuditStore {
  auditEvent: {
    create(args: {
      data: {
        user_id: string;
        type: AuditEventType;
        detail: string | null;
      };
    }): Promise<unknown>;
  };
}

/**
 * Records one event. Never throws: a failed log write must not fail the
 * sign-in, export or payment it describes.
 */
export async function recordAudit(
  store: AuditStore,
  userId: string,
  type: AuditEventType,
  detail?: string | null,
): Promise<void> {
  try {
    await store.auditEvent.create({
      data: {
        user_id: userId,
        type,
        detail: detail ? detail.slice(0, 120) : null,
      },
    });
  } catch {
    // Logged nowhere on purpose: the detail could identify the user.
  }
}
