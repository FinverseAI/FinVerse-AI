import { forwardApiRequest } from "../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../lib/guest";

/**
 * Display-preference sync (missing-functionality audit, item 7):
 * PUT /api/profile/preferences forwards to the backend, which stores
 * the preferences JSON on the financial profile. Guests are read-only
 * and stay local-only.
 */
export function PUT(request: Request) {
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/profile/preferences");
}
