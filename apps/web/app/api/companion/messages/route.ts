import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestJson,
  guestReadOnly,
  isGuestRequest,
} from "../../../../lib/guest";

export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. A guest
  // has no saved conversation.
  if (isGuestRequest(request)) return guestJson({ messages: [] });
  return forwardApiRequest(request, "/api/companion/messages");
}

export function DELETE(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guest mode
  // is read-only; only when GUEST_LOGIN_ENABLED=true (checked in
  // isGuestRequest) is the request refused here instead of forwarded.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/companion/messages");
}
