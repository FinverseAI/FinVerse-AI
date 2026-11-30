import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestJson,
  guestReadiness,
  isGuestRequest,
} from "../../../../lib/guest";

export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  // Guests have no stored history: one point, today's guest score, so
  // the page shows its single-point note instead of a fake line.
  if (isGuestRequest(request)) {
    const month = new Date().toISOString().slice(0, 7);
    return guestJson({ history: [{ month, score: guestReadiness().score }] });
  }
  return forwardApiRequest(request, "/api/readiness/history");
}
