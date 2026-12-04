import { BadRequestException } from '@nestjs/common';
import {
  normalizeSymbol,
  validateHolding,
  validateRange,
  validateScreenFilters,
  validateSearchQuery,
  validateWatchlistItem,
} from './market.validation';

describe('market validation', () => {
  it.each([
    ['reliance.ns', 'RELIANCE.NS'],
    ['  ^nsei ', '^NSEI'],
    ['BRK-B', 'BRK-B'],
    ['USDINR=X', 'USDINR=X'],
    ['m&m.ns', 'M&M.NS'],
    ['RELIANCE.NS', 'RELIANCE.NS'],
  ])('normalizes symbols %p to %p', (input, expected) => {
    expect(normalizeSymbol(input)).toBe(expected);
  });

  it.each([
    '',
    '   ',
    'RELIANCE NS',
    'RELIANCE/NS',
    'A'.repeat(21),
    123,
    null,
    undefined,
    {},
  ])('rejects invalid symbols %p', (input) => {
    expect(() => normalizeSymbol(input)).toThrow(BadRequestException);
  });

  it.each(['1mo', '3mo', '6mo', '1y', '3y', '5y'])(
    'accepts history range %s',
    (range) => {
      expect(validateRange(range)).toBe(range);
    },
  );

  it.each(['1d', '2y', '', 42, null, undefined, {}])(
    'defaults unknown history ranges %p to 1y',
    (range) => {
      expect(validateRange(range)).toBe('1y');
    },
  );

  it('trims search queries', () => {
    expect(validateSearchQuery('  reliance  ')).toBe('reliance');
  });

  it.each(['', '   ', 'a'.repeat(101), 42, null, undefined])(
    'rejects invalid search queries %p',
    (query) => {
      expect(() => validateSearchQuery(query)).toThrow(BadRequestException);
    },
  );

  it('validates and normalizes a holding', () => {
    expect(
      validateHolding({
        symbol: 'reliance.ns',
        name: ' Reliance Industries ',
        sector: 'Energy',
        quantity: 10,
        buyPrice: '2450.5',
        buyDate: '2026-01-15',
      }),
    ).toEqual({
      symbol: 'RELIANCE.NS',
      name: 'Reliance Industries',
      sector: 'Energy',
      quantity: '10.0000',
      buy_price: '2450.50',
      buy_date: new Date('2026-01-15T00:00:00Z'),
      currency: 'INR',
    });
  });

  it('accepts a USD holding currency and defaults a missing one to INR', () => {
    expect(
      validateHolding({
        symbol: 'AAPL',
        quantity: 2,
        buyPrice: 200,
        buyDate: '2026-01-15',
        currency: 'usd',
      }).currency,
    ).toBe('USD');
    expect(
      validateHolding({
        symbol: 'TCS.NS',
        quantity: 1,
        buyPrice: 4000,
        buyDate: '2026-01-15',
      }).currency,
    ).toBe('INR');
  });

  it('rejects invalid holding currencies', () => {
    for (const currency of ['IN', 'INRR', '12R', 'US D', 42, {}]) {
      expect(() =>
        validateHolding({
          symbol: 'TCS.NS',
          quantity: 1,
          buyPrice: 100,
          buyDate: '2026-01-01',
          currency,
        }),
      ).toThrow(BadRequestException);
    }
  });

  it('accepts today in IST as a buy date', () => {
    // IST-pinned: between 00:00 and 05:30 IST the UTC date is still
    // yesterday, so this must use the IST date, not the UTC one.
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const get = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value ?? '';
    const todayIst = `${get('year')}-${get('month')}-${get('day')}`;
    expect(
      validateHolding({
        symbol: 'TCS.NS',
        quantity: 1,
        buyPrice: 100,
        buyDate: todayIst,
      })
        .buy_date.toISOString()
        .slice(0, 10),
    ).toBe(todayIst);
  });

  it('accepts fractional quantities and omits optional holding fields', () => {
    const result = validateHolding({
      symbol: 'TCS.NS',
      quantity: 0.5,
      buyPrice: 4000,
      buyDate: '2026-11-01',
    });
    expect(result.quantity).toBe('0.5000');
    expect(result.name).toBeNull();
    expect(result.sector).toBeNull();
  });

  it.each([
    [
      {
        symbol: 'BAD SYMBOL',
        quantity: 1,
        buyPrice: 100,
        buyDate: '2026-01-01',
      },
    ],
    [{ symbol: 'TCS.NS', quantity: 0, buyPrice: 100, buyDate: '2026-01-01' }],
    [{ symbol: 'TCS.NS', quantity: -1, buyPrice: 100, buyDate: '2026-01-01' }],
    [
      {
        symbol: 'TCS.NS',
        quantity: 1.12345,
        buyPrice: 100,
        buyDate: '2026-01-01',
      },
    ],
    [{ symbol: 'TCS.NS', quantity: 1, buyPrice: 0, buyDate: '2026-01-01' }],
    [{ symbol: 'TCS.NS', quantity: 1, buyPrice: -5, buyDate: '2026-01-01' }],
    [
      {
        symbol: 'TCS.NS',
        quantity: 1,
        buyPrice: 100.123,
        buyDate: '2026-01-01',
      },
    ],
    [{ symbol: 'TCS.NS', quantity: 1, buyPrice: 100, buyDate: '2026-02-30' }],
    [{ symbol: 'TCS.NS', quantity: 1, buyPrice: 100, buyDate: '15-01-2026' }],
    [{ symbol: 'TCS.NS', quantity: 1, buyPrice: 100, buyDate: '9999-12-31' }],
    [
      {
        symbol: 'TCS.NS',
        quantity: 1,
        buyPrice: 100,
        buyDate: '2026-01-01',
        name: 'x'.repeat(121),
      },
    ],
    [
      {
        symbol: 'TCS.NS',
        quantity: 1,
        buyPrice: 100,
        buyDate: '2026-01-01',
        sector: 'x'.repeat(81),
      },
    ],
    [{ symbol: 'TCS.NS', quantity: 1, buyPrice: 100 }],
    [{ symbol: 'TCS.NS', buyPrice: 100, buyDate: '2026-01-01' }],
    [null],
    ['not an object'],
  ])('rejects invalid holdings %p', (input) => {
    expect(() => validateHolding(input)).toThrow(BadRequestException);
  });

  it('validates a watchlist item', () => {
    expect(
      validateWatchlistItem({ symbol: 'infosys.ns', name: 'Infosys' }),
    ).toEqual({ symbol: 'INFOSYS.NS', name: 'Infosys', group_name: null });
    expect(validateWatchlistItem({ symbol: 'TCS.NS' }).name).toBeNull();
    expect(
      validateWatchlistItem({ symbol: 'TCS.NS', group: 'Banks' }).group_name,
    ).toBe('Banks');
  });

  it.each([
    [{ symbol: 'BAD SYMBOL' }],
    [{ symbol: 'TCS.NS', name: 'x'.repeat(121) }],
    [{ name: 'No symbol' }],
    [null],
  ])('rejects invalid watchlist items %p', (input) => {
    expect(() => validateWatchlistItem(input)).toThrow(BadRequestException);
  });
});

describe('screen filters (G3 universes and filters)', () => {
  it('accepts the new universe, index and filter fields', () => {
    // Contract names (the frontend sends these): ROE is percent
    // (15 = 15%); 52-week position arrives as percent 0–100 and is
    // stored as a 0–1 fraction.
    expect(
      validateScreenFilters({
        universe: 'all',
        roeMin: 15,
        debtEquityMax: 1.5,
        volumeMin: 100000,
        week52PositionMin: 80,
        pegMax: 2,
      }),
    ).toMatchObject({
      universe: 'all',
      roeMin: 15,
      debtEquityMax: 1.5,
      volumeMin: 100000,
      week52PositionMin: 0.8,
      pegMax: 2,
    });
    expect(
      validateScreenFilters({ universe: 'nifty100', index: 'SENSEX' }),
    ).toMatchObject({ universe: 'nifty100', index: 'SENSEX' });
    expect(validateScreenFilters({ index: 'nifty bank' })).toMatchObject({
      index: 'NIFTY Bank',
    });
    // The frontend sends the no-space wire codes.
    expect(validateScreenFilters({ index: 'NIFTY100' })).toMatchObject({
      index: 'NIFTY 100',
    });
    expect(validateScreenFilters({ index: 'NIFTYBANK' })).toMatchObject({
      index: 'NIFTY Bank',
    });
  });

  it("ignores unknown universe and index values (today's default)", () => {
    expect(
      validateScreenFilters({ universe: 'everything' }),
    ).not.toHaveProperty('universe');
    expect(validateScreenFilters({ index: 'NASDAQ' })).not.toHaveProperty(
      'index',
    );
    expect(validateScreenFilters({})).toEqual({});
  });

  it('rejects out-of-range 52-week positions, negative volume and inverted ranges', () => {
    expect(() => validateScreenFilters({ week52PositionMin: 150 })).toThrow(
      BadRequestException,
    );
    expect(() => validateScreenFilters({ week52PositionMax: -10 })).toThrow(
      BadRequestException,
    );
    expect(() => validateScreenFilters({ volumeMin: -1 })).toThrow(
      BadRequestException,
    );
    expect(() =>
      validateScreenFilters({ week52PositionMin: 90, week52PositionMax: 20 }),
    ).toThrow(BadRequestException);
  });
});
