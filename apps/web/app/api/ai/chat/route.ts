import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestAiChatResponse,
  guestDemoReadinessText,
  guestJson,
  isGuestRequest,
} from "../../../../lib/guest";

// LLM calls take far longer than a database read: the backend allows 30s
// per model call and the tool loop can make several, so the forwarder
// gets a 120s budget to match.
export function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. No model
  // runs for a guest: the chat answers with a short canned demo reply
  // (the backend's fallback shape) instead of reaching the backend.
  if (isGuestRequest(request))
    return guestJson(guestAiChatResponse(guestDemoReadinessText().chat));
  return forwardApiRequest(request, "/api/ai/chat", 120000);
}
