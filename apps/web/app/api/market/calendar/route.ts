import { forwardApiRequest } from "../../../../lib/api-server";
import { guestJson, isGuestRequest } from "../../../../lib/guest";

/** Economic calendar (item 42): curated static events from the backend. */
export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  // The calendar is public, dated, sourced data; the demo shows an empty
  // list rather than the live feed.
  if (isGuestRequest(request))
    return guestJson({
      events: [],
      note: "Sign in to see upcoming economic events.",
    });
  return forwardApiRequest(request, "/api/market/calendar");
}
