import { forwardApiRequest } from "../../../../../lib/api-server";
import { guestJson, isGuestRequest } from "../../../../../lib/guest";

/** Same-sector peers (item 61). */
export async function GET(
  request: Request,
  context: { params: Promise<{ symbol: string }> },
) {
  const { symbol } = await context.params;
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  if (isGuestRequest(request)) {
    return guestJson({
      symbol: "—",
      sector: null,
      sectorSource: "Guest demo — sign in to see peers.",
      asOf: new Date().toISOString(),
      current: null,
      peers: [],
    });
  }
  return forwardApiRequest(
    request,
    `/api/market/peers/${encodeURIComponent(symbol)}`,
  );
}
