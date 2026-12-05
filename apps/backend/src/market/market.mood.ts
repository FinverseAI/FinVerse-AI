/**
 * Market Mood Index (5 Dec 2026): FinVerse's OWN deterministic
 * fear-and-greed read for the Indian market — a 0–100 score from
 * live Yahoo data, in the style of the gauge the user asked for
 * (Tickertape's Market Mood Index screenshot), but computed here
 * from our own data with our own documented formula. Tickertape's
 * number is their proprietary calculation with no free API, so it
 * is never fetched, copied, or displayed — this index is the
 * FinVerse answer to the same question, and the UI shows the
 * formula verbatim so anyone can verify the score.
 *
 * FORMULA (documented here, in the method string, and in the
 * market-overview UI footnote):
 * - Momentum (weight 30%): NIFTY 50 last close vs its 50-day simple
 *   moving average, from 1-year daily closes. Deviation in percent
 *   maps linearly: 0% deviation scores 50, +5% scores 100, −5%
 *   scores 0, clamped. Needs at least 50 closes.
 * - Breadth (weight 30%): share of advancing NIFTY 50 constituents
 *   among the priced ones — advancing / (advancing + declining) ×
 *   100. Needs at least 5 priced constituents.
 * - Volatility (weight 20%): India VIX mapped piecewise-linearly
 *   through the anchors 10 → 95, 12 → 85, 15 → 70, 18 → 55,
 *   22 → 40, 26 → 25, 30 → 10; below 10 clamps to 95, above 30
 *   clamps to 10. A low VIX reads greedy (complacency), a high VIX
 *   reads fearful. Needs a VIX quote.
 * - 52-week extremes (weight 20%): NIFTY 50 constituents whose
 *   latest close sits within 2% of their 52-week high vs within 2%
 *   of their 52-week low — 50 + 50 × (nearHigh − nearLow) /
 *   (nearHigh + nearLow). Needs at least 5 stocks near either
 *   extreme; fewer reads unavailable (the market is mid-range,
 *   not fearful or greedy).
 * - A component with no data scores a neutral 50 at its configured
 *   weight and is flagged unavailable with a reason — never a
 *   guessed value. When NO component has data, the index is
 *   unavailable (score null), never a fake neutral 50.
 * - Labels: under 25 Extreme Fear, under 45 Fear, under 55
 *   Neutral, under 75 Greed, 75 and over Extreme Greed.
 *
 * The web guest path runs the same formula from the seeded demo
 * data (apps/web/lib/market-mood.ts) — the constants and the
 * method string are mirrored there by hand, so keep the two in
 * sync.
 */

export type MoodLabel =
  'extreme-fear' | 'fear' | 'neutral' | 'greed' | 'extreme-greed';

export const MOOD_LABEL_COPY: Record<
  MoodLabel,
  { label: string; blurb: string }
> = {
  'extreme-fear': {
    label: 'Extreme Fear',
    blurb: 'Investors are selling hard — fear is running the market.',
  },
  fear: {
    label: 'Fear',
    blurb: 'Caution is winning — more sellers than buyers right now.',
  },
  neutral: {
    label: 'Neutral',
    blurb: 'Fear and greed are balanced — no strong mood either way.',
  },
  greed: {
    label: 'Greed',
    blurb: 'Buyers are in charge — optimism is running ahead.',
  },
  'extreme-greed': {
    label: 'Extreme Greed',
    blurb: 'Euphoria is running the market — optimism at full stretch.',
  },
};

/** Configured weights — they always sum to 1. */
export const MOOD_WEIGHTS = {
  momentum: 0.3,
  breadth: 0.3,
  volatility: 0.2,
  extremes: 0.2,
} as const;
/** Minimum daily closes for the momentum component (the SMA50). */
export const MOOD_MIN_BARS_MOMENTUM = 50;
/** Minimum priced constituents for the breadth component. */
export const MOOD_MIN_PRICED_BREADTH = 5;
/** Minimum cached bars per symbol for the extremes component. */
export const MOOD_MIN_BARS_EXTREMES = 200;
/** Minimum stocks near either 52-week extreme for that component. */
export const MOOD_MIN_EXTREMES_COUNT = 5;
/** A close within this percent of the 52-week high/low counts as near it. */
export const MOOD_EXTREMES_WINDOW_PCT = 2;
/** VIX anchors: [vix, score] — low VIX reads greedy, high VIX fearful. */
export const MOOD_VIX_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [10, 95],
  [12, 85],
  [15, 70],
  [18, 55],
  [22, 40],
  [26, 25],
  [30, 10],
];
/** Label bands: score under the bound reads the label on its left. */
export const MOOD_LABEL_BANDS: ReadonlyArray<{
  under: number;
  label: MoodLabel;
}> = [
  { under: 25, label: 'extreme-fear' },
  { under: 45, label: 'fear' },
  { under: 55, label: 'neutral' },
  { under: 75, label: 'greed' },
  { under: 101, label: 'extreme-greed' },
];

export const MOOD_METHOD =
  'Momentum (30%): NIFTY 50 last close vs its 50-day average — 0% deviation scores 50, +5% scores 100, −5% scores 0. Breadth (30%): share of advancing NIFTY 50 constituents. Volatility (20%): India VIX mapped 10 → 95 down to 30 → 10, so a low VIX reads greedy. 52-week extremes (20%): NIFTY 50 stocks within 2% of their 52-week high vs low. A component with no data scores a neutral 50 and is flagged. Labels: under 25 Extreme Fear, under 45 Fear, under 55 Neutral, under 75 Greed, 75 and over Extreme Greed.';

export type MoodComponent = {
  /** False when the component had no data — its score is a neutral 50. */
  available: boolean;
  /** 0–100, one decimal; 50 when unavailable (flagged, never hidden). */
  score: number;
  /** Configured weight (0–1). */
  weight: number;
  /** The raw value behind the score, for the breakdown. */
  value: string;
  /** One line saying why the score is what it is. */
  detail: string;
  /** Why unavailable, when available is false. */
  reason: string | null;
};

export type MoodComputation = {
  /** False when no component had data — never a fake neutral 50. */
  available: boolean;
  /** Weighted 0–100 score, one decimal; null when unavailable. */
  score: number | null;
  label: MoodLabel | null;
  components: {
    momentum: MoodComponent;
    breadth: MoodComponent;
    volatility: MoodComponent;
    extremes: MoodComponent;
  };
  /** Date of the last NIFTY 50 bar (ISO date), or null when there is none. */
  asOf: string | null;
  /** The formula, so any consumer can show it verbatim. */
  method: string;
  /** Why unavailable, when available is false. */
  reason: string | null;
};

export type MoodInputs = {
  /** NIFTY 50 daily closes, oldest first. */
  niftyCloses: number[];
  /** NIFTY 50 constituents up on the day. */
  advancing: number;
  /** NIFTY 50 constituents down on the day. */
  declining: number;
  /** India VIX level, or null when no quote. */
  vix: number | null;
  /** Constituents within 2% of their 52-week high. */
  nearHigh: number;
  /** Constituents within 2% of their 52-week low. */
  nearLow: number;
  /** Date of the last NIFTY 50 bar (ISO date), or null. */
  asOf?: string | null;
};

/**
 * The GET /api/market/mood response: the computation plus where it
 * came from. The cached document IS this shape, so a cache hit
 * needs no re-mapping. `demo` is set only by the web guest
 * forwarder, never by the backend.
 */
export type MarketMoodResponse = MoodComputation & {
  /** Where the inputs came from — "Yahoo Finance" live, "Guest demo" seeded. */
  source: string;
  /** When the document was computed (ISO). A stale serve keeps the old stamp. */
  fetchedAt: string;
  /** True when served from an expired cache after a failed rebuild. */
  stale: boolean;
  /** True when computed from the seeded guest demo data. */
  demo?: boolean;
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** The label for a 0–100 score — the bands are the single home for it. */
export function labelForScore(score: number): MoodLabel {
  for (const band of MOOD_LABEL_BANDS) {
    if (score < band.under) return band.label;
  }
  return 'extreme-greed';
}

/**
 * Momentum score from daily closes: last close vs the 50-day
 * average. Null when there are too few closes to form the average.
 */
export function scoreMomentum(closesInput: number[]): number | null {
  const closes = closesInput.filter(
    (close) => typeof close === 'number' && Number.isFinite(close) && close > 0,
  );
  if (closes.length < MOOD_MIN_BARS_MOMENTUM) return null;
  const lastClose = closes[closes.length - 1]!;
  const sma50 = mean(closes.slice(-MOOD_MIN_BARS_MOMENTUM));
  if (sma50 <= 0) return null;
  const deviationPct = ((lastClose - sma50) / sma50) * 100;
  return round1(clamp(50 + deviationPct * 10, 0, 100));
}

/**
 * Breadth score from advance/decline counts. Null when too few
 * constituents are priced to read anything.
 */
export function scoreBreadth(
  advancing: number,
  declining: number,
): number | null {
  const priced = advancing + declining;
  if (priced < MOOD_MIN_PRICED_BREADTH) return null;
  return round1((advancing / priced) * 100);
}

/**
 * Volatility score from the India VIX level, piecewise-linear
 * through MOOD_VIX_ANCHORS. Null when there is no quote.
 */
export function scoreVolatility(vixInput: number | null): number | null {
  if (
    vixInput === null ||
    typeof vixInput !== 'number' ||
    !Number.isFinite(vixInput) ||
    vixInput < 0
  ) {
    return null;
  }
  const anchors = MOOD_VIX_ANCHORS;
  const first = anchors[0]!;
  const last = anchors[anchors.length - 1]!;
  if (vixInput <= first[0]) return first[1];
  if (vixInput >= last[0]) return last[1];
  for (let i = 1; i < anchors.length; i++) {
    const [vix, score] = anchors[i]!;
    if (vixInput <= vix) {
      const [prevVix, prevScore] = anchors[i - 1]!;
      const fraction = (vixInput - prevVix) / (vix - prevVix);
      return round1(prevScore + fraction * (score - prevScore));
    }
  }
  return last[1];
}

/**
 * 52-week extremes score from the near-high / near-low counts. Null
 * when too few stocks sit near either extreme to read anything.
 */
export function scoreExtremes(
  nearHigh: number,
  nearLow: number,
): number | null {
  const total = nearHigh + nearLow;
  if (total < MOOD_MIN_EXTREMES_COUNT) return null;
  return round1(50 + (50 * (nearHigh - nearLow)) / total);
}

function unavailableComponent(
  weight: number,
  value: string,
  detail: string,
  reason: string,
): MoodComponent {
  return {
    available: false,
    score: 50,
    weight,
    value,
    detail,
    reason,
  };
}

/**
 * Compute the index from its inputs. Pure and deterministic: the
 * same inputs always give the same score.
 */
export function computeMood(inputs: MoodInputs): MoodComputation {
  const closes = inputs.niftyCloses.filter(
    (close) => typeof close === 'number' && Number.isFinite(close) && close > 0,
  );
  const lastClose = closes.length ? closes[closes.length - 1]! : null;
  const sma50 =
    closes.length >= MOOD_MIN_BARS_MOMENTUM
      ? round1(mean(closes.slice(-MOOD_MIN_BARS_MOMENTUM)))
      : null;
  const momentumScore = scoreMomentum(closes);
  const momentum: MoodComponent =
    momentumScore === null
      ? unavailableComponent(
          MOOD_WEIGHTS.momentum,
          'No NIFTY 50 history',
          'Needs at least 50 daily closes.',
          `Needs at least ${MOOD_MIN_BARS_MOMENTUM} daily closes; got ${closes.length}.`,
        )
      : {
          available: true,
          score: momentumScore,
          weight: MOOD_WEIGHTS.momentum,
          value:
            lastClose !== null && sma50 !== null
              ? `NIFTY 50 ${lastClose.toLocaleString('en-IN')} vs 50-day average ${sma50.toLocaleString('en-IN')}`
              : 'NIFTY 50 vs its 50-day average',
          detail:
            lastClose !== null && sma50 !== null
              ? `${(((lastClose - sma50) / sma50) * 100).toFixed(2)}% ${lastClose >= sma50 ? 'above' : 'below'} the 50-day average.`
              : 'Last close vs its 50-day average.',
          reason: null,
        };

  const breadthScore = scoreBreadth(inputs.advancing, inputs.declining);
  const breadth: MoodComponent =
    breadthScore === null
      ? unavailableComponent(
          MOOD_WEIGHTS.breadth,
          `${inputs.advancing + inputs.declining} priced`,
          'Needs at least 5 priced NIFTY 50 constituents.',
          `Needs at least ${MOOD_MIN_PRICED_BREADTH} priced constituents; got ${inputs.advancing + inputs.declining}.`,
        )
      : {
          available: true,
          score: breadthScore,
          weight: MOOD_WEIGHTS.breadth,
          value: `${inputs.advancing} advancing · ${inputs.declining} declining`,
          detail: `${breadthScore.toFixed(1)}% of priced NIFTY 50 constituents are up today.`,
          reason: null,
        };

  const volatilityScore = scoreVolatility(inputs.vix);
  const volatility: MoodComponent =
    volatilityScore === null
      ? unavailableComponent(
          MOOD_WEIGHTS.volatility,
          'No India VIX quote',
          'Needs an India VIX quote.',
          'India VIX quote could not be loaded.',
        )
      : {
          available: true,
          score: volatilityScore,
          weight: MOOD_WEIGHTS.volatility,
          value: `India VIX ${inputs.vix!.toFixed(2)}`,
          detail:
            inputs.vix! < 15
              ? 'Volatility is low — the market is calm, which reads greedy.'
              : inputs.vix! < 22
                ? 'Volatility is in its usual range.'
                : 'Volatility is high — the market is nervous, which reads fearful.',
          reason: null,
        };

  const extremesScore = scoreExtremes(inputs.nearHigh, inputs.nearLow);
  const extremes: MoodComponent =
    extremesScore === null
      ? unavailableComponent(
          MOOD_WEIGHTS.extremes,
          `${inputs.nearHigh} near high · ${inputs.nearLow} near low`,
          'Needs at least 5 stocks near a 52-week extreme.',
          `Needs at least ${MOOD_MIN_EXTREMES_COUNT} stocks near a 52-week extreme; got ${inputs.nearHigh + inputs.nearLow}.`,
        )
      : {
          available: true,
          score: extremesScore,
          weight: MOOD_WEIGHTS.extremes,
          value: `${inputs.nearHigh} near 52-week high · ${inputs.nearLow} near 52-week low`,
          detail:
            inputs.nearHigh === inputs.nearLow
              ? 'As many stocks hug their lows as their highs.'
              : inputs.nearHigh > inputs.nearLow
                ? 'More stocks hug their 52-week highs than their lows.'
                : 'More stocks hug their 52-week lows than their highs.',
          reason: null,
        };

  const components = { momentum, breadth, volatility, extremes };
  const anyAvailable = Object.values(components).some(
    (component) => component.available,
  );
  if (!anyAvailable) {
    return {
      available: false,
      score: null,
      label: null,
      components,
      asOf: inputs.asOf ?? null,
      method: MOOD_METHOD,
      reason: 'No market data could be loaded for any mood component.',
    };
  }
  const score = round1(
    components.momentum.score * MOOD_WEIGHTS.momentum +
      components.breadth.score * MOOD_WEIGHTS.breadth +
      components.volatility.score * MOOD_WEIGHTS.volatility +
      components.extremes.score * MOOD_WEIGHTS.extremes,
  );
  return {
    available: true,
    score,
    label: labelForScore(score),
    components,
    asOf: inputs.asOf ?? null,
    method: MOOD_METHOD,
    reason: null,
  };
}
