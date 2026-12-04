import { bollingerBands, ema, macd, rsi, sma, stochastic } from './indicators';

/**
 * The single implementation of the indicators (see ./indicators.ts): the
 * market history endpoint serves these values and the web reads them
 * from the response, so these reference values are the contract both
 * sides rely on.
 */
describe('ai indicators (web-lib port)', () => {
  describe('sma', () => {
    it('averages the last N closes and aligns with nulls', () => {
      expect(sma([10, 11, 12, 13, 14], 3)).toEqual([null, null, 11, 12, 13]);
      expect(sma([5, 5, 5, 5], 1)).toEqual([5, 5, 5, 5]);
      expect(sma([10, 11], 3)).toEqual([null, null]);
      expect(sma([], 3)).toEqual([]);
    });
  });

  describe('ema', () => {
    it('seeds with the SMA and smooths with k = 2 / (n + 1)', () => {
      expect(ema([10, 11, 12, 13, 14], 3)).toEqual([null, null, 11, 12, 13]);
      const values = ema([10, 12, 11, 13], 2);
      expect(values[1]).toBeCloseTo(11, 9);
      expect(values[2]).toBeCloseTo(11, 9);
      expect(values[3]).toBeCloseTo(37 / 3, 9);
    });
  });

  describe('rsi', () => {
    it('matches the Investopedia example: 55.55', () => {
      const closes = [100];
      for (let i = 0; i < 7; i++) {
        closes.push(closes[closes.length - 1] + 1);
        closes.push(closes[closes.length - 1] - 0.8);
      }
      const values = rsi(closes, 14);
      expect(values.slice(0, 14).every((v) => v === null)).toBe(true);
      expect(values[14]).toBeCloseTo(55.555555, 2);
    });

    it('applies Wilder smoothing after the first value', () => {
      expect(rsi([10, 11, 10, 11, 10], 2)).toEqual([null, null, 50, 75, 37.5]);
    });

    it('handles one-sided and flat markets', () => {
      expect(rsi([10, 11, 12, 13], 2)).toEqual([null, null, 100, 100]);
      expect(rsi([13, 12, 11, 10], 2)).toEqual([null, null, 0, 0]);
      expect(rsi([10, 10, 10, 10], 2)).toEqual([null, null, 50, 50]);
    });

    it('needs period + 1 closes for its first value', () => {
      expect(rsi([10, 11, 12], 3)).toEqual([null, null, null]);
      expect(rsi([10, 11, 12, 13], 3).length).toBe(4);
    });
  });

  describe('macd', () => {
    it('matches hand-computed exact fractions', () => {
      const values = macd([10, 12, 11, 13, 12, 14], 2, 3, 2);
      expect(values.slice(0, 3)).toEqual([null, null, null]);
      expect(values[3]?.macd).toBeCloseTo(1 / 3, 9);
      expect(values[3]?.signal).toBeCloseTo(1 / 6, 9);
      expect(values[3]?.histogram).toBeCloseTo(1 / 6, 9);
      expect(values[4]?.macd).toBeCloseTo(1 / 9, 9);
      expect(values[4]?.signal).toBeCloseTo(7 / 54, 9);
      expect(values[4]?.histogram).toBeCloseTo(-1 / 54, 9);
      expect(values[5]?.macd).toBeCloseTo(10 / 27, 9);
      expect(values[5]?.signal).toBeCloseTo(47 / 162, 9);
      expect(values[5]?.histogram).toBeCloseTo(13 / 162, 9);
    });

    it('on a straight line is constant with a zero histogram', () => {
      const values = macd([10, 11, 12, 13, 14, 15], 2, 3, 2);
      for (const point of values.slice(3)) {
        expect(point?.macd).toBeCloseTo(0.5, 9);
        expect(point?.signal).toBeCloseTo(0.5, 9);
        expect(point?.histogram).toBeCloseTo(0, 9);
      }
    });
  });

  describe('bollingerBands', () => {
    it('bands the SMA with population standard deviations and aligns with nulls', () => {
      const bands = bollingerBands([10, 11, 12, 13, 14], 3, 2);
      const sd = Math.sqrt(2 / 3);
      expect(bands.middle).toEqual([null, null, 11, 12, 13]);
      expect(bands.upper[2]).toBeCloseTo(11 + 2 * sd, 9);
      expect(bands.lower[2]).toBeCloseTo(11 - 2 * sd, 9);
      expect(bands.upper[4]).toBeCloseTo(13 + 2 * sd, 9);
      expect(bands.lower[4]).toBeCloseTo(13 - 2 * sd, 9);
      // %B: (12 − lower) / (upper − lower) on a rising window.
      expect(bands.percentB[2]).toBeCloseTo(0.806186, 5);
      expect(bands.percentB[4]).toBeCloseTo(0.806186, 5);
    });

    it('reads 0.5 %B on a flat window and all-nulls when shorter than the period', () => {
      const flat = bollingerBands([10, 10, 10, 10], 3, 2);
      expect(flat.middle).toEqual([null, null, 10, 10]);
      expect(flat.upper).toEqual([null, null, 10, 10]);
      expect(flat.lower).toEqual([null, null, 10, 10]);
      expect(flat.percentB).toEqual([null, null, 0.5, 0.5]);
      const short = bollingerBands([10, 11], 3, 2);
      expect(short.upper).toEqual([null, null]);
      expect(short.percentB).toEqual([null, null]);
    });
  });

  describe('stochastic', () => {
    it('matches hand-computed %K/%D with (2, 2, 2)', () => {
      const { k, d } = stochastic(
        [10, 12, 11, 13],
        [8, 9, 9, 10],
        [9, 11, 10, 12],
        2,
        2,
        2,
      );
      // Raw %K: 75, 33.33, 75; %K = SMA2 → 54.1667 from index 2;
      // %D = SMA2 of %K → 54.1667 at index 3.
      expect(k[0]).toBeNull();
      expect(k[1]).toBeNull();
      expect(k[2]).toBeCloseTo(325 / 6, 9);
      expect(k[3]).toBeCloseTo(325 / 6, 9);
      expect(d.slice(0, 3)).toEqual([null, null, null]);
      expect(d[3]).toBeCloseTo(325 / 6, 9);
    });

    it('reads 50 on a flat range and all-nulls when shorter than k', () => {
      const flat = stochastic(
        [10, 10, 10],
        [10, 10, 10],
        [10, 10, 10],
        2,
        2,
        2,
      );
      expect(flat.k).toEqual([null, null, 50]);
      expect(flat.d).toEqual([null, null, null]);
      const short = stochastic([10, 11], [9, 10], [10, 11], 3, 3, 3);
      expect(short.k).toEqual([null, null]);
      expect(short.d).toEqual([null, null]);
    });

    it('rejects mismatched lengths and invalid input', () => {
      expect(() => stochastic([10, 11], [9], [10, 11], 2, 2, 2)).toThrow(
        RangeError,
      );
      expect(() => stochastic([10, NaN], [9, 9], [10, 10], 2, 2, 2)).toThrow(
        TypeError,
      );
      expect(() => stochastic([10, 11], [9, 10], [10, 11], 0, 2, 2)).toThrow(
        RangeError,
      );
    });
  });

  it('rejects invalid periods and non-finite input', () => {
    expect(() => sma([1, 2], 0)).toThrow(RangeError);
    expect(() => sma([1, 2], 1.5)).toThrow(RangeError);
    expect(() => ema([1, NaN], 2)).toThrow(TypeError);
    expect(() => rsi([1, Infinity], 2)).toThrow(TypeError);
    expect(() => macd([1, 2, 3], 26, 12, 9)).toThrow(RangeError);
  });
});
