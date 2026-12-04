import { forwardApiRequest } from "../../../../lib/api-server";

export function GET(request: Request) {
  // No guest fixture: the news hub is live Yahoo data only, so guest
  // mode forwards to the backend like a signed-in request and the news
  // page shows its honest error state if the backend answers 401 (the
  // 6h cache lives backend-side; no second cache layer here). The
  // backend serves GET /api/market/news.
  return forwardApiRequest(request, "/api/market/news");
}
