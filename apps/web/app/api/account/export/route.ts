import { forwardApiRequest } from "../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../lib/guest";

// Week 3 (20 Dec 2026): "download my data", every row stored about the
// signed-in user as one JSON document (secrets left out by the API).
export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. The demo's
  // sample data belongs to nobody, so there is nothing to export.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/account/export");
}
