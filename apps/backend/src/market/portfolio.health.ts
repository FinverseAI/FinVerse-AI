/**
 * The AI Portfolio Health Score (missing-functionality audit, item 15).
 *
 * The score is DETERMINISTIC and AUDITABLE, like the readiness score
 * (readiness.formula.ts): it is computed here, in code, from the user's
 * own holdings — never by the model. Same inputs → same score, always
 * (pinned by portfolio.health.spec.ts). It is NOT the readiness score:
 * readiness grades cash-flow foundations; this grades the portfolio
 * itself — how spread out it is, how much rides on one holding, how
 * bumpy it is, and whether it covers the user's goals.
 *
 * ## The four components (weights sum to 100)
 *
 * | Component       | Weight | Measurement                                          | Full marks at              | Zero at                  |
 * |-----------------|--------|------------------------------------------------------|----------------------------|--------------------------|
 * | Diversification | 30     | Priced holding count (15) + distinct sectors (15)    | 5+ holdings, 5+ sectors   | 1 holding, 1 sector      |
 * | Concentration   | 25     | Largest holding's weight by current value            | Largest holding ≤ 20%     | Single holding (100%)    |
 * | Volatility      | 25     | Annualised portfolio volatility, else value-weighted beta, else neutral | Volatility ≤ 10% (beta ≤ 0.8) | Volatility ≥ 40% (beta ≥ 1.8) |
 * | Goal alignment  | 20     | Priced portfolio value (₹) ÷ total goal targets (₹)  | Value covers all targets  | Value covers none        |
 *
 * Each component scores linearly between its full-marks and zero
 * points. Component points are rounded to 1 decimal; the total is the
 * sum of the rounded points, rounded to 1 decimal, so the displayed
 * numbers reconcile exactly.
 *
 * ## Missing data — never invented
 *
 * A component whose inputs are missing is scored NEUTRALLY (half its
 * weight), never zero, and its explanation says so:
 * - No volatility history AND no beta for any priced holding → 12.5/25.
 * - No goals at all → 10/20 ("No goals set — scored neutrally").
 * - Goals exist but the portfolio value cannot be compared with them
 *   (mixed currencies with FX unavailable) → 10/20.
 * A portfolio with no priced holdings gets no score at all (null):
 * scoring an unpriced portfolio would invent a grade for unknown
 * values. The service returns the honest empty state instead.
 *
 * ## Bands (published thresholds)
 *
 * - 0–39: "Needs attention" — concentrated or volatile for its goals.
 * - 40–69: "Fair" — on the way; the component notes say what moves it.
 * - 70–100: "Healthy" — spread out, calm, and covering its goals.
 */

export type HealthHoldingInput = {
  /** Sector of the priced holding ("Unknown" counts as one sector). */
  sector: string;
  /** Current value in the holding's own currency. */
  currentValue: number;
};

export type HealthScoreInput = {
  /** Priced holdings only — unpriced holdings carry no known value. */
  holdings: HealthHoldingInput[];
  /** Annualised portfolio volatility in percent (item 47 analytics),
   * or null when the 1-year history does not cover it. */
  volatilityPercent: number | null;
  /** Value-weighted beta over the priced holdings that report one,
   * or null when no priced holding reports a beta. */
  weightedBeta: number | null;
  /** Sum of the user's goal targets in ₹, or null when the user has
   * no goals. Goal targets carry no currency of their own and are
   * treated as ₹ (the goal form has no currency field). */
  goalTargetTotal: number | null;
  /** Priced portfolio value converted to ₹, or null when it cannot
   * be compared with the goal targets (mixed currencies with FX
   * unavailable — see the FX conversion in portfolio.service.ts). */
  portfolioValueInr: number | null;
};

export type HealthComponent = {
  key: 'diversification' | 'concentration' | 'volatility' | 'goals';
  label: string;
  /** Points earned, rounded to 1 decimal. */
  score: number;
  /** Points available for this component. */
  max: number;
  /** One line saying what the points rest on. */
  explanation: string;
  /** True when the component was scored neutrally for missing data. */
  neutral: boolean;
};

export type HealthScoreResult = {
  /** Total score 0–100 (1 decimal), or null when nothing is priced. */
  score: number | null;
  components: HealthComponent[];
};

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/** Linear score between full marks and zero, clamped to [0, 1]. */
function linear(value: number, fullAt: number, zeroAt: number) {
  if (value <= fullAt) return 1;
  if (value >= zeroAt) return 0;
  return (zeroAt - value) / (zeroAt - fullAt);
}

export function healthBand(score: number): string {
  if (score >= 70) return 'Healthy';
  if (score >= 40) return 'Fair';
  return 'Needs attention';
}

export function scorePortfolioHealth(
  input: HealthScoreInput,
): HealthScoreResult {
  const holdings = input.holdings.filter(
    (h) => Number.isFinite(h.currentValue) && h.currentValue > 0,
  );
  if (holdings.length === 0) return { score: null, components: [] };

  const totalValue = holdings.reduce((sum, h) => sum + h.currentValue, 0);
  const sectors = new Set(holdings.map((h) => h.sector || 'Unknown'));

  // Diversification (30): 15 for holding count, 15 for sector spread —
  // 5 of each earns full marks; fewer earns a proportional share.
  const countPoints = round1(15 * (Math.min(holdings.length, 5) / 5));
  const sectorPoints = round1(15 * (Math.min(sectors.size, 5) / 5));
  const diversification: HealthComponent = {
    key: 'diversification',
    label: 'Diversification',
    score: round1(countPoints + sectorPoints),
    max: 30,
    explanation: `${holdings.length} priced holding${holdings.length === 1 ? '' : 's'} across ${sectors.size} sector${sectors.size === 1 ? '' : 's'}.`,
    neutral: false,
  };

  // Concentration (25): full marks at a largest holding of 20% or
  // less — the same anchor as the readiness concentration factor —
  // falling linearly to zero for a single holding.
  const largestValue = Math.max(...holdings.map((h) => h.currentValue));
  const largestWeight = largestValue / totalValue;
  const concentration: HealthComponent = {
    key: 'concentration',
    label: 'Concentration',
    score: round1(25 * linear(largestWeight, 0.2, 1)),
    max: 25,
    explanation: `Largest holding is ${(largestWeight * 100).toFixed(1)}% of priced value.`,
    neutral: false,
  };

  // Volatility (25): the 1-year annualised volatility first; the
  // value-weighted beta when no volatility is available; neutral
  // half-marks when neither exists — never a guessed calm or a
  // guessed storm.
  let volatility: HealthComponent;
  if (
    input.volatilityPercent !== null &&
    Number.isFinite(input.volatilityPercent)
  ) {
    volatility = {
      key: 'volatility',
      label: 'Volatility',
      score: round1(25 * linear(input.volatilityPercent, 10, 40)),
      max: 25,
      explanation: `Annualised volatility ${input.volatilityPercent.toFixed(1)}% over the last year.`,
      neutral: false,
    };
  } else if (
    input.weightedBeta !== null &&
    Number.isFinite(input.weightedBeta)
  ) {
    volatility = {
      key: 'volatility',
      label: 'Volatility',
      score: round1(25 * linear(input.weightedBeta, 0.8, 1.8)),
      max: 25,
      explanation: `Value-weighted beta ${input.weightedBeta.toFixed(2)} — no volatility history available.`,
      neutral: false,
    };
  } else {
    volatility = {
      key: 'volatility',
      label: 'Volatility',
      score: 12.5,
      max: 25,
      explanation:
        'No volatility history or beta available — scored neutrally, not as calm or as risky.',
      neutral: true,
    };
  }

  // Goal alignment (20): the share of the user's total goal targets
  // the priced portfolio value covers. No goals → neutral half-marks
  // (there is nothing to align with); an uncomparable value → neutral
  // half-marks with the reason stated.
  let goals: HealthComponent;
  if (input.goalTargetTotal === null) {
    goals = {
      key: 'goals',
      label: 'Goal alignment',
      score: 10,
      max: 20,
      explanation: 'No goals set — scored neutrally, not as unaligned.',
      neutral: true,
    };
  } else if (input.portfolioValueInr === null || input.goalTargetTotal <= 0) {
    goals = {
      key: 'goals',
      label: 'Goal alignment',
      score: 10,
      max: 20,
      explanation:
        'Portfolio value cannot be compared with goal targets across currencies without FX rates — scored neutrally.',
      neutral: true,
    };
  } else {
    const coverage = Math.min(
      1,
      input.portfolioValueInr / input.goalTargetTotal,
    );
    goals = {
      key: 'goals',
      label: 'Goal alignment',
      score: round1(20 * coverage),
      max: 20,
      explanation: `Priced value covers ${(coverage * 100).toFixed(0)}% of your total goal targets.`,
      neutral: false,
    };
  }

  const components = [diversification, concentration, volatility, goals];
  const score = round1(
    components.reduce((sum, component) => sum + component.score, 0),
  );
  return { score, components };
}
