import { forwardApiRequest } from "../../../../../lib/api-server";
import { guestJson, isGuestRequest } from "../../../../../lib/guest";

export function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Reading an
  // update changes nothing a guest could lose, so it simply succeeds.
  if (isGuestRequest(request)) return guestJson({ read: 0 });
  return forwardApiRequest(request, "/api/companion/updates/read-all");
}
