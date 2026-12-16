import { forwardApiRequest } from "../../../../lib/api-server";
import { guestCompanionUpdates } from "../../../../lib/companion-guest";
import { guestJson, isGuestRequest } from "../../../../lib/guest";

// The first visit of the day builds that day's updates, which can
// include one model call to rewrite them (15s cap on the backend), so
// this read gets more time than the 15s default.
export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. The guest
  // sees updates built from the demo data, never the backend's.
  if (isGuestRequest(request)) return guestJson(guestCompanionUpdates());
  return forwardApiRequest(request, "/api/companion/updates", 30000);
}
