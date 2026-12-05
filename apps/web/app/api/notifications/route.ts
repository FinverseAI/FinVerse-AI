import { backendApiUrl, webOrigin } from "../../../lib/env";
import {
  guestAlerts,
  guestBills,
  guestJson,
  isGuestRequest,
} from "../../../lib/guest";
import {
  NOTIF_DEFAULTS,
  buildNotificationFeed,
  type NotificationPrefs,
} from "../../../lib/notifications";
import { todayIst } from "../../../lib/market";

/**
 * Notifications feed (item 18): fired price alerts plus bill reminders,
 * merged and sorted by the shared feed builder. No new model — the feed
 * is computed from the alerts and bills the backend already stores.
 *
 * Item 13: the feed honours the stored notification preferences
 * (GET /api/profile → preferences.notifications). The settings toggles
 * sync there; a toggle turned off removes that source from this feed.
 * Guests have no server preferences, so the guest feed is unfiltered
 * here — the client-side centres filter guest views from localStorage.
 */
export async function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  if (isGuestRequest(request)) {
    return guestJson(
      buildNotificationFeed(guestBills(), guestAlerts(), todayIst()),
    );
  }
  const cookie = request.headers.get("cookie") ?? "";
  const headers = {
    cookie,
    origin: webOrigin(),
  };
  try {
    const [alertsResponse, billsResponse, profileResponse] = await Promise.all([
      fetch(backendApiUrl("/api/market/alerts"), {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }),
      fetch(backendApiUrl("/api/bills"), {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }),
      fetch(backendApiUrl("/api/profile"), {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }),
    ]);
    const alerts = alertsResponse.ok
      ? ((await alertsResponse.json()) as unknown)
      : [];
    const bills = billsResponse.ok
      ? ((await billsResponse.json()) as unknown)
      : [];
    // A failed profile fetch must not take the feed down — the feed
    // falls back to all sources on.
    let prefs: NotificationPrefs = { ...NOTIF_DEFAULTS };
    if (profileResponse.ok) {
      try {
        const profile: unknown = await profileResponse.json();
        const notes =
          profile && typeof profile === "object"
            ? (
                profile as {
                  preferences?: { notifications?: Record<string, unknown> };
                }
              ).preferences?.notifications
            : null;
        if (notes && typeof notes === "object") {
          prefs = {
            bills:
              typeof notes.bills === "boolean"
                ? notes.bills
                : NOTIF_DEFAULTS.bills,
            alerts:
              typeof notes.alerts === "boolean"
                ? notes.alerts
                : NOTIF_DEFAULTS.alerts,
            weekly:
              typeof notes.weekly === "boolean"
                ? notes.weekly
                : NOTIF_DEFAULTS.weekly,
          };
        }
      } catch {
        // Keep the defaults.
      }
    }
    return Response.json(
      buildNotificationFeed(
        Array.isArray(bills) ? bills : [],
        Array.isArray(alerts) ? alerts : [],
        todayIst(),
        prefs,
      ),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json(
      { message: "The account service is unavailable. Please try again." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
