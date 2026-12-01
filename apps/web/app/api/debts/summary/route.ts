import { forwardApiRequest } from "../../../../lib/api-server";
import { guestJson, isGuestRequest } from "../../../../lib/guest";
import { guestDebtSummary } from "../../../../lib/guest-debts";

export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  if (isGuestRequest(request)) return guestJson(guestDebtSummary());
  return forwardApiRequest(request, "/api/debts/summary");
}
