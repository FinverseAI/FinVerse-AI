/**
 * Week 7: account activity written from the web app's auth hooks
 * (sign-ins, password and 2FA changes, new accounts). The backend
 * writes exports and payments; both use the same event types
 * (apps/backend/src/privacy/audit.ts), checked by a web test.
 * No IP addresses are stored, only a short device summary.
 */
export const AUDIT_EVENT_TYPES = [
  "account_created",
  "sign_in",
  "password_changed",
  "password_reset",
  "two_factor_enabled",
  "two_factor_disabled",
  "data_exported",
  "payment",
] as const;

export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

/** "Chrome on Windows", "Safari on iPhone", or null when unknown. */
export function summarizeUserAgent(
  userAgent: string | null | undefined,
): string | null {
  if (!userAgent) return null;
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os;
}

interface AuditStore {
  auditEvent: {
    create(args: {
      data: { user_id: string; type: AuditEventType; detail: string | null };
    }): Promise<unknown>;
  };
}

/** Records one event; never throws, so it cannot break a sign-in. */
export async function recordAuthEvent(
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
    // Nothing logged: the detail could identify the user.
  }
}
