import { forwardApiRequest } from "../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../lib/guest";

// Week 5 (21 Dec 2026): in-app beta feedback. The guest demo saves
// nothing, so it cannot send feedback either.
export function POST(request: Request) {
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/feedback");
}
