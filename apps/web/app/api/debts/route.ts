import { forwardApiRequest } from "../../../lib/api-server";
import { guestJson, guestReadOnly, isGuestRequest } from "../../../lib/guest";
import { guestDebts } from "../../../lib/guest-debts";

export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  if (isGuestRequest(request)) return guestJson(guestDebts());
  return forwardApiRequest(request, "/api/debts");
}
export function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guest mode
  // is read-only; only when GUEST_LOGIN_ENABLED=true (checked in
  // isGuestRequest) is the request refused here instead of forwarded.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/debts");
}
