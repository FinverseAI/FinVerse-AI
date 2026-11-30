import { forwardApiRequest } from "../../../../../../lib/api-server";
import { guestJson, isGuestRequest } from "../../../../../../lib/guest";

/** Normalised, dated filings/events timeline (item 62). */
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
      company: null,
      asOf: new Date().toISOString(),
      status: "unavailable",
      events: [],
      undated: [],
      links: [],
    });
  }
  return forwardApiRequest(
    request,
    `/api/market/filings/${encodeURIComponent(symbol)}/timeline`,
  );
}
