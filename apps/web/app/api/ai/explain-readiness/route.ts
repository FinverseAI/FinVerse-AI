import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestAiChatResponse,
  guestDemoReadinessText,
  guestJson,
  isGuestRequest,
} from "../../../../lib/guest";

// LLM calls take far longer than a database read: the backend allows 30s
// per model call and the guardrail can retry once, so the forwarder gets
// a 120s budget to match the other explain routes.
export function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Answer
  // with a short canned demo reply instead of reaching the backend.
  // (The readiness card only calls this when the AI status reports
  // ready, which the guest status stub does not — this is here
  // so the endpoint itself is consistent in guest mode.)
  if (isGuestRequest(request))
    return guestJson(guestAiChatResponse(guestDemoReadinessText().readiness));
  return forwardApiRequest(request, "/api/ai/explain-readiness", 120000);
}
