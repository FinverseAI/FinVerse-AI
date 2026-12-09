import { forwardApiRequest } from "../../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../../lib/guest";

export function POST(request: Request) {
  // Mock (demo) gateway: guests still cannot pay — demo or otherwise.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/payments/mock/subscription");
}
