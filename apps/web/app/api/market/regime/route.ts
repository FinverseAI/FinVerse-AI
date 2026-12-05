import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestJson,
  guestMarketHistory,
  isGuestRequest,
} from "../../../../lib/guest";
import { classifyRegime } from "../../../../lib/market-regime";

export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  // Guests get the regime computed from the seeded demo history with
  // the same pure formula the backend runs on live Yahoo bars — the
  // response says demo, so it is never presented as live data.
  if (isGuestRequest(request)) {
    const history = guestMarketHistory("^NSEI", "1y");
    const bars = history.bars;
    const result = classifyRegime(
      bars.map((bar) => bar.close),
      bars.length ? bars[bars.length - 1]!.date : null,
    );
    return guestJson({
      symbol: "^NSEI",
      source: "Guest demo",
      demo: true,
      ...result,
    });
  }
  return forwardApiRequest(request, "/api/market/regime");
}
