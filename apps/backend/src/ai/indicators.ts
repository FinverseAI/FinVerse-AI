/**
 * Technical indicators computed from closing prices. This module is the
 * single home for SMA/EMA/RSI/MACD: the market history endpoint serves
 * these values with the bars, and the web reads them from that response
 * instead of computing a second copy. The tests in ai.indicators.spec.ts
 * assert published reference values.
 *
 * Every function returns an array aligned with its input: entries before
 * the indicator can be computed are `null`, so index `i` of the result
 * always describes the same bar as index `i` of the input.
 */

export interface IndicatorBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

function checkPeriod(period: number) {
  if (!Number.isInteger(period) || period < 1) {
    throw new RangeError('The period must be a positive integer.');
  }
}

function checkCloses(closes: number[]) {
  for (const close of closes) {
    if (typeof close !== 'number' || !Number.isFinite(close)) {
      throw new TypeError('Closes must be finite numbers.');
    }
  }
}

/** Simple moving average: the mean of the last `period` closes. */
export function sma(closes: number[], period: number): (number | null)[] {
  checkPeriod(period);
  checkCloses(closes);
  const result: (number | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  if (closes.length < period) return result;
  let window = 0;
  for (let i = 0; i < closes.length; i++) {
    window += closes[i];
    if (i >= period) window -= closes[i - period];
    if (i >= period - 1) result[i] = window / period;
  }
  return result;
}

/**
 * Exponential moving average with smoothing factor k = 2 / (period + 1),
 * seeded with the simple average of the first `period` closes (the standard
 * convention used by most charting platforms).
 */
export function ema(closes: number[], period: number): (number | null)[] {
  checkPeriod(period);
  checkCloses(closes);
  const result: (number | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  if (closes.length < period) return result;
  const k = 2 / (period + 1);
  let previous = 0;
  for (let i = 0; i < period; i++) previous += closes[i];
  previous /= period;
  result[period - 1] = previous;
  for (let i = period; i < closes.length; i++) {
    previous = closes[i] * k + previous * (1 - k);
    result[i] = previous;
  }
  return result;
}

/**
 * Wilder's Relative Strength Index. The first value is the plain average of
 * gains and losses over the first `period` changes; later values use
 * Wilder's smoothing: average = (previous average × (period − 1) + current
 * gain or loss) / period. A flat market (no gains and no losses) reads 50;
 * a market with gains and no losses reads 100.
 */
export function rsi(closes: number[], period = 14): (number | null)[] {
  checkPeriod(period);
  checkCloses(closes);
  const result: (number | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  if (closes.length <= period) return result;
  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    gains.push(change > 0 ? change : 0);
    losses.push(change < 0 ? -change : 0);
  }
  let averageGain = 0;
  let averageLoss = 0;
  for (let i = 0; i < period; i++) {
    averageGain += gains[i];
    averageLoss += losses[i];
  }
  averageGain /= period;
  averageLoss /= period;
  const value = () => {
    if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
    return 100 - 100 / (1 + averageGain / averageLoss);
  };
  result[period] = value();
  for (let i = period; i < gains.length; i++) {
    averageGain = (averageGain * (period - 1) + gains[i]) / period;
    averageLoss = (averageLoss * (period - 1) + losses[i]) / period;
    result[i + 1] = value();
  }
  return result;
}

export interface MacdPoint {
  macd: number;
  signal: number;
  histogram: number;
}

export interface BollingerBands {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
  /** %B: where the close sits inside the band, 0 at the lower band, 1 at the upper. */
  percentB: (number | null)[];
}

/**
 * Bollinger Bands. The middle band is the SMA(period); the upper/lower
 * bands sit `mult` population standard deviations away from it, over the
 * same window. %B is (close − lower) / (upper − lower); a flat window
 * (zero standard deviation) reads 0.5 — the close is exactly mid-band —
 * the same neutral convention as the flat-market RSI reading of 50.
 * All four series are aligned with `closes` (null before warm-up).
 */
export function bollingerBands(
  closes: number[],
  period = 20,
  mult = 2,
): BollingerBands {
  checkPeriod(period);
  checkCloses(closes);
  if (typeof mult !== 'number' || !Number.isFinite(mult) || mult < 0) {
    throw new RangeError('The multiplier must be a finite number >= 0.');
  }
  const upper: (number | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  const middle: (number | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  const lower: (number | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  const percentB: (number | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  if (closes.length < period) {
    return { upper, middle, lower, percentB };
  }
  const mean = sma(closes, period);
  for (let i = period - 1; i < closes.length; i++) {
    const mid = mean[i]!;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) {
      variance += (closes[j] - mid) ** 2;
    }
    const sd = Math.sqrt(variance / period);
    const up = mid + mult * sd;
    const lo = mid - mult * sd;
    upper[i] = up;
    middle[i] = mid;
    lower[i] = lo;
    percentB[i] = up === lo ? 0.5 : (closes[i] - lo) / (up - lo);
  }
  return { upper, middle, lower, percentB };
}

export interface Stochastic {
  /** %K: the 14-period raw %K smoothed with a 3-period SMA. */
  k: (number | null)[];
  /** %D: the 3-period SMA of %K. */
  d: (number | null)[];
}

function checkSeries(name: string, values: number[]) {
  for (const value of values) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(`${name} must be finite numbers.`);
    }
  }
}

/**
 * Stochastic oscillator (k, smoothK, d). The raw %K is
 * 100 × (close − lowest low) / (highest high − lowest low) over the
 * last `k` bars; %K is the raw %K smoothed with a `smoothK`-period
 * SMA and %D is the `d`-period SMA of %K. A flat range (highest high
 * equals lowest low) reads 50 — the same neutral convention as the
 * flat-market RSI. Both series are aligned with the input (null
 * before warm-up); the three arrays must have equal length.
 *
 * VWAP is deliberately NOT here: it needs intraday bars, and a daily
 * approximation would be fake (Groww gap audit G21, Phase 4).
 */
export function stochastic(
  highs: number[],
  lows: number[],
  closes: number[],
  k = 14,
  smoothK = 3,
  d = 3,
): Stochastic {
  checkPeriod(k);
  checkPeriod(smoothK);
  checkPeriod(d);
  checkSeries('Highs', highs);
  checkSeries('Lows', lows);
  checkSeries('Closes', closes);
  if (highs.length !== lows.length || lows.length !== closes.length) {
    throw new RangeError('Highs, lows and closes must have the same length.');
  }
  const kSeries: (number | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  const dSeries: (number | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  if (closes.length < k) return { k: kSeries, d: dSeries };
  const raw: number[] = [];
  for (let i = k - 1; i < closes.length; i++) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = i - k + 1; j <= i; j++) {
      if (highs[j] > highest) highest = highs[j];
      if (lows[j] < lowest) lowest = lows[j];
    }
    raw.push(
      highest === lowest
        ? 50
        : ((closes[i] - lowest) / (highest - lowest)) * 100,
    );
  }
  // %K is the SMA(smoothK) of the raw %K; %D is the SMA(d) of %K.
  // The SMA helper returns nulls before warm-up, so the alignment
  // with the input is preserved by construction.
  const smoothed = sma(raw, smoothK);
  const smoothedValues = smoothed.filter(
    (value): value is number => value !== null,
  );
  const dValues = sma(smoothedValues, d);
  // raw[i] describes input bar (k - 1 + i); the SMA helpers keep
  // that alignment, so smoothed[i] and dValues[i] land at
  // (k - 1 + i) and (k - 1 + smoothK - 1 + i) respectively. The
  // pre-warm-up entries are null and stay null.
  for (let i = 0; i < smoothed.length; i++) {
    kSeries[k - 1 + i] = smoothed[i];
  }
  for (let i = 0; i < dValues.length; i++) {
    dSeries[k - 1 + (smoothK - 1) + i] = dValues[i];
  }
  return { k: kSeries, d: dSeries };
}

/**
 * Moving Average Convergence Divergence. The MACD line is EMA(fast) minus
 * EMA(slow); the signal line is the EMA(signal) of the MACD line, seeded
 * with the simple average of its first `signal` values. Rows are `null`
 * until all three values exist.
 */
export function macd(
  closes: number[],
  fast = 12,
  slow = 26,
  signalPeriod = 9,
): (MacdPoint | null)[] {
  checkPeriod(fast);
  checkPeriod(slow);
  checkPeriod(signalPeriod);
  checkCloses(closes);
  const result: (MacdPoint | null)[] = Array.from(
    { length: closes.length },
    () => null,
  );
  if (fast >= slow) {
    throw new RangeError(
      'The fast period must be shorter than the slow period.',
    );
  }
  const fastEma = ema(closes, fast);
  const slowEma = ema(closes, slow);
  const line: number[] = [];
  const lineIndex: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    const fastValue = fastEma[i];
    const slowValue = slowEma[i];
    if (typeof fastValue === 'number' && typeof slowValue === 'number') {
      line.push(fastValue - slowValue);
      lineIndex.push(i);
    }
  }
  if (line.length < signalPeriod) return result;
  const k = 2 / (signalPeriod + 1);
  let signal = 0;
  for (let i = 0; i < signalPeriod; i++) signal += line[i];
  signal /= signalPeriod;
  const seedIndex = lineIndex[signalPeriod - 1];
  const seedValue = line[signalPeriod - 1];
  result[seedIndex] = {
    macd: seedValue,
    signal,
    histogram: seedValue - signal,
  };
  for (let i = signalPeriod; i < line.length; i++) {
    const value = line[i];
    signal = value * k + signal * (1 - k);
    result[lineIndex[i]] = {
      macd: value,
      signal,
      histogram: value - signal,
    };
  }
  return result;
}
