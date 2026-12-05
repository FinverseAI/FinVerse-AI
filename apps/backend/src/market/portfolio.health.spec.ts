import { healthBand, scorePortfolioHealth } from './portfolio.health';

describe('portfolio health score (item 15)', () => {
  const holding = (sector: string, currentValue: number) => ({
    sector,
    currentValue,
  });

  it('scores a diversified portfolio high', () => {
    // 5 holdings, 5 sectors, largest 20%, calm 8% volatility, value
    // covers all goal targets: diversification 30, concentration 25,
    // volatility 25, goals 20 = 100.
    const result = scorePortfolioHealth({
      holdings: [
        holding('Energy', 20000),
        holding('Technology', 20000),
        holding('Banking', 20000),
        holding('Healthcare', 20000),
        holding('Consumer', 20000),
      ],
      volatilityPercent: 8,
      weightedBeta: null,
      goalTargetTotal: 50000,
      portfolioValueInr: 100000,
    });
    expect(result.score).toBe(100);
    expect(result.components).toEqual([
      expect.objectContaining({ key: 'diversification', score: 30, max: 30 }),
      expect.objectContaining({ key: 'concentration', score: 25, max: 25 }),
      expect.objectContaining({ key: 'volatility', score: 25, max: 25 }),
      expect.objectContaining({ key: 'goals', score: 20, max: 20 }),
    ]);
    expect(healthBand(result.score!)).toBe('Healthy');
  });

  it('scores a concentrated single-holding portfolio low', () => {
    // 1 holding, 1 sector, 100% weight, 45% volatility, value covers
    // 10% of targets: diversification 6, concentration 0, volatility
    // 0, goals 2 = 8.
    const result = scorePortfolioHealth({
      holdings: [holding('Energy', 50000)],
      volatilityPercent: 45,
      weightedBeta: null,
      goalTargetTotal: 500000,
      portfolioValueInr: 50000,
    });
    expect(result.score).toBe(8);
    expect(result.components).toEqual([
      expect.objectContaining({ key: 'diversification', score: 6 }),
      expect.objectContaining({ key: 'concentration', score: 0 }),
      expect.objectContaining({ key: 'volatility', score: 0 }),
      expect.objectContaining({ key: 'goals', score: 2 }),
    ]);
    expect(healthBand(result.score!)).toBe('Needs attention');
  });

  it('returns no score for an empty or unpriced portfolio', () => {
    expect(
      scorePortfolioHealth({
        holdings: [],
        volatilityPercent: null,
        weightedBeta: null,
        goalTargetTotal: null,
        portfolioValueInr: null,
      }).score,
    ).toBeNull();
    expect(
      scorePortfolioHealth({
        holdings: [holding('Energy', 0)],
        volatilityPercent: null,
        weightedBeta: null,
        goalTargetTotal: null,
        portfolioValueInr: null,
      }).score,
    ).toBeNull();
  });

  it('scores goal alignment neutrally when there are no goals', () => {
    const result = scorePortfolioHealth({
      holdings: [holding('Energy', 50000), holding('Technology', 50000)],
      volatilityPercent: 12,
      weightedBeta: null,
      goalTargetTotal: null,
      portfolioValueInr: 100000,
    });
    const goals = result.components.find((c) => c.key === 'goals')!;
    expect(goals.score).toBe(10);
    expect(goals.neutral).toBe(true);
    expect(goals.explanation).toMatch(/No goals set/);
  });

  it('scores goal alignment neutrally when the value cannot be compared', () => {
    const result = scorePortfolioHealth({
      holdings: [holding('Energy', 50000), holding('Technology', 50000)],
      volatilityPercent: 12,
      weightedBeta: null,
      goalTargetTotal: 200000,
      portfolioValueInr: null,
    });
    const goals = result.components.find((c) => c.key === 'goals')!;
    expect(goals.score).toBe(10);
    expect(goals.neutral).toBe(true);
    expect(goals.explanation).toMatch(/cannot be compared/);
  });

  it('falls back to beta when volatility is unavailable, neutral when neither exists', () => {
    const base = {
      holdings: [holding('Energy', 50000), holding('Technology', 50000)],
      goalTargetTotal: 100000,
      portfolioValueInr: 100000,
    };
    // Beta 0.8 → full marks; beta 1.8 → zero.
    expect(
      scorePortfolioHealth({
        ...base,
        volatilityPercent: null,
        weightedBeta: 0.8,
      }).components.find((c) => c.key === 'volatility')!.score,
    ).toBe(25);
    expect(
      scorePortfolioHealth({
        ...base,
        volatilityPercent: null,
        weightedBeta: 1.8,
      }).components.find((c) => c.key === 'volatility')!.score,
    ).toBe(0);
    // Neither → neutral half-marks, and the explanation says so.
    const neutral = scorePortfolioHealth({
      ...base,
      volatilityPercent: null,
      weightedBeta: null,
    }).components.find((c) => c.key === 'volatility')!;
    expect(neutral.score).toBe(12.5);
    expect(neutral.neutral).toBe(true);
    expect(neutral.explanation).toMatch(/scored neutrally/);
  });

  it('scales concentration and volatility linearly between their anchors', () => {
    // Two equal holdings: largest weight 50% → 25 × (1−0.5)/(1−0.2) = 15.6.
    // Volatility 25% → 25 × (40−25)/(40−10) = 12.5.
    const result = scorePortfolioHealth({
      holdings: [holding('Energy', 50000), holding('Technology', 50000)],
      volatilityPercent: 25,
      weightedBeta: null,
      goalTargetTotal: 100000,
      portfolioValueInr: 100000,
    });
    expect(
      result.components.find((c) => c.key === 'concentration')!.score,
    ).toBe(15.6);
    expect(result.components.find((c) => c.key === 'volatility')!.score).toBe(
      12.5,
    );
  });
});
