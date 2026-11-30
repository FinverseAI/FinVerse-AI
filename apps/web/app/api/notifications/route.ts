import { backendApiUrl, webOrigin } from "../../../lib/env";
import {
  guestAlerts,
  guestBills,
  guestJson,
  isGuestRequest,
} from "../../../lib/guest";
import { buildNotificationFeed } from "../../../lib/notifications";
import { todayIst } from "../../../lib/market";

/**
 * Notifications feed (item 18): fired price alerts plus bill reminders,
 * merged and sorted by the shared feed builder. No new model — the feed
 * is computed from the alerts and bills the backend already stores.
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
    const [alertsResponse, billsResponse] = await Promise.all([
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
    ]);
    const alerts = alertsResponse.ok
      ? ((await alertsResponse.json()) as unknown)
      : [];
    const bills = billsResponse.ok
      ? ((await billsResponse.json()) as unknown)
      : [];
    return Response.json(
      buildNotificationFeed(
        Array.isArray(bills) ? bills : [],
        Array.isArray(alerts) ? alerts : [],
        todayIst(),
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
