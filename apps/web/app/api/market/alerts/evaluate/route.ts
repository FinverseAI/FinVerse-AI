import { forwardApiRequest } from "../../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../../lib/guest";

/**
 * Alert evaluation (item 52): re-checks every watchlist alert against
 * the latest quotes. A scheduled check also runs from the cron
 * endpoint (item 12) once an external cron trigger is configured —
 * the frontend calls this on demand and the overview evaluates on load.
 */
export function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guest mode
  // is read-only; only when GUEST_LOGIN_ENABLED=true (checked in
  // isGuestRequest) is the request refused here instead of forwarded.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/market/alerts/evaluate");
}
