/**
 * Market regime detection (audit item 14): a deterministic
 * classification of the NIFTY 50's current regime from its own daily
 * closes — no model, no guess, the same bars every caller sees.
 *
 * FORMULA (documented here and in the market-overview UI footnote):
 * - Trend: 50-day vs 200-day simple moving average of daily closes.
 *   Bull when the last close is above the SMA50 and the SMA50 is
 *   above the SMA200; bear when the last close is below the SMA50 and
 *   the SMA50 is below the SMA200; otherwise sideways.
 * - Volatility gate (checked FIRST, so a trending market in turmoil
 *   still reads high-vol): 20-day realised volatility — the sample
 *   standard deviation of daily log returns over the last 20 trading
 *   days, annualised by sqrt(252) — at or above 25% a year reads
 *   high-vol whatever the trend. 25% is a stress level for the NIFTY,
 *   whose realised volatility usually sits near 12-15%.
 * - Data: at least 200 daily closes are required (the SMA200 needs
 *   them). Fewer, empty, or non-finite closes read `available: false`
 *   — never a guessed regime.
 *
 * The web guest path runs the same formula from the seeded demo
 * history (apps/web/lib/market-regime.ts) — the constants and the
 * method string are mirrored there by hand, so keep the two in sync.
 */

export type MarketRegime = 'bull' | 'bear' | 'sideways' | 'high-vol';

/** Minimum daily closes: the SMA200 needs 200 bars. */
export const REGIME_MIN_BARS = 200;
/** Trend windows, in trading days. */
export const REGIME_SMA_SHORT_DAYS = 50;
export const REGIME_SMA_LONG_DAYS = 200;
/** Realised-volatility window, in trading days (20 returns). */
export const REGIME_VOL_DAYS = 20;
/** Annualised realised volatility at or above this reads high-vol. */
export const REGIME_HIGH_VOL_ANNUALISED_PCT = 25;
/** Trading days in a year, for annualising realised volatility. */
export const REGIME_TRADING_DAYS_PER_YEAR = 252;

export const REGIME_METHOD =
  'Trend: last close vs 50-day SMA vs 200-day SMA of NIFTY 50 daily closes (bull when close > SMA50 > SMA200, bear when close < SMA50 < SMA200, else sideways). Volatility gate first: 20-day realised volatility (sample stdev of daily log returns, annualised by sqrt(252)) at or above 25% reads high-vol whatever the trend. Needs at least 200 daily closes.';

export type RegimeClassification = {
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
  /** The formula, so any consumer can show it verbatim. */
  method: string;
  /** Why unavailable, when available is false. */
  reason: string | null;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Annualised realised volatility in percent, from the last
 * REGIME_VOL_DAYS daily log returns. Null when there are too few
 * closes to form that many returns.
 */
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

function unavailable(reason: string, barsUsed: number): RegimeClassification {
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

/**
 * Classify the regime from daily closes, oldest first. Pure and
 * deterministic: the same closes always give the same regime.
 */
export function classifyRegime(
  closesInput: number[],
  asOf: string | null = null,
): RegimeClassification {
  const closes = closesInput.filter(
    (close) => typeof close === 'number' && Number.isFinite(close) && close > 0,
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
  // High-vol gate first: turmoil outranks trend.
  if (
    volatilityAnnualisedPct !== null &&
    volatilityAnnualisedPct >= REGIME_HIGH_VOL_ANNUALISED_PCT
  ) {
    return {
      available: true,
      regime: 'high-vol',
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
      ? 'bull'
      : lastClose < sma50 && sma50 < sma200
        ? 'bear'
        : 'sideways';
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
