import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestAiChatResponse,
  guestJson,
  isGuestRequest,
} from "../../../../lib/guest";

// The reasoning model needs room for its chain of thought: 120s, matching
// the chat and explain-stock routes.
export function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. No model
  // runs for a guest: answer with a short canned demo reply instead
  // of reaching the backend. (The news itself IS live for guests
  // now — Fix 9, 1 Dec 2026 — only the AI explanation stays
  // signed-in-only.)
  if (isGuestRequest(request))
    return guestJson(
      guestAiChatResponse(
        "News explanations aren't available in the guest demo — FinVerse AI doesn't run for guests. Create an account or sign in to ask FinVerse AI about a stock's news.",
      ),
    );
  return forwardApiRequest(request, "/api/ai/explain-news", 120000);
}
