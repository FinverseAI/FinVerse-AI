/**
 * Market Mood Index (5 Dec 2026) — web mirror of the backend
 * scorer (apps/backend/src/market/market.mood.ts).
 *
 * The guest forwarder (/api/market/mood) runs this same pure
 * formula over the seeded demo data from lib/guest.ts, so a guest
 * sees a mood computed from the demo bars, quotes and screen —
 * labelled as demo, never presented as live data. Signed-in users
 * get the backend's Yahoo computation through the same response
 * shape.
 *
 * FORMULA — keep in sync with the backend file, including the
 * method string: momentum from the NIFTY 50 last close vs its
 * 50-day average (0% deviation scores 50, +5% scores 100, −5%
 * scores 0; weight 30%); breadth from the share of advancing NIFTY
 * 50 constituents (weight 30%); volatility from the India VIX
 * mapped 10 → 95 down to 30 → 10 (weight 20%); 52-week extremes
 * from constituents within 2% of their 52-week high vs low (weight
 * 20%). A component with no data scores a neutral 50 and is
 * flagged. Labels: under 25 Extreme Fear, under 45 Fear, under 55
 * Neutral, under 75 Greed, 75 and over Extreme Greed.
 */

export type MoodLabel =
  "extreme-fear" | "fear" | "neutral" | "greed" | "extreme-greed";

export const MOOD_LABEL_COPY: Record<
  MoodLabel,
  { label: string; blurb: string }
> = {
  "extreme-fear": {
    label: "Extreme Fear",
    blurb: "Investors are selling hard — fear is running the market.",
  },
  fear: {
    label: "Fear",
    blurb: "Caution is winning — more sellers than buyers right now.",
  },
  neutral: {
    label: "Neutral",
    blurb: "Fear and greed are balanced — no strong mood either way.",
  },
  greed: {
    label: "Greed",
    blurb: "Buyers are in charge — optimism is running ahead.",
  },
  "extreme-greed": {
    label: "Extreme Greed",
    blurb: "Euphoria is running the market — optimism at full stretch.",
  },
};

export const MOOD_WEIGHTS = {
  momentum: 0.3,
  breadth: 0.3,
  volatility: 0.2,
  extremes: 0.2,
} as const;
export const MOOD_MIN_BARS_MOMENTUM = 50;
export const MOOD_MIN_PRICED_BREADTH = 5;
export const MOOD_MIN_BARS_EXTREMES = 200;
export const MOOD_MIN_EXTREMES_COUNT = 5;
export const MOOD_EXTREMES_WINDOW_PCT = 2;
export const MOOD_VIX_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [10, 95],
  [12, 85],
  [15, 70],
  [18, 55],
  [22, 40],
  [26, 25],
  [30, 10],
];
export const MOOD_LABEL_BANDS: ReadonlyArray<{
  under: number;
  label: MoodLabel;
}> = [
  { under: 25, label: "extreme-fear" },
  { under: 45, label: "fear" },
  { under: 55, label: "neutral" },
  { under: 75, label: "greed" },
  { under: 101, label: "extreme-greed" },
];

export const MOOD_METHOD =
  "Momentum (30%): NIFTY 50 last close vs its 50-day average — 0% deviation scores 50, +5% scores 100, −5% scores 0. Breadth (30%): share of advancing NIFTY 50 constituents. Volatility (20%): India VIX mapped 10 → 95 down to 30 → 10, so a low VIX reads greedy. 52-week extremes (20%): NIFTY 50 stocks within 2% of their 52-week high vs low. A component with no data scores a neutral 50 and is flagged. Labels: under 25 Extreme Fear, under 45 Fear, under 55 Neutral, under 75 Greed, 75 and over Extreme Greed.";

export type MoodComponent = {
  available: boolean;
  score: number;
  weight: number;
  value: string;
  detail: string;
  reason: string | null;
};

export type MoodComputation = {
  available: boolean;
  score: number | null;
  label: MoodLabel | null;
  components: {
    momentum: MoodComponent;
    breadth: MoodComponent;
    volatility: MoodComponent;
    extremes: MoodComponent;
  };
  asOf: string | null;
  method: string;
  reason: string | null;
};

export type MarketMoodResponse = MoodComputation & {
  source: string;
  fetchedAt: string;
  stale: boolean;
  demo?: boolean;
};

export type MoodInputs = {
  niftyCloses: number[];
  advancing: number;
  declining: number;
  vix: number | null;
  nearHigh: number;
  nearLow: number;
  asOf?: string | null;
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

export function labelForScore(score: number): MoodLabel {
  for (const band of MOOD_LABEL_BANDS) {
    if (score < band.under) return band.label;
  }
  return "extreme-greed";
}

export function scoreMomentum(closesInput: number[]): number | null {
  const closes = closesInput.filter(
    (close) => typeof close === "number" && Number.isFinite(close) && close > 0,
  );
  if (closes.length < MOOD_MIN_BARS_MOMENTUM) return null;
  const lastClose = closes[closes.length - 1]!;
  const sma50 = mean(closes.slice(-MOOD_MIN_BARS_MOMENTUM));
  if (sma50 <= 0) return null;
  const deviationPct = ((lastClose - sma50) / sma50) * 100;
  return round1(clamp(50 + deviationPct * 10, 0, 100));
}

export function scoreBreadth(
  advancing: number,
  declining: number,
): number | null {
  const priced = advancing + declining;
  if (priced < MOOD_MIN_PRICED_BREADTH) return null;
  return round1((advancing / priced) * 100);
}

export function scoreVolatility(vixInput: number | null): number | null {
  if (
    vixInput === null ||
    typeof vixInput !== "number" ||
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

export function computeMood(inputs: MoodInputs): MoodComputation {
  const closes = inputs.niftyCloses.filter(
    (close) => typeof close === "number" && Number.isFinite(close) && close > 0,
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
          "No NIFTY 50 history",
          "Needs at least 50 daily closes.",
          `Needs at least ${MOOD_MIN_BARS_MOMENTUM} daily closes; got ${closes.length}.`,
        )
      : {
          available: true,
          score: momentumScore,
          weight: MOOD_WEIGHTS.momentum,
          value:
            lastClose !== null && sma50 !== null
              ? `NIFTY 50 ${lastClose.toLocaleString("en-IN")} vs 50-day average ${sma50.toLocaleString("en-IN")}`
              : "NIFTY 50 vs its 50-day average",
          detail:
            lastClose !== null && sma50 !== null
              ? `${(((lastClose - sma50) / sma50) * 100).toFixed(2)}% ${lastClose >= sma50 ? "above" : "below"} the 50-day average.`
              : "Last close vs its 50-day average.",
          reason: null,
        };

  const breadthScore = scoreBreadth(inputs.advancing, inputs.declining);
  const breadth: MoodComponent =
    breadthScore === null
      ? unavailableComponent(
          MOOD_WEIGHTS.breadth,
          `${inputs.advancing + inputs.declining} priced`,
          "Needs at least 5 priced NIFTY 50 constituents.",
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
          "No India VIX quote",
          "Needs an India VIX quote.",
          "India VIX quote could not be loaded.",
        )
      : {
          available: true,
          score: volatilityScore,
          weight: MOOD_WEIGHTS.volatility,
          value: `India VIX ${inputs.vix!.toFixed(2)}`,
          detail:
            inputs.vix! < 15
              ? "Volatility is low — the market is calm, which reads greedy."
              : inputs.vix! < 22
                ? "Volatility is in its usual range."
                : "Volatility is high — the market is nervous, which reads fearful.",
          reason: null,
        };

  const extremesScore = scoreExtremes(inputs.nearHigh, inputs.nearLow);
  const extremes: MoodComponent =
    extremesScore === null
      ? unavailableComponent(
          MOOD_WEIGHTS.extremes,
          `${inputs.nearHigh} near high · ${inputs.nearLow} near low`,
          "Needs at least 5 stocks near a 52-week extreme.",
          `Needs at least ${MOOD_MIN_EXTREMES_COUNT} stocks near a 52-week extreme; got ${inputs.nearHigh + inputs.nearLow}.`,
        )
      : {
          available: true,
          score: extremesScore,
          weight: MOOD_WEIGHTS.extremes,
          value: `${inputs.nearHigh} near 52-week high · ${inputs.nearLow} near 52-week low`,
          detail:
            inputs.nearHigh === inputs.nearLow
              ? "As many stocks hug their lows as their highs."
              : inputs.nearHigh > inputs.nearLow
                ? "More stocks hug their 52-week highs than their lows."
                : "More stocks hug their 52-week lows than their highs.",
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
      reason: "No market data could be loaded for any mood component.",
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMoodComponent(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.available !== "boolean") return false;
  if (typeof value.score !== "number") return false;
  if (typeof value.weight !== "number") return false;
  if (typeof value.value !== "string") return false;
  if (typeof value.detail !== "string") return false;
  if (value.reason !== null && typeof value.reason !== "string") return false;
  return true;
}

/** Guard for the /api/market/mood response, before rendering. */
export function isMarketMoodResponse(
  value: unknown,
): value is MarketMoodResponse {
  if (!isRecord(value)) return false;
  if (typeof value.available !== "boolean") return false;
  if (value.score !== null && typeof value.score !== "number") return false;
  if (
    value.label !== null &&
    value.label !== "extreme-fear" &&
    value.label !== "fear" &&
    value.label !== "neutral" &&
    value.label !== "greed" &&
    value.label !== "extreme-greed"
  )
    return false;
  if (!isRecord(value.components)) return false;
  for (const key of ["momentum", "breadth", "volatility", "extremes"]) {
    if (!isMoodComponent(value.components[key])) return false;
  }
  if (value.asOf !== null && typeof value.asOf !== "string") return false;
  if (typeof value.method !== "string") return false;
  if (value.reason !== null && typeof value.reason !== "string") return false;
  if (typeof value.source !== "string") return false;
  if (typeof value.fetchedAt !== "string") return false;
  if (typeof value.stale !== "boolean") return false;
  if (value.demo !== undefined && typeof value.demo !== "boolean") return false;
  return true;
}
