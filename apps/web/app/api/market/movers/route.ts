import { forwardApiRequest } from "../../../../lib/api-server";

export function GET(request: Request) {
  // No guest fixture: movers are live Yahoo screener data only, so
  // guest mode forwards to the backend like a signed-in request; the
  // overview falls back to its universe-derived lists when the
  // backend answers 401. The backend serves GET /api/market/movers.
  return forwardApiRequest(request, "/api/market/movers");
}
