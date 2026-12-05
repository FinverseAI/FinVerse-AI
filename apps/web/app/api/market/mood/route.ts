import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestJson,
  guestMarketHistory,
  guestMarketQuote,
  guestScreen,
  isGuestRequest,
} from "../../../../lib/guest";
import { computeMood } from "../../../../lib/market-mood";

export function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  // Guests get the mood computed from the seeded demo data with the
  // same pure formula the backend runs on live Yahoo data — momentum
  // from the seeded NIFTY 50 history, breadth and 52-week extremes
  // from the 7-stock demo screen, volatility from the seeded India
  // VIX quote. The response says demo, so it is never presented as
  // live data. The demo screen is only 7 stocks, so breadth reads
  // from 7 priced (above the 5-stock floor) while extremes usually
  // read unavailable — both are flagged in the breakdown.
  if (isGuestRequest(request)) {
    const history = guestMarketHistory("^NSEI", "1y");
    const bars = history.bars;
    const screen = guestScreen();
    const matches = screen.matches;
    const advancing = matches.filter(
      (match) => (match.changePercent ?? 0) > 0,
    ).length;
    const declining = matches.filter(
      (match) => (match.changePercent ?? 0) < 0,
    ).length;
    const nearHigh = matches.filter(
      (match) =>
        match.price !== null &&
        match.fiftyTwoWeekHigh !== null &&
        match.fiftyTwoWeekHigh !== undefined &&
        match.price >= match.fiftyTwoWeekHigh * 0.98,
    ).length;
    const nearLow = matches.filter(
      (match) =>
        match.price !== null &&
        match.fiftyTwoWeekLow !== null &&
        match.fiftyTwoWeekLow !== undefined &&
        match.price <= match.fiftyTwoWeekLow * 1.02,
    ).length;
    const result = computeMood({
      niftyCloses: bars.map((bar) => bar.close),
      advancing,
      declining,
      vix: guestMarketQuote("^INDIAVIX").price,
      nearHigh,
      nearLow,
      asOf: bars.length ? bars[bars.length - 1]!.date : null,
    });
    return guestJson({
      source: "Guest demo",
      demo: true,
      fetchedAt: new Date().toISOString(),
      stale: false,
      ...result,
    });
  }
  return forwardApiRequest(request, "/api/market/mood");
}
