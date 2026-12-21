import { forwardApiRequest } from "../../../lib/api-server";
import { guestJson, guestReadOnly, isGuestRequest } from "../../../lib/guest";

// Week 6 (21 Dec 2026): recurring transactions.
export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. The demo
  // has no recurring rules.
  if (isGuestRequest(request)) return guestJson([]);
  return forwardApiRequest(request, "/api/recurring");
}

export function POST(request: Request) {
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/recurring");
}
