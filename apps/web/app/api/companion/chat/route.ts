import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestAiChatResponse,
  guestDemoReadinessText,
  guestJson,
  isGuestRequest,
} from "../../../../lib/guest";

// Same budget as /api/ai/chat: the companion runs the same tool loop.
export function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. No model
  // runs for a guest: the same canned demo reply as the main chat.
  if (isGuestRequest(request))
    return guestJson(guestAiChatResponse(guestDemoReadinessText().chat));
  return forwardApiRequest(request, "/api/companion/chat", 120000);
}
