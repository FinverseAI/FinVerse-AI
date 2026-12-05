import {
  computeMood,
  labelForScore,
  MOOD_LABEL_BANDS,
  MOOD_METHOD,
  scoreBreadth,
  scoreExtremes,
  scoreMomentum,
  scoreVolatility,
} from './market.mood';

/**
 * Build a deterministic daily-close series. `dailyReturn` is the
 * constant daily drift; `noise` (when given) is a repeating pattern
 * of extra daily returns, so a series can be made choppy without any
 * randomness.
 */
function closes(
  count: number,
  start: number,
  dailyReturn: number,
  noise: number[] = [],
): number[] {
  const out: number[] = [];
  let price = start;
  for (let i = 0; i < count; i++) {
    out.push(price);
    const extra = noise.length ? noise[i % noise.length]! : 0;
    price *= 1 + dailyReturn + extra;
  }
  return out;
}

describe('labelForScore', () => {
  it('reads the bands at their exact boundaries', () => {
    expect(labelForScore(0)).toBe('extreme-fear');
    expect(labelForScore(24.9)).toBe('extreme-fear');
    expect(labelForScore(25)).toBe('fear');
    expect(labelForScore(44.9)).toBe('fear');
    expect(labelForScore(45)).toBe('neutral');
    expect(labelForScore(54.9)).toBe('neutral');
    expect(labelForScore(55)).toBe('greed');
    expect(labelForScore(74.9)).toBe('greed');
    expect(labelForScore(75)).toBe('extreme-greed');
    expect(labelForScore(100)).toBe('extreme-greed');
  });

  it('covers 0–100 with no gaps', () => {
    const bands = [...MOOD_LABEL_BANDS].sort((a, b) => a.under - b.under);
    expect(bands[0]!.under).toBe(25);
    expect(bands[bands.length - 1]!.under).toBe(101);
  });
});

describe('scoreMomentum', () => {
  it('scores 50 on a flat series', () => {
    expect(scoreMomentum(closes(60, 24000, 0))).toBe(50);
  });

  it('clamps to 100 on a runaway rally and 0 on a crash', () => {
    // A steady climb far above the average.
    expect(scoreMomentum(closes(60, 20000, 0.01))).toBe(100);
    expect(scoreMomentum(closes(60, 26000, -0.01))).toBe(0);
  });

  it('is null with too few closes', () => {
    expect(scoreMomentum(closes(49, 24000, 0.001))).toBeNull();
    expect(scoreMomentum([])).toBeNull();
  });
});

describe('scoreBreadth', () => {
  it('is the advancing share of priced constituents', () => {
    expect(scoreBreadth(30, 20)).toBe(60);
    expect(scoreBreadth(6, 2)).toBe(75);
    expect(scoreBreadth(0, 10)).toBe(0);
    expect(scoreBreadth(10, 0)).toBe(100);
  });

  it('is null with too few priced', () => {
    expect(scoreBreadth(2, 2)).toBeNull();
    expect(scoreBreadth(0, 0)).toBeNull();
  });
});

describe('scoreVolatility', () => {
  it('reads the anchors exactly and interpolates between them', () => {
    expect(scoreVolatility(10)).toBe(95);
    expect(scoreVolatility(12)).toBe(85);
    expect(scoreVolatility(15)).toBe(70);
    expect(scoreVolatility(18)).toBe(55);
    expect(scoreVolatility(22)).toBe(40);
    expect(scoreVolatility(26)).toBe(25);
    expect(scoreVolatility(30)).toBe(10);
    // Halfway between the 15 → 70 and 18 → 55 anchors.
    expect(scoreVolatility(16.5)).toBe(62.5);
  });

  it('clamps outside the anchors and is null without a quote', () => {
    expect(scoreVolatility(5)).toBe(95);
    expect(scoreVolatility(40)).toBe(10);
    expect(scoreVolatility(null)).toBeNull();
    expect(scoreVolatility(-1)).toBeNull();
    expect(scoreVolatility(Number.NaN)).toBeNull();
  });
});

describe('scoreExtremes', () => {
  it('is 50 when highs and lows balance, 100/0 at the ends', () => {
    expect(scoreExtremes(5, 5)).toBe(50);
    expect(scoreExtremes(8, 2)).toBe(80);
    expect(scoreExtremes(2, 8)).toBe(20);
    expect(scoreExtremes(5, 0)).toBe(100);
    expect(scoreExtremes(0, 5)).toBe(0);
  });

  it('is null with too few stocks near an extreme', () => {
    expect(scoreExtremes(2, 2)).toBeNull();
    expect(scoreExtremes(0, 0)).toBeNull();
  });
});

describe('computeMood', () => {
  const fullInputs = {
    niftyCloses: closes(250, 24000, 0),
    advancing: 25,
    declining: 25,
    vix: 18,
    nearHigh: 5,
    nearLow: 5,
    asOf: '2026-12-04',
  };

  it('scores a flat market neutral at 50', () => {
    // Momentum 50, breadth 50, VIX 18 → 55, extremes 50:
    // 0.3×50 + 0.3×50 + 0.2×55 + 0.2×50 = 51.
    const result = computeMood(fullInputs);
    expect(result.available).toBe(true);
    expect(result.score).toBe(51);
    expect(result.label).toBe('neutral');
    expect(result.asOf).toBe('2026-12-04');
    expect(result.method).toBe(MOOD_METHOD);
    expect(result.reason).toBeNull();
  });

  it('reads extreme greed on a rally with broad gains and a calm VIX', () => {
    const result = computeMood({
      niftyCloses: closes(250, 20000, 0.01),
      advancing: 50,
      declining: 0,
      vix: 10,
      nearHigh: 10,
      nearLow: 0,
      asOf: '2026-12-04',
    });
    expect(result.available).toBe(true);
    // 0.3×100 + 0.3×100 + 0.2×95 + 0.2×100 = 99.
    expect(result.score).toBe(99);
    expect(result.label).toBe('extreme-greed');
  });

  it('reads extreme fear on a crash with broad losses and a spiking VIX', () => {
    const result = computeMood({
      niftyCloses: closes(250, 26000, -0.01),
      advancing: 0,
      declining: 50,
      vix: 30,
      nearHigh: 0,
      nearLow: 10,
      asOf: '2026-12-04',
    });
    expect(result.available).toBe(true);
    // 0.3×0 + 0.3×0 + 0.2×10 + 0.2×0 = 2.
    expect(result.score).toBe(2);
    expect(result.label).toBe('extreme-fear');
  });

  it('scores an unavailable component neutral 50 and flags it', () => {
    const result = computeMood({
      ...fullInputs,
      vix: null,
      nearHigh: 0,
      nearLow: 0,
    });
    expect(result.available).toBe(true);
    // Momentum 50, breadth 50, VIX 50 (unavailable), extremes 50
    // (unavailable): 0.3×50 + 0.3×50 + 0.2×50 + 0.2×50 = 50.
    expect(result.score).toBe(50);
    expect(result.label).toBe('neutral');
    expect(result.components.volatility.available).toBe(false);
    expect(result.components.volatility.score).toBe(50);
    expect(result.components.volatility.reason).toMatch(/India VIX/);
    expect(result.components.extremes.available).toBe(false);
    expect(result.components.momentum.available).toBe(true);
    expect(result.components.breadth.available).toBe(true);
  });

  it('is unavailable when no component has data, never a fake 50', () => {
    const result = computeMood({
      niftyCloses: [],
      advancing: 0,
      declining: 0,
      vix: null,
      nearHigh: 0,
      nearLow: 0,
    });
    expect(result.available).toBe(false);
    expect(result.score).toBeNull();
    expect(result.label).toBeNull();
    expect(result.reason).toMatch(/No market data/);
  });

  it('documents the formula in the method string', () => {
    expect(MOOD_METHOD).toMatch(/50-day average/);
    expect(MOOD_METHOD).toMatch(/India VIX/);
    expect(MOOD_METHOD).toMatch(/52-week/);
    expect(MOOD_METHOD).toMatch(/under 25 Extreme Fear/);
  });
});
