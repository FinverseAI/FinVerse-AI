import { forwardApiRequest } from "../../../lib/api-server";
import { guestJson, guestReadOnly, isGuestRequest } from "../../../lib/guest";
import { POLICY_VERSION } from "../../../lib/legal";

// Week 3 (20 Dec 2026): consent to the current privacy notice and terms.
export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. The demo has
  // no account and stores nothing, so there is nothing to consent to.
  if (isGuestRequest(request)) {
    return guestJson({
      policyVersion: POLICY_VERSION,
      accepted: true,
      acceptedAt: null,
    });
  }
  return forwardApiRequest(request, "/api/consent");
}

export function POST(request: Request) {
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/consent");
}
