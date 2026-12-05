import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestJson,
  guestReadOnly,
  isGuestRequest,
} from "../../../../lib/guest";

function monthFrom(request: Request) {
  const month = new URL(request.url).searchParams.get("month") ?? "";
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ? month
    : new Date().toISOString().slice(0, 7);
}

export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guests
  // keep the current useState-only behaviour: no saved plan is ever
  // returned, so the planning page falls back to the defaults.
  if (isGuestRequest(request))
    return guestJson({ month: monthFrom(request), allocations: [] });
  return forwardApiRequest(
    request,
    `/api/planning/plan?month=${monthFrom(request)}`,
  );
}

export function PUT(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guest mode
  // is read-only; only when GUEST_LOGIN_ENABLED=true (checked in
  // isGuestRequest) is the request refused here instead of forwarded.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(
    request,
    `/api/planning/plan?month=${monthFrom(request)}`,
  );
}
