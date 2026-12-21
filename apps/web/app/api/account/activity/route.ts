import { forwardApiRequest } from "../../../../lib/api-server";
import { guestJson, isGuestRequest } from "../../../../lib/guest";

// Week 7: the signed-in user's recent account activity for Settings.
export function GET(request: Request) {
  // The guest demo belongs to nobody, so it has no activity to show.
  if (isGuestRequest(request)) return guestJson([]);
  return forwardApiRequest(request, "/api/account/activity");
}
