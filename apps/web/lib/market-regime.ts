/**
 * Market regime detection (audit item 14) — web mirror of the backend
 * classifier (apps/backend/src/market/market.regime.ts).
 *
 * The guest forwarder (/api/market/regime) runs this same pure
 * formula over the seeded demo history from lib/guest.ts, so a guest
 * sees a regime computed from the demo bars — labelled as demo, never
 * presented as live data. Signed-in users get the backend's Yahoo
 * NIFTY 50 classification through the same response shape.
 *
 * FORMULA — keep in sync with the backend file, including the method
 * string: trend from the 50-day vs 200-day SMA of daily closes (bull
 * when close > SMA50 > SMA200, bear when close < SMA50 < SMA200, else
 * sideways); the volatility gate runs first (20-day realised
 * volatility, annualised by sqrt(252), at or above 25% reads
 * high-vol whatever the trend); at least 200 daily closes are
 * required, otherwise `available: false`.
 */

export type MarketRegime = "bull" | "bear" | "sideways" | "high-vol";

export const REGIME_MIN_BARS = 200;
export const REGIME_SMA_SHORT_DAYS = 50;
export const REGIME_SMA_LONG_DAYS = 200;
export const REGIME_VOL_DAYS = 20;
export const REGIME_HIGH_VOL_ANNUALISED_PCT = 25;
export const REGIME_TRADING_DAYS_PER_YEAR = 252;

export const REGIME_METHOD =
  "Trend: last close vs 50-day SMA vs 200-day SMA of NIFTY 50 daily closes (bull when close > SMA50 > SMA200, bear when close < SMA50 < SMA200, else sideways). Volatility gate first: 20-day realised volatility (sample stdev of daily log returns, annualised by sqrt(252)) at or above 25% reads high-vol whatever the trend. Needs at least 200 daily closes.";

export type MarketRegimeResponse = {
  symbol: string;
  /** False when the regime cannot be computed — never a guessed regime. */
  available: boolean;
  regime: MarketRegime | null;
  /** Last daily close the classification used. */
  lastClose: number | null;
  sma50: number | null;
  sma200: number | null;
  /** 20-day realised volatility, annualised, in percent. */
  volatilityAnnualisedPct: number | null;
  /** Daily closes actually used. */
  barsUsed: number;
  /** Date of the last bar (ISO date), or null when there is none. */
  asOf: string | null;
  /** The formula, so the UI can show it verbatim. */
  method: string;
  /** Why unavailable, when available is false. */
  reason: string | null;
  /** Where the bars came from — "Guest demo" for the seeded history. */
  source: string;
  /** True when computed from the seeded guest demo history. */
  demo?: boolean;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function realisedVolatilityAnnualisedPct(
  closes: number[],
): number | null {
  if (closes.length < REGIME_VOL_DAYS + 1) return null;
  const recent = closes.slice(-(REGIME_VOL_DAYS + 1));
  const returns: number[] = [];
  for (let i = 1; i < recent.length; i++) {
    const prev = recent[i - 1]!;
    const curr = recent[i]!;
    if (prev <= 0 || curr <= 0) return null;
    returns.push(Math.log(curr / prev));
  }
  if (returns.length < 2) return null;
  const avg = mean(returns);
  const variance =
    returns.reduce((sum, r) => sum + (r - avg) * (r - avg), 0) /
    (returns.length - 1);
  return round2(
    Math.sqrt(variance) * Math.sqrt(REGIME_TRADING_DAYS_PER_YEAR) * 100,
  );
}

function unavailable(
  reason: string,
  barsUsed: number,
): Omit<MarketRegimeResponse, "symbol" | "source"> {
  return {
    available: false,
    regime: null,
    lastClose: null,
    sma50: null,
    sma200: null,
    volatilityAnnualisedPct: null,
    barsUsed,
    asOf: null,
    method: REGIME_METHOD,
    reason,
  };
}

/** Classify the regime from daily closes, oldest first. Pure and deterministic. */
export function classifyRegime(
  closesInput: number[],
  asOf: string | null = null,
): Omit<MarketRegimeResponse, "symbol" | "source"> {
  const closes = closesInput.filter(
    (close) => typeof close === "number" && Number.isFinite(close) && close > 0,
  );
  if (closes.length < REGIME_MIN_BARS) {
    return unavailable(
      `Needs at least ${REGIME_MIN_BARS} daily closes; got ${closes.length}.`,
      closes.length,
    );
  }
  const lastClose = closes[closes.length - 1]!;
  const sma50 = round2(mean(closes.slice(-REGIME_SMA_SHORT_DAYS)));
  const sma200 = round2(mean(closes.slice(-REGIME_SMA_LONG_DAYS)));
  const volatilityAnnualisedPct = realisedVolatilityAnnualisedPct(closes);
  if (
    volatilityAnnualisedPct !== null &&
    volatilityAnnualisedPct >= REGIME_HIGH_VOL_ANNUALISED_PCT
  ) {
    return {
      available: true,
      regime: "high-vol",
      lastClose: round2(lastClose),
      sma50,
      sma200,
      volatilityAnnualisedPct,
      barsUsed: closes.length,
      asOf,
      method: REGIME_METHOD,
      reason: null,
    };
  }
  const regime: MarketRegime =
    lastClose > sma50 && sma50 > sma200
      ? "bull"
      : lastClose < sma50 && sma50 < sma200
        ? "bear"
        : "sideways";
  return {
    available: true,
    regime,
    lastClose: round2(lastClose),
    sma50,
    sma200,
    volatilityAnnualisedPct,
    barsUsed: closes.length,
    asOf,
    method: REGIME_METHOD,
    reason: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Guard for the /api/market/regime response, before rendering. */
export function isMarketRegimeResponse(
  value: unknown,
): value is MarketRegimeResponse {
  if (!isRecord(value)) return false;
  if (typeof value.symbol !== "string") return false;
  if (typeof value.available !== "boolean") return false;
  if (
    value.regime !== null &&
    value.regime !== "bull" &&
    value.regime !== "bear" &&
    value.regime !== "sideways" &&
    value.regime !== "high-vol"
  )
    return false;
  for (const key of [
    "lastClose",
    "sma50",
    "sma200",
    "volatilityAnnualisedPct",
  ]) {
    if (value[key] !== null && typeof value[key] !== "number") return false;
  }
  if (typeof value.barsUsed !== "number") return false;
  if (value.asOf !== null && typeof value.asOf !== "string") return false;
  if (typeof value.method !== "string") return false;
  if (value.reason !== null && typeof value.reason !== "string") return false;
  if (typeof value.source !== "string") return false;
  return true;
}
