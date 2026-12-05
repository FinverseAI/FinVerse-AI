import {
  classifyRegime,
  realisedVolatilityAnnualisedPct,
  REGIME_HIGH_VOL_ANNUALISED_PCT,
} from './market.regime';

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

describe('classifyRegime', () => {
  it('reads bull when the close is above the SMA50 above the SMA200', () => {
    // A steady climb: every average trails the price.
    const result = classifyRegime(closes(250, 20000, 0.001), '2026-12-04');
    expect(result.available).toBe(true);
    expect(result.regime).toBe('bull');
    expect(result.lastClose).toBeGreaterThan(result.sma50!);
    expect(result.sma50).toBeGreaterThan(result.sma200!);
    expect(result.barsUsed).toBe(250);
    expect(result.asOf).toBe('2026-12-04');
    expect(result.volatilityAnnualisedPct).toBeLessThan(
      REGIME_HIGH_VOL_ANNUALISED_PCT,
    );
  });

  it('reads bear when the close is below the SMA50 below the SMA200', () => {
    const result = classifyRegime(closes(250, 26000, -0.001));
    expect(result.available).toBe(true);
    expect(result.regime).toBe('bear');
    expect(result.lastClose).toBeLessThan(result.sma50!);
    expect(result.sma50).toBeLessThan(result.sma200!);
  });

  it('reads sideways when the averages disagree or the price is flat', () => {
    // Flat the whole way: close == SMA50 == SMA200, neither bull nor bear.
    const flat = classifyRegime(closes(250, 24000, 0));
    expect(flat.available).toBe(true);
    expect(flat.regime).toBe('sideways');
    // A rise that has just rolled over: the last close has fallen
    // below the SMA50 while the SMA50 is still above the SMA200.
    const rising = closes(230, 20000, 0.002);
    const falling = closes(20, rising[rising.length - 1]!, -0.02);
    const rolled = classifyRegime([...rising, ...falling.slice(1)]);
    expect(rolled.regime).toBe('sideways');
  });

  it('reads high-vol when 20-day realised volatility tops 25%, whatever the trend', () => {
    // 230 calm days climbing, then 20 days swinging +/-5% — the
    // trend is still up, but the volatility gate outranks it.
    const calm = closes(230, 20000, 0.001);
    const choppy = closes(20, calm[calm.length - 1]!, 0, [0.05, -0.05]);
    const result = classifyRegime([...calm, ...choppy.slice(1)]);
    expect(result.available).toBe(true);
    expect(result.regime).toBe('high-vol');
    expect(result.volatilityAnnualisedPct).toBeGreaterThanOrEqual(
      REGIME_HIGH_VOL_ANNUALISED_PCT,
    );
  });

  it('is deterministic: the same closes always give the same regime', () => {
    const series = closes(250, 22000, 0.0005, [0.002, -0.001, 0.001]);
    expect(classifyRegime(series)).toEqual(classifyRegime(series));
  });

  it('is unavailable with too few closes — never a guessed regime', () => {
    const few = classifyRegime(closes(100, 24000, 0.001));
    expect(few.available).toBe(false);
    expect(few.regime).toBeNull();
    expect(few.reason).toMatch(/at least 200 daily closes/);
    expect(few.barsUsed).toBe(100);
    expect(classifyRegime([]).available).toBe(false);
    expect(classifyRegime([]).regime).toBeNull();
  });

  it('ignores non-finite closes instead of classifying on them', () => {
    const series = closes(250, 20000, 0.001);
    const dirty = [...series.slice(0, 10), NaN, Infinity, ...series.slice(10)];
    expect(classifyRegime(dirty).regime).toBe('bull');
    expect(classifyRegime(dirty).barsUsed).toBe(250);
  });
});

describe('realisedVolatilityAnnualisedPct', () => {
  it('is near zero for a flat series and null with too few closes', () => {
    expect(realisedVolatilityAnnualisedPct(closes(30, 24000, 0))).toBe(0);
    expect(realisedVolatilityAnnualisedPct(closes(10, 24000, 0))).toBeNull();
  });

  it('annualises a steady 1% daily move to about 16%', () => {
    // Constant returns have zero stdev, so alternate +1% / -1% days:
    // stdev 1% daily * sqrt(252) is about 15.9% annualised.
    const series = closes(30, 24000, 0, [0.01, -0.01]);
    const vol = realisedVolatilityAnnualisedPct(series);
    expect(vol).not.toBeNull();
    expect(vol!).toBeGreaterThan(10);
    expect(vol!).toBeLessThan(25);
  });
});
