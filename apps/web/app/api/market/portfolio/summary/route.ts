import { forwardApiRequest } from "../../../../../lib/api-server";
import {
  guestJson,
  guestPortfolioSummary,
  isGuestRequest,
} from "../../../../../lib/guest";

/** Portfolio summary: holdings valued at the latest quotes. */
export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  if (isGuestRequest(request)) return guestJson(guestPortfolioSummary());
  // The backend serves this at /api/portfolio/summary (MarketController
  // is @Controller('api')); the /api/market/... path does not exist.
  return forwardApiRequest(request, "/api/portfolio/summary");
}
