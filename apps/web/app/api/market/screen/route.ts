import { forwardApiRequest } from "../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../lib/guest";

/**
 * Backend screener (item 53 + Groww G3 universes). The body passes
 * through verbatim — universe/index and the new filters need no
 * mapping here. A first 'all'-universe screen can take a while on cold
 * caches (up to 100 histories + profiles), so the forward timeout is
 * raised above the 15s default.
 */
export function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guest mode
  // is read-only; only when GUEST_LOGIN_ENABLED=true (checked in
  // isGuestRequest) is the request refused here instead of forwarded.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/market/screen", 90_000);
}
