import { forwardApiRequest } from "../../../../../lib/api-server";
import { guestJson, isGuestRequest } from "../../../../../lib/guest";

/** Portfolio health score: the deterministic 0–100 score from real holdings. */
export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guests get
  // the honest empty state, not a demo score: the guest portfolio is a
  // static snapshot, and a health grade on it would present demo data
  // as a real assessment.
  if (isGuestRequest(request))
    return guestJson({
      score: null,
      components: [],
      holdingsCount: 0,
      pricedHoldings: 0,
      goalsCount: 0,
      asOf: null,
      message:
        "Sign in to see your portfolio health score — the demo portfolio does not include one.",
    });
  return forwardApiRequest(request, "/api/portfolio/health");
}
