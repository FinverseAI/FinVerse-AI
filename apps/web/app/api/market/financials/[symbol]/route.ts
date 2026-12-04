import { forwardApiRequest } from "../../../../../lib/api-server";

export async function GET(
  request: Request,
  context: { params: Promise<{ symbol: string }> },
) {
  const { symbol } = await context.params;
  // No guest fixture: financials are live Yahoo data only, so guest
  // mode forwards to the backend like a signed-in request and the stock
  // page shows its honest empty state if the backend answers 401/empty
  // (inventing demo revenue figures would violate the no-invented-data
  // rule). The backend serves GET /api/market/financials/:symbol.
  return forwardApiRequest(
    request,
    `/api/market/financials/${encodeURIComponent(symbol)}`,
  );
}
