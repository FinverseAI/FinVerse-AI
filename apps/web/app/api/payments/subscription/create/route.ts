import { forwardApiRequest } from "../../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../../lib/guest";

export function POST(request: Request) {
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/payments/subscription/create");
}
