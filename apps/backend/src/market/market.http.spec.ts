import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SessionGuard } from '../auth/session.guard';
import { PrismaService } from '../prisma/prisma.service';
import { MarketAlertsCronController } from './market.alerts-cron.controller';
import { MarketController } from './market.controller';
import { MarketService } from './market.service';
import { NIFTY_50_SYMBOLS } from './nifty50';
import { PortfolioService } from './portfolio.service';
import { MARKET_DATA_PROVIDER } from './market.provider';

describe('market data endpoints', () => {
  let app: INestApplication;
  const originalFetch = global.fetch;
  const prisma = {
    marketQuote: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    marketHistory: {
      findMany: jest.fn(),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    marketFinancials: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    marketValuation: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    marketNewsHub: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    marketMood: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    userHolding: {
      findMany: jest.fn(),
    },
    watchlistItem: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    // Runs the writes like a transaction would: each write executes in
    // order and a failure aborts the rest.
    $transaction: jest.fn(async (ops: unknown[]) => {
      const out: unknown[] = [];
      for (const op of ops) out.push(await op);
      return out;
    }),
  };
  const provider = {
    quote: jest.fn(),
    history: jest.fn(),
    search: jest.fn(),
    profile: jest.fn(),
    financials: jest.fn(),
    topIndianByMarketCap: jest.fn(),
    valuation: jest.fn(),
    movers: jest.fn(),
    news: jest.fn(),
  };
  const freshAt = () => new Date(Date.now() - 60 * 1000);
  const staleAt = () => new Date(Date.now() - 60 * 60 * 1000);
  const cachedQuote = (overrides: Record<string, unknown> = {}) => ({
    symbol: 'RELIANCE.NS',
    name: 'Reliance Industries Limited',
    price: '2600.2500',
    previous_close: '2580.0000',
    currency: 'INR',
    sector: 'Energy',
    fetched_at: freshAt(),
    ...overrides,
  });
  const liveQuote = {
    symbol: 'RELIANCE.NS',
    name: 'Reliance Industries Limited',
    price: 2610.5,
    previousClose: 2580,
    currency: 'INR',
  };
  const bar = (date: string, close: number, fetchedAt: Date) => ({
    id: `bar-${date}`,
    symbol: 'RELIANCE.NS',
    date: new Date(`${date}T00:00:00Z`),
    open: `${close - 5}.0000`,
    high: `${close + 5}.0000`,
    low: `${close - 10}.0000`,
    close: `${close}.0000`,
    volume: 1000000n,
    fetched_at: fetchedAt,
  });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [MarketController, MarketAlertsCronController],
      providers: [
        MarketService,
        PortfolioService,
        SessionGuard,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'ALERTS_CRON_SECRET'
                ? 'test-cron-secret'
                : 'http://localhost:3000',
          },
        },
        { provide: PrismaService, useValue: prisma },
        { provide: MARKET_DATA_PROVIDER, useValue: provider },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => {
    global.fetch = originalFetch;
    await app.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.marketQuote.findUnique.mockResolvedValue(null);
    prisma.marketQuote.findMany.mockResolvedValue([]);
    prisma.marketQuote.upsert.mockImplementation(async (args: any) => ({
      ...cachedQuote(),
      ...args.create,
      fetched_at: freshAt(),
    }));
    prisma.marketHistory.findMany.mockResolvedValue([]);
    prisma.marketHistory.createMany.mockResolvedValue({ count: 0 });
    prisma.marketHistory.deleteMany.mockResolvedValue({ count: 0 });
    prisma.marketFinancials.findUnique.mockResolvedValue(null);
    prisma.marketFinancials.upsert.mockImplementation(async (args: any) => ({
      symbol: args.create.symbol,
      data: args.create.data,
      fetched_at: freshAt(),
    }));
    prisma.marketValuation.findUnique.mockResolvedValue(null);
    prisma.marketValuation.upsert.mockImplementation(async (args: any) => ({
      symbol: args.create.symbol,
      data: args.create.data,
      fetched_at: freshAt(),
    }));
    prisma.marketNewsHub.findUnique.mockResolvedValue(null);
    prisma.marketNewsHub.upsert.mockImplementation(async (args: any) => ({
      id: args.create.id,
      data: args.create.data,
      fetched_at: freshAt(),
    }));
    prisma.marketMood.findUnique.mockResolvedValue(null);
    prisma.marketMood.upsert.mockImplementation(async (args: any) => ({
      id: args.create.id,
      data: args.create.data,
      fetched_at: freshAt(),
    }));
    prisma.userHolding.findMany.mockResolvedValue([]);
    prisma.watchlistItem.findMany.mockResolvedValue([]);
    prisma.watchlistItem.updateMany.mockResolvedValue({ count: 1 });
    provider.quote.mockResolvedValue(liveQuote);
    provider.history.mockResolvedValue([]);
    provider.search.mockResolvedValue([]);
    provider.profile.mockResolvedValue({
      symbol: 'RELIANCE.NS',
      sector: 'Energy',
      currency: 'INR',
    });
    provider.financials.mockResolvedValue({
      symbol: 'RELIANCE.NS',
      currency: 'INR',
      quarterly: [],
      annual: [],
    });
    provider.topIndianByMarketCap.mockResolvedValue([]);
    provider.valuation.mockResolvedValue({
      symbol: 'RELIANCE.NS',
      points: [],
      medianPe: null,
      currentPe: null,
      currentPeAsOf: null,
    });
    provider.movers.mockResolvedValue({
      gainers: [],
      losers: [],
      mostActive: [],
      trending: [],
    });
    provider.news.mockResolvedValue([]);
    global.fetch = jest.fn(async () =>
      Response.json({
        user: { id: 'owner' },
        session: { expiresAt: new Date(Date.now() + 60000).toISOString() },
      }),
    );
  });

  const session = (req: request.Test) =>
    req.set('Cookie', 'session=test').set('Origin', 'http://localhost:3000');

  it('requires authentication for every market route', async () => {
    await request(app.getHttpServer()).get('/api/market/overview').expect(401);
    await request(app.getHttpServer()).get('/api/market/alerts').expect(401);
    await request(app.getHttpServer())
      .delete('/api/market/alerts/watch-1')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/market/search?q=reliance')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/market/quote/RELIANCE.NS')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/market/history/RELIANCE.NS')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/market/profile/RELIANCE.NS')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/market/financials/RELIANCE.NS')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/market/valuation/RELIANCE.NS')
      .expect(401);
    await request(app.getHttpServer()).get('/api/market/movers').expect(401);
    await request(app.getHttpServer()).get('/api/market/mood').expect(401);
    await request(app.getHttpServer())
      .get('/api/market/sector/financial-services')
      .expect(401);
    await request(app.getHttpServer()).get('/api/market/news').expect(401);
    expect(prisma.marketQuote.findUnique).not.toHaveBeenCalled();
    expect(provider.quote).not.toHaveBeenCalled();
    expect(provider.search).not.toHaveBeenCalled();
  });

  it('serves a fresh cached quote without calling the provider', async () => {
    prisma.marketQuote.findUnique.mockResolvedValue(cachedQuote());
    const result = await session(
      request(app.getHttpServer()).get('/api/market/quote/reliance.ns'),
    ).expect(200);
    expect(result.body).toMatchObject({
      symbol: 'RELIANCE.NS',
      name: 'Reliance Industries Limited',
      price: 2600.25,
      previousClose: 2580,
      change: 20.25,
      changePercent: 0.78,
      currency: 'INR',
      sector: 'Energy',
      stale: false,
    });
    expect(provider.quote).not.toHaveBeenCalled();
    expect(prisma.marketQuote.upsert).not.toHaveBeenCalled();
  });

  it('serves a cached quote market cap as a number (G10)', async () => {
    prisma.marketQuote.findUnique.mockResolvedValue(
      cachedQuote({ marketCap: 17000000000000n, volume: 1000000n }),
    );
    const result = await session(
      request(app.getHttpServer()).get('/api/market/quote/RELIANCE.NS'),
    ).expect(200);
    expect(result.body).toMatchObject({
      marketCap: 17000000000000,
      volume: 1000000,
    });
  });

  it('serves a null market cap when the cached quote carries none (G10)', async () => {
    prisma.marketQuote.findUnique.mockResolvedValue(
      cachedQuote({ marketCap: null }),
    );
    const result = await session(
      request(app.getHttpServer()).get('/api/market/quote/RELIANCE.NS'),
    ).expect(200);
    expect(result.body.marketCap).toBeNull();
  });

  it('refreshes a stale cached quote and caches the new price', async () => {
    prisma.marketQuote.findUnique.mockResolvedValue(
      cachedQuote({ fetched_at: staleAt() }),
    );
    const result = await session(
      request(app.getHttpServer()).get('/api/market/quote/RELIANCE.NS'),
    ).expect(200);
    expect(provider.quote).toHaveBeenCalledWith('RELIANCE.NS');
    expect(prisma.marketQuote.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { symbol: 'RELIANCE.NS' },
        create: expect.objectContaining({
          symbol: 'RELIANCE.NS',
          price: '2610.5000',
          previous_close: '2580.0000',
          currency: 'INR',
          // The live quote carries no market cap, so null is cached,
          // never zero (G10).
          marketCap: null,
        }),
      }),
    );
    expect(result.body.price).toBe(2610.5);
    expect(result.body.stale).toBe(false);
  });

  it('falls back to a stale cached quote when the provider is down', async () => {
    prisma.marketQuote.findUnique.mockResolvedValue(
      cachedQuote({ fetched_at: staleAt() }),
    );
    provider.quote.mockRejectedValue(new Error('Yahoo is down'));
    const result = await session(
      request(app.getHttpServer()).get('/api/market/quote/RELIANCE.NS'),
    ).expect(200);
    expect(result.body).toMatchObject({ price: 2600.25, stale: true });
  });

  it('reports 503 when the provider is down and nothing is cached', async () => {
    provider.quote.mockRejectedValue(new Error('Yahoo is down'));
    const result = await session(
      request(app.getHttpServer()).get('/api/market/quote/RELIANCE.NS'),
    ).expect(503);
    expect(result.body.message).toMatch(/unavailable/);
  });

  it('rejects invalid symbols with 400', async () => {
    await session(
      request(app.getHttpServer()).get('/api/market/quote/BAD%20SYMBOL'),
    ).expect(400);
    expect(provider.quote).not.toHaveBeenCalled();
  });

  it('serves fresh cached history without calling the provider', async () => {
    const from = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    const bars = [
      bar(from.toISOString().slice(0, 10), 2500, freshAt()),
      bar('2026-11-18', 2600, freshAt()),
    ];
    prisma.marketHistory.findMany.mockResolvedValue(bars);
    const result = await session(
      request(app.getHttpServer()).get(
        '/api/market/history/RELIANCE.NS?range=1y',
      ),
    ).expect(200);
    expect(provider.history).not.toHaveBeenCalled();
    expect(result.body).toMatchObject({
      symbol: 'RELIANCE.NS',
      range: '1y',
      stale: false,
    });
    expect(result.body.bars).toHaveLength(2);
    expect(result.body.bars[1]).toMatchObject({
      date: '2026-11-18',
      open: 2595,
      high: 2605,
      low: 2590,
      close: 2600,
      volume: 1000000,
    });
    // Indicators are served with the bars, aligned to them: two bars is
    // too short for any of them, so every series is present and all null.
    expect(result.body.indicators).toMatchObject({
      sma20: [null, null],
      sma50: [null, null],
      ema12: [null, null],
      ema26: [null, null],
      rsi14: [null, null],
      macd: [null, null],
    });
  });

  it('refreshes stale history and re-reads from the cache', async () => {
    const oldBar = bar('2026-11-17', 2550, staleAt());
    const newBar = bar('2026-11-18', 2600, freshAt());
    prisma.marketHistory.findMany
      .mockResolvedValueOnce([oldBar])
      .mockResolvedValue([oldBar, newBar]);
    provider.history.mockResolvedValue([
      {
        date: new Date('2026-11-18T00:00:00Z'),
        open: 2595,
        high: 2605,
        low: 2590,
        close: 2600,
        volume: 1000000,
      },
    ]);
    const result = await session(
      request(app.getHttpServer()).get(
        '/api/market/history/RELIANCE.NS?range=1y',
      ),
    ).expect(200);
    expect(provider.history).toHaveBeenCalledWith(
      'RELIANCE.NS',
      expect.any(Date),
      expect.any(Date),
    );
    expect(prisma.marketHistory.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    // The delete + insert run in one transaction (B25), so a failed
    // insert cannot leave today's bar deleted.
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(result.body.bars).toHaveLength(2);
    expect(result.body.stale).toBe(false);
  });

  it('serves stale history when the refresh fails', async () => {
    prisma.marketHistory.findMany.mockResolvedValue([
      bar('2026-11-17', 2550, staleAt()),
    ]);
    provider.history.mockRejectedValue(new Error('Yahoo is down'));
    const result = await session(
      request(app.getHttpServer()).get(
        '/api/market/history/RELIANCE.NS?range=1y',
      ),
    ).expect(200);
    expect(result.body.stale).toBe(true);
    expect(result.body.bars).toHaveLength(1);
  });

  it('reports 503 for history when the provider is down and nothing is cached', async () => {
    provider.history.mockRejectedValue(new Error('Yahoo is down'));
    await session(
      request(app.getHttpServer()).get(
        '/api/market/history/RELIANCE.NS?range=1y',
      ),
    ).expect(503);
  });

  it('returns an honest empty list when a symbol has no history in range', async () => {
    provider.history.mockResolvedValue([]);
    const result = await session(
      request(app.getHttpServer()).get(
        '/api/market/history/NEWCO.NS?range=1mo',
      ),
    ).expect(200);
    expect(result.body.bars).toEqual([]);
    expect(result.body.stale).toBe(false);
  });

  it('searches symbols and rejects empty queries', async () => {
    provider.search.mockResolvedValue([
      {
        symbol: 'RELIANCE.NS',
        name: 'Reliance Industries Limited',
        exchange: 'NSE',
        type: 'EQUITY',
      },
    ]);
    const result = await session(
      request(app.getHttpServer()).get('/api/market/search?q=reliance'),
    ).expect(200);
    expect(provider.search).toHaveBeenCalledWith('reliance');
    expect(result.body).toEqual([
      {
        symbol: 'RELIANCE.NS',
        name: 'Reliance Industries Limited',
        exchange: 'NSE',
        type: 'EQUITY',
      },
    ]);
    await session(
      request(app.getHttpServer()).get('/api/market/search?q=%20%20'),
    ).expect(400);
    await session(
      request(app.getHttpServer()).get('/api/market/search'),
    ).expect(400);
  });

  it('reports 503 when search is unavailable', async () => {
    provider.search.mockRejectedValue(new Error('Yahoo is down'));
    await session(
      request(app.getHttpServer()).get('/api/market/search?q=reliance'),
    ).expect(503);
  });

  it('returns a profile with fundamentals', async () => {
    prisma.marketQuote.findUnique.mockResolvedValue(cachedQuote());
    provider.profile.mockResolvedValue({
      symbol: 'RELIANCE.NS',
      name: 'Reliance Industries Limited',
      sector: 'Energy',
      industry: 'Oil & Gas',
      marketCap: 17000000000000,
      trailingPE: 28.5,
      forwardPE: 24.1,
      dividendYield: 0.4,
      fiftyTwoWeekHigh: 2700,
      fiftyTwoWeekLow: 2200,
      description: 'An Indian multinational conglomerate.',
      currency: 'INR',
      targetMeanPrice: 3200,
      targetMedianPrice: 3150,
      targetHighPrice: 3600,
      targetLowPrice: 2800,
      recommendationMean: 1.9,
      recommendationKey: 'buy',
      numberOfAnalystOpinions: 38,
      recommendationTrend: [
        {
          period: '0m',
          strongBuy: 15,
          buy: 14,
          hold: 7,
          sell: 1,
          strongSell: 1,
        },
      ],
      trailingEps: 92.4,
      forwardEps: 105.2,
      pegRatio: 1.6,
      fiftyDayAverage: 2580,
      twoHundredDayAverage: 2450,
      priceToSalesTrailing12Months: 2.1,
      ceoName: 'Mukesh D. Ambani',
      fullTimeEmployees: 347362,
    });
    const result = await session(
      request(app.getHttpServer()).get('/api/market/profile/RELIANCE.NS'),
    ).expect(200);
    expect(result.body).toMatchObject({
      symbol: 'RELIANCE.NS',
      price: 2600.25,
      fundamentalsAvailable: true,
      fundamentals: {
        sector: 'Energy',
        industry: 'Oil & Gas',
        marketCap: 17000000000000,
        trailingPE: 28.5,
        forwardPE: 24.1,
        dividendYield: 0.4,
        fiftyTwoWeekHigh: 2700,
        fiftyTwoWeekLow: 2200,
        description: 'An Indian multinational conglomerate.',
        targetMeanPrice: 3200,
        targetMedianPrice: 3150,
        targetHighPrice: 3600,
        targetLowPrice: 2800,
        recommendationMean: 1.9,
        recommendationKey: 'buy',
        numberOfAnalystOpinions: 38,
        recommendationTrend: [
          {
            period: '0m',
            strongBuy: 15,
            buy: 14,
            hold: 7,
            sell: 1,
            strongSell: 1,
          },
        ],
        trailingEps: 92.4,
        forwardEps: 105.2,
        pegRatio: 1.6,
        fiftyDayAverage: 2580,
        twoHundredDayAverage: 2450,
        priceToSalesTrailing12Months: 2.1,
        ceoName: 'Mukesh D. Ambani',
        fullTimeEmployees: 347362,
      },
    });
  });

  it('returns the quote when fundamentals fail', async () => {
    prisma.marketQuote.findUnique.mockResolvedValue(cachedQuote());
    provider.profile.mockRejectedValue(new Error('summary down'));
    const result = await session(
      request(app.getHttpServer()).get('/api/market/profile/RELIANCE.NS'),
    ).expect(200);
    expect(result.body).toMatchObject({
      price: 2600.25,
      fundamentals: null,
      fundamentalsAvailable: false,
    });
  });

  it('serves the overview with indices, watchlist quotes and unavailable symbols', async () => {
    prisma.watchlistItem.findMany.mockResolvedValue([
      {
        id: 'watch-1',
        user_id: 'owner',
        symbol: 'RELIANCE.NS',
        name: 'Reliance Industries Limited',
      },
      { id: 'watch-2', user_id: 'owner', symbol: 'TCS.NS', name: 'TCS' },
    ]);
    const quotesBySymbol: Record<string, unknown> = {
      '^NSEI': cachedQuote({
        symbol: '^NSEI',
        name: 'NIFTY 50',
        price: '24500.0000',
        previous_close: '24400.0000',
        sector: null,
      }),
    };
    prisma.marketQuote.findUnique.mockImplementation(async (args: any) =>
      args.where.symbol in quotesBySymbol
        ? quotesBySymbol[args.where.symbol]
        : null,
    );
    provider.quote.mockImplementation(async (symbol: string) => {
      if (symbol === '^BSESN') {
        return {
          symbol: '^BSESN',
          name: 'S&P BSE SENSEX',
          price: 80500,
          previousClose: 80200,
          currency: 'INR',
        };
      }
      if (symbol === 'TCS.NS') {
        return {
          symbol: 'TCS.NS',
          name: 'Tata Consultancy Services',
          price: 4200,
          previousClose: 4180,
          currency: 'INR',
        };
      }
      throw new Error('no data');
    });
    const result = await session(
      request(app.getHttpServer()).get('/api/market/overview'),
    ).expect(200);
    expect(prisma.watchlistItem.findMany).toHaveBeenCalledWith({
      where: { user_id: 'owner' },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    expect(result.body.indices).toHaveLength(9);
    expect(result.body.indices[0]).toMatchObject({
      symbol: '^NSEI',
      name: 'NIFTY 50',
      price: 24500,
      stale: false,
    });
    expect(result.body.indices[1]).toMatchObject({
      symbol: '^BSESN',
      price: 80500,
      stale: false,
    });
    // India VIX joined the overview indices in the revamp: no price
    // here, so it reads as unavailable like the other unpriced indices.
    expect(result.body.indices[3]).toMatchObject({
      symbol: '^INDIAVIX',
      name: 'India VIX',
      price: null,
      stale: true,
      available: false,
    });
    // G11: NIFTY MIDCAP 50, NIFTY NEXT 50 and NASDAQ join the
    // overview in indexNames order — unpriced in this fixture, but
    // named and flagged unavailable rather than zero-priced.
    expect(result.body.indices[6]).toMatchObject({
      symbol: '^NSEMDCP50',
      name: 'NIFTY MIDCAP 50',
      price: null,
      stale: true,
      available: false,
    });
    expect(result.body.indices[7]).toMatchObject({
      symbol: '^NSMIDCP',
      name: 'NIFTY NEXT 50',
      price: null,
      stale: true,
      available: false,
    });
    expect(result.body.indices[8]).toMatchObject({
      symbol: '^IXIC',
      name: 'NASDAQ',
      price: null,
      stale: true,
      available: false,
    });
    expect(result.body.watchlist).toHaveLength(2);
    expect(result.body.watchlist[0]).toMatchObject({
      symbol: 'RELIANCE.NS',
      quote: null,
    });
    expect(result.body.watchlist[1].quote).toMatchObject({
      symbol: 'TCS.NS',
      price: 4200,
    });
    // Unavailable covers the unpriced indices and the unpriced watchlist
    // symbol, then every unpriced NIFTY 50 universe symbol (TCS.NS is
    // priced here, RELIANCE.NS is already listed via the watchlist).
    // G11 added NIFTY MIDCAP 50, NIFTY NEXT 50 and NASDAQ after
    // Silver — all unpriced in this fixture, in overview order.
    expect(result.body.unavailable).toEqual([
      '^NSEBANK',
      '^INDIAVIX',
      'GC=F',
      'SI=F',
      '^NSEMDCP50',
      '^NSMIDCP',
      '^IXIC',
      'RELIANCE.NS',
      ...NIFTY_50_SYMBOLS.filter(
        (symbol) => symbol !== 'TCS.NS' && symbol !== 'RELIANCE.NS',
      ),
    ]);
  });

  it('reports an index as unavailable instead of failing the overview', async () => {
    provider.quote.mockRejectedValue(new Error('Yahoo is down'));
    const result = await session(
      request(app.getHttpServer()).get('/api/market/overview'),
    ).expect(200);
    expect(result.body.indices[0]).toMatchObject({
      symbol: '^NSEI',
      name: 'NIFTY 50',
      price: null,
      // A null price with stale:false would read as "loading" — the
      // fallback says outright that the fetch failed (B29).
      stale: true,
      available: false,
    });
    // Every index is unpriced, and so is every NIFTY 50 universe symbol.
    // G11 indices included — all unpriced here, in overview order.
    expect(result.body.unavailable).toEqual([
      '^NSEI',
      '^BSESN',
      '^NSEBANK',
      '^INDIAVIX',
      'GC=F',
      'SI=F',
      '^NSEMDCP50',
      '^NSMIDCP',
      '^IXIC',
      ...NIFTY_50_SYMBOLS,
    ]);
  });

  describe('price alerts', () => {
    const watchItem = (overrides: Record<string, unknown> = {}) => ({
      id: 'watch-1',
      user_id: 'owner',
      symbol: 'RELIANCE.NS',
      name: 'Reliance Industries Limited',
      note: null,
      alert_direction: 'above',
      alert_price: '2500.00',
      alert_fired_at: null,
      ...overrides,
    });
    // Fresh cached quotes for every symbol, at the given prices.
    const freshQuotes = (prices: Record<string, number>) => {
      prisma.marketQuote.findUnique.mockImplementation(async (args: any) => {
        const symbol = args.where.symbol as string;
        return cachedQuote({
          symbol,
          price: (prices[symbol] ?? 100).toFixed(4),
          fetched_at: freshAt(),
        });
      });
    };

    it('fires a crossed price alert once on the overview load', async () => {
      prisma.watchlistItem.findMany.mockResolvedValue([watchItem()]);
      freshQuotes({ 'RELIANCE.NS': 2600 });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/overview'),
      ).expect(200);
      // Conditional write (B19): fire only if still unfired.
      // B26: the quote currency is stored on the item at fire time.
      expect(prisma.watchlistItem.updateMany).toHaveBeenCalledWith({
        where: { id: 'watch-1', alert_fired_at: null },
        data: { alert_fired_at: expect.any(Date), alert_currency: 'INR' },
      });
      expect(result.body.alerts).toHaveLength(1);
      expect(result.body.alerts[0]).toMatchObject({
        id: 'watch-1',
        symbol: 'RELIANCE.NS',
        alertDirection: 'above',
        alertPrice: 2500,
        price: 2600,
        currency: 'INR',
      });
      expect(typeof result.body.alerts[0].firedAt).toBe('string');
      expect(result.body.watchlist[0].alertFiredAt).toBe(
        result.body.alerts[0].firedAt,
      );
    });

    it('fires a crossed alert exactly once across two simultaneous overview loads (B19)', async () => {
      prisma.watchlistItem.findMany.mockResolvedValue([watchItem()]);
      freshQuotes({ 'RELIANCE.NS': 2600 });
      // The first conditional write wins the race; the second sees
      // count 0 and reports nothing.
      prisma.watchlistItem.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValue({ count: 0 });
      const [first, second] = await Promise.all([
        session(request(app.getHttpServer()).get('/api/market/overview')),
        session(request(app.getHttpServer()).get('/api/market/overview')),
      ]);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      const firedTotal = first.body.alerts.length + second.body.alerts.length;
      expect(firedTotal).toBe(1);
      expect(prisma.watchlistItem.updateMany).toHaveBeenCalledTimes(2);
      expect(prisma.watchlistItem.updateMany).toHaveBeenCalledWith({
        where: { id: 'watch-1', alert_fired_at: null },
        data: { alert_fired_at: expect.any(Date), alert_currency: 'INR' },
      });
    });

    it('does not re-fire an alert that already fired', async () => {
      const firedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      prisma.watchlistItem.findMany.mockResolvedValue([
        watchItem({ alert_fired_at: firedAt }),
      ]);
      freshQuotes({ 'RELIANCE.NS': 2600 });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/overview'),
      ).expect(200);
      expect(result.body.alerts).toEqual([]);
      expect(prisma.watchlistItem.updateMany).not.toHaveBeenCalled();
      expect(result.body.watchlist[0].alertFiredAt).toBe(firedAt.toISOString());
    });

    it('re-arms a fired alert when the price moves back across', async () => {
      const firedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      prisma.watchlistItem.findMany.mockResolvedValue([
        watchItem({ alert_fired_at: firedAt }),
      ]);
      freshQuotes({ 'RELIANCE.NS': 2400 });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/overview'),
      ).expect(200);
      // Conditional write (B19): re-arm only if still fired.
      // B26: re-arm clears the stored fire-time currency.
      expect(prisma.watchlistItem.updateMany).toHaveBeenCalledWith({
        where: { id: 'watch-1', alert_fired_at: { not: null } },
        data: { alert_fired_at: null, alert_currency: null },
      });
      expect(result.body.alerts).toEqual([]);
      expect(result.body.watchlist[0].alertFiredAt).toBeNull();
    });

    it('never fires on a stale quote', async () => {
      prisma.watchlistItem.findMany.mockResolvedValue([watchItem()]);
      prisma.marketQuote.findUnique.mockImplementation(async (args: any) => {
        const symbol = args.where.symbol as string;
        return symbol === 'RELIANCE.NS'
          ? cachedQuote({ price: '2600.2500', fetched_at: staleAt() })
          : cachedQuote({ symbol, price: '100.0000', fetched_at: freshAt() });
      });
      provider.quote.mockRejectedValue(new Error('Yahoo is down'));
      const result = await session(
        request(app.getHttpServer()).get('/api/market/overview'),
      ).expect(200);
      expect(result.body.watchlist[0].quote.stale).toBe(true);
      expect(result.body.alerts).toEqual([]);
      expect(prisma.watchlistItem.updateMany).not.toHaveBeenCalled();
    });

    it('a failed alert write never breaks the overview', async () => {
      prisma.watchlistItem.findMany.mockResolvedValue([watchItem()]);
      freshQuotes({ 'RELIANCE.NS': 2600 });
      prisma.watchlistItem.updateMany.mockRejectedValue(
        new Error('database is down'),
      );
      const result = await session(
        request(app.getHttpServer()).get('/api/market/overview'),
      ).expect(200);
      expect(result.body.alerts).toEqual([]);
      expect(result.body.watchlist).toHaveLength(1);
      expect(result.body.watchlist[0].quote.price).toBe(2600);
    });

    it('serves currently fired alerts for the notification centre', async () => {
      const firedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      prisma.watchlistItem.findMany.mockResolvedValue([
        watchItem({ alert_fired_at: firedAt }),
      ]);
      prisma.marketQuote.findMany.mockResolvedValue([
        { symbol: 'RELIANCE.NS', currency: 'INR' },
      ]);
      const result = await session(
        request(app.getHttpServer()).get('/api/market/alerts'),
      ).expect(200);
      expect(prisma.watchlistItem.findMany).toHaveBeenCalledWith({
        where: {
          user_id: 'owner',
          alert_direction: { not: null },
          alert_fired_at: { gte: expect.any(Date) },
        },
        orderBy: [{ alert_fired_at: 'desc' }, { id: 'asc' }],
        take: 50,
      });
      expect(prisma.marketQuote.findMany).toHaveBeenCalledWith({
        where: { symbol: { in: ['RELIANCE.NS'] } },
      });
      expect(result.body).toEqual([
        {
          id: 'watch-1',
          symbol: 'RELIANCE.NS',
          name: 'Reliance Industries Limited',
          alertDirection: 'above',
          alertPrice: 2500,
          currency: 'INR',
          firedAt: firedAt.toISOString(),
        },
      ]);
    });

    it('prefers the stored fire-time currency over the cached quote (B26)', async () => {
      const firedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      prisma.watchlistItem.findMany.mockResolvedValue([
        watchItem({ alert_fired_at: firedAt, alert_currency: 'USD' }),
      ]);
      // The cached quote says INR, but the alert fired on a USD quote.
      prisma.marketQuote.findMany.mockResolvedValue([
        { symbol: 'RELIANCE.NS', currency: 'INR' },
      ]);
      const result = await session(
        request(app.getHttpServer()).get('/api/market/alerts'),
      ).expect(200);
      expect(result.body[0]).toMatchObject({
        symbol: 'RELIANCE.NS',
        currency: 'USD',
      });
    });

    it('reports an unknown currency as null instead of guessing INR (B26)', async () => {
      const firedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      prisma.watchlistItem.findMany.mockResolvedValue([
        watchItem({ alert_fired_at: firedAt }),
      ]);
      prisma.marketQuote.findMany.mockResolvedValue([]);
      const result = await session(
        request(app.getHttpServer()).get('/api/market/alerts'),
      ).expect(200);
      expect(result.body[0]).toMatchObject({
        symbol: 'RELIANCE.NS',
        currency: null,
      });
    });

    it('expires fired alerts older than seven days from the centre (B26)', async () => {
      const expiredAt = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      prisma.watchlistItem.findMany.mockResolvedValue([
        watchItem({ alert_fired_at: expiredAt }),
      ]);
      // The service filters by recency; a store that honours the
      // filter returns nothing for an expired alert.
      prisma.watchlistItem.findMany.mockImplementation(async (args: any) => {
        const gte = args.where.alert_fired_at.gte as Date;
        return expiredAt >= gte
          ? [watchItem({ alert_fired_at: expiredAt })]
          : [];
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/alerts'),
      ).expect(200);
      expect(result.body).toEqual([]);
    });

    it('dismisses a fired alert, and a still-crossed price does not re-fire it (B26)', async () => {
      prisma.watchlistItem.updateMany.mockResolvedValue({ count: 1 });
      const dismissed = await session(
        request(app.getHttpServer()).delete('/api/market/alerts/watch-1'),
      ).expect(200);
      expect(dismissed.body).toEqual({ dismissed: true });
      expect(prisma.watchlistItem.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'watch-1',
          user_id: 'owner',
          alert_fired_at: { not: null },
        },
        data: { alert_fired_at: expect.any(Date) },
      });
      // The dismiss ages the fired timestamp past the expiry window.
      const writtenAt = (
        prisma.watchlistItem.updateMany.mock.calls[0][0] as {
          data: { alert_fired_at: Date };
        }
      ).data.alert_fired_at;
      expect(Date.now() - writtenAt.getTime()).toBeGreaterThan(
        7 * 24 * 60 * 60 * 1000,
      );
      // A still-crossed overview load must not re-fire it: the stored
      // timestamp is non-null (aged), so the decision is "none".
      prisma.watchlistItem.findMany.mockResolvedValue([
        watchItem({ alert_fired_at: writtenAt }),
      ]);
      freshQuotes({ 'RELIANCE.NS': 2600 });
      const overview = await session(
        request(app.getHttpServer()).get('/api/market/overview'),
      ).expect(200);
      expect(overview.body.alerts).toEqual([]);
      expect(overview.body.watchlist[0].alertFiredAt).toBeNull();
    });

    it('reports 404 when dismissing an alert that is not fired', async () => {
      prisma.watchlistItem.updateMany.mockResolvedValue({ count: 0 });
      await session(
        request(app.getHttpServer()).delete('/api/market/alerts/watch-1'),
      ).expect(404);
    });
  });

  describe('market overview cold load (item 11)', () => {
    it('merges the 50-symbol universe in order, with bounded parallelism', async () => {
      let inFlight = 0;
      let maxInFlight = 0;
      provider.quote.mockImplementation(async (symbol: string) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 10));
        inFlight -= 1;
        return { ...liveQuote, symbol };
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/overview'),
      ).expect(200);
      // Same merged result as the sequential version: every NIFTY 50
      // symbol, in list order, nothing unavailable.
      expect(
        result.body.universe.map((q: { symbol: string }) => q.symbol),
      ).toEqual(NIFTY_50_SYMBOLS);
      expect(result.body.unavailable).toEqual([]);
      // Parallel, but bounded: more than one 10-symbol batch in flight
      // at once, never more than 3 batches x 10 symbols.
      expect(maxInFlight).toBeGreaterThan(10);
      expect(maxInFlight).toBeLessThanOrEqual(30);
    });
  });

  describe('alerts scheduler endpoint (item 12)', () => {
    const alertItem = (overrides: Record<string, unknown> = {}) => ({
      id: 'watch-1',
      user_id: 'owner',
      symbol: 'RELIANCE.NS',
      name: 'Reliance Industries Limited',
      note: null,
      alert_direction: 'above',
      alert_price: '2500.00',
      alert_fired_at: null,
      ...overrides,
    });
    const freshQuotes = (prices: Record<string, number>) => {
      prisma.marketQuote.findUnique.mockImplementation(async (args: any) => {
        const symbol = args.where.symbol as string;
        return cachedQuote({
          symbol,
          price: (prices[symbol] ?? 100).toFixed(4),
          fetched_at: freshAt(),
        });
      });
    };
    const cron = (req: request.Test, secret?: string) =>
      secret === undefined ? req : req.set('X-Alerts-Cron-Secret', secret);

    it('rejects a call with no secret', async () => {
      await request(app.getHttpServer())
        .post('/api/market/alerts/evaluate-all')
        .expect(401);
    });

    it('rejects a call with the wrong secret', async () => {
      await cron(
        request(app.getHttpServer()).post('/api/market/alerts/evaluate-all'),
        'not-the-secret',
      ).expect(401);
    });

    it('evaluates alerts for every user with alerts set, and only them', async () => {
      freshQuotes({ 'RELIANCE.NS': 2600, 'INFY.NS': 2100 });
      prisma.watchlistItem.findMany.mockImplementation(async (args: any) => {
        // evaluateAlertsForAll: the distinct-user query. The owner
        // appears twice — they are evaluated once.
        if (args.select) {
          return [
            { user_id: 'owner' },
            { user_id: 'second' },
            { user_id: 'owner' },
          ];
        }
        if (args.where.user_id === 'second') {
          return [
            alertItem({
              id: 'watch-2',
              user_id: 'second',
              symbol: 'INFY.NS',
              name: 'Infosys Limited',
              alert_price: '2000.00',
            }),
          ];
        }
        return [alertItem()];
      });
      const result = await cron(
        request(app.getHttpServer()).post('/api/market/alerts/evaluate-all'),
        'test-cron-secret',
      ).expect(200);
      expect(result.body).toMatchObject({
        usersWithAlerts: 2,
        usersEvaluated: 2,
        usersFailed: 0,
        firedCount: 2,
      });
      expect(result.body.perUser).toEqual([
        { userId: 'owner', fired: 1 },
        { userId: 'second', fired: 1 },
      ]);
      expect(
        result.body.fired.map((alert: { symbol: string }) => alert.symbol),
      ).toEqual(['RELIANCE.NS', 'INFY.NS']);
      expect(
        result.body.fired.map((alert: { userId: string }) => alert.userId),
      ).toEqual(['owner', 'second']);
      expect(typeof result.body.evaluatedAt).toBe('string');
    });

    it('keeps evaluating other users when one user fails', async () => {
      freshQuotes({ 'RELIANCE.NS': 2600 });
      prisma.watchlistItem.findMany.mockImplementation(async (args: any) => {
        if (args.select) {
          return [{ user_id: 'owner' }, { user_id: 'second' }];
        }
        if (args.where.user_id === 'second') {
          throw new Error('database is down');
        }
        return [alertItem()];
      });
      const result = await cron(
        request(app.getHttpServer()).post('/api/market/alerts/evaluate-all'),
        'test-cron-secret',
      ).expect(200);
      expect(result.body).toMatchObject({
        usersWithAlerts: 2,
        usersEvaluated: 1,
        usersFailed: 1,
        firedCount: 1,
      });
    });

    it('reports no users when nobody has an alert set', async () => {
      prisma.watchlistItem.findMany.mockImplementation(async (args: any) =>
        args.select ? [] : [],
      );
      const result = await cron(
        request(app.getHttpServer()).post('/api/market/alerts/evaluate-all'),
        'test-cron-secret',
      ).expect(200);
      expect(result.body).toMatchObject({
        usersWithAlerts: 0,
        usersEvaluated: 0,
        usersFailed: 0,
        firedCount: 0,
        fired: [],
      });
    });
  });

  describe('financials endpoint (G2/G14)', () => {
    // Older than the 24h financials TTL (staleAt() is only an hour old
    // and still counts as fresh here).
    const oldAt = () => new Date(Date.now() - 25 * 60 * 60 * 1000);
    const providerData = {
      symbol: 'RELIANCE.NS',
      currency: 'INR',
      quarterly: [
        {
          period: '2026-Q3',
          label: 'Q2 FY27',
          periodEnd: '2026-09-30',
          revenue: 484502000000,
          netProfit: 195099600000,
          netMargin: 0.4027,
          eps: 12.63,
          epsActual: 12.63,
          epsEstimate: 12.494,
          surprisePct: 1.09,
        },
      ],
      annual: [
        {
          period: 'FY26',
          label: 'FY26',
          periodEnd: '2026-03-31',
          revenue: 1912186100000,
          netProfit: 760259700000,
          netMargin: 0.3976,
          eps: 52.1,
        },
      ],
      balanceSheet: {
        quarterly: [
          {
            period: '2026-Q3',
            label: 'Q3 2026',
            periodEnd: '2026-09-30',
            totalAssets: 52000000000000,
            totalDebt: 6700000000000,
            stockholdersEquity: 8200000000000,
          },
        ],
        annual: [],
      },
    };
    // The reconciled wire shape: the stock page's null-based periods
    // (lib/market.ts FinancialsResponse) plus the additive fields the
    // backend contract requires (period, latestQuarter, beatMiss,
    // unavailable, stale, source, balance-sheet series).
    const quarterPeriod = {
      period: '2026-Q3',
      label: 'Q2 FY27',
      date: '2026-09-30',
      revenue: 484502000000,
      netIncome: 195099600000,
      operatingMargin: null,
      netMargin: 0.4027,
      eps: 12.63,
      revenueYoY: null,
      profitYoY: null,
    };
    const responseDoc = {
      symbol: 'RELIANCE.NS',
      currency: 'INR',
      asOf: '2026-09-30',
      quarterly: [quarterPeriod],
      annual: [
        {
          period: 'FY26',
          label: 'FY26',
          date: '2026-03-31',
          revenue: 1912186100000,
          netIncome: 760259700000,
          operatingMargin: null,
          netMargin: 0.3976,
          eps: 52.1,
          revenueYoY: null,
          profitYoY: null,
        },
      ],
      latestQuarter: quarterPeriod,
      surprise: [
        {
          label: 'Q2 FY27',
          date: '2026-09-30',
          epsActual: 12.63,
          epsEstimate: 12.494,
          surprisePct: 1.09,
        },
      ],
      beatMiss: { beats: 1, misses: 0, last4: 1 },
      balanceSheet: {
        quarterly: [
          {
            period: '2026-Q3',
            label: 'Q3 2026',
            date: '2026-09-30',
            totalAssets: 52000000000000,
            totalLiabilities: null,
            totalDebt: 6700000000000,
            cashAndEquivalents: null,
            stockholdersEquity: 8200000000000,
          },
        ],
        annual: [],
      },
      statementsAvailable: true,
      unavailable: false,
      stale: false,
      source: 'Yahoo Finance',
    };

    it('serves a fresh cached document without calling the provider', async () => {
      prisma.marketFinancials.findUnique.mockResolvedValue({
        symbol: 'RELIANCE.NS',
        data: responseDoc,
        fetched_at: freshAt(),
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/financials/reliance.ns'),
      ).expect(200);
      expect(result.body).toMatchObject(responseDoc);
      expect(provider.financials).not.toHaveBeenCalled();
    });

    it('refreshes stale financials and caches the new document', async () => {
      prisma.marketFinancials.findUnique.mockResolvedValue({
        symbol: 'RELIANCE.NS',
        data: responseDoc,
        fetched_at: oldAt(),
      });
      provider.financials.mockResolvedValue(providerData);
      const result = await session(
        request(app.getHttpServer()).get('/api/market/financials/RELIANCE.NS'),
      ).expect(200);
      expect(provider.financials).toHaveBeenCalledWith('RELIANCE.NS');
      expect(prisma.marketFinancials.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { symbol: 'RELIANCE.NS' },
          create: expect.objectContaining({
            symbol: 'RELIANCE.NS',
            data: expect.objectContaining({
              quarterly: expect.arrayContaining([
                expect.objectContaining({ revenue: 484502000000 }),
              ]),
            }),
          }),
        }),
      );
      expect(result.body).toMatchObject({
        symbol: 'RELIANCE.NS',
        asOf: '2026-09-30',
        unavailable: false,
        statementsAvailable: true,
        stale: false,
        beatMiss: { beats: 1, misses: 0, last4: 1 },
      });
      expect(result.body.quarterly[0]).toMatchObject({
        period: '2026-Q3',
        label: 'Q2 FY27',
        netIncome: 195099600000,
      });
      expect(result.body.surprise[0]).toMatchObject({
        epsActual: 12.63,
        surprisePct: 1.09,
      });
      expect(result.body.latestQuarter).toMatchObject({
        period: '2026-Q3',
      });
      expect(result.body.balanceSheet.quarterly[0]).toMatchObject({
        totalAssets: 52000000000000,
      });
    });

    it('serves a stale cached document when the provider is down', async () => {
      prisma.marketFinancials.findUnique.mockResolvedValue({
        symbol: 'RELIANCE.NS',
        data: responseDoc,
        fetched_at: oldAt(),
      });
      provider.financials.mockRejectedValue(new Error('Yahoo is down'));
      const result = await session(
        request(app.getHttpServer()).get('/api/market/financials/RELIANCE.NS'),
      ).expect(200);
      expect(result.body).toMatchObject({ symbol: 'RELIANCE.NS', stale: true });
    });

    it('reports unavailable (never zeros) when Yahoo has no financials', async () => {
      provider.financials.mockResolvedValue({
        symbol: 'UNKNOWN.NS',
        currency: 'INR',
        quarterly: [],
        annual: [],
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/financials/UNKNOWN.NS'),
      ).expect(200);
      expect(result.body).toMatchObject({
        symbol: 'UNKNOWN.NS',
        quarterly: [],
        annual: [],
        latestQuarter: null,
        surprise: [],
        beatMiss: { beats: 0, misses: 0, last4: 0 },
        statementsAvailable: false,
        unavailable: true,
      });
    });

    it('reports unavailable when the provider is down and nothing is cached', async () => {
      provider.financials.mockRejectedValue(new Error('Yahoo is down'));
      const result = await session(
        request(app.getHttpServer()).get('/api/market/financials/UNKNOWN.NS'),
      ).expect(200);
      expect(result.body.unavailable).toBe(true);
      expect(result.body.quarterly).toEqual([]);
    });

    it('rejects invalid symbols with 400', async () => {
      await session(
        request(app.getHttpServer()).get('/api/market/financials/BAD%20SYMBOL'),
      ).expect(400);
      expect(provider.financials).not.toHaveBeenCalled();
    });
  });

  describe('screener universes (G3)', () => {
    // 100 flat bars so the 3mo history cache covers the range and the
    // provider history mock is never consulted.
    const screenBars = (symbol: string) => {
      const bars = [];
      for (let i = 99; i >= 0; i--) {
        bars.push({
          id: `bar-${symbol}-${i}`,
          symbol,
          date: new Date(Date.now() - i * 24 * 60 * 60 * 1000),
          open: '995.0000',
          high: '1005.0000',
          low: '990.0000',
          close: '1000.0000',
          volume: 1000000n,
          fetched_at: freshAt(),
        });
      }
      return bars;
    };
    const screenQuote = async (symbol: string) => ({
      symbol,
      name: `${symbol} Ltd`,
      price: 1000,
      previousClose: 990,
      currency: 'INR',
      volume: 100000,
      marketCap: 1000000000000,
    });
    const screenProfile = async (symbol: string) => ({
      symbol,
      sector: 'Financial Services',
      industry: 'Banks',
      marketCap: 1000000000000,
      trailingPE: 18,
      dividendYield: 0.01,
      fiftyTwoWeekHigh: 1200,
      fiftyTwoWeekLow: 800,
      returnOnEquity: 0.18,
      debtToEquity: 0.5,
      pegRatio: 1.2,
    });
    const screenerTop3 = [
      {
        symbol: 'RELIANCE.NS',
        price: 2600,
        previousClose: 2580,
        changePercent: 0.78,
        currency: 'INR',
        volume: 5000000,
        marketCap: 18000000000000,
        trailingPE: 28,
        dividendYield: 0.006,
        fiftyTwoWeekHigh: 3000,
        fiftyTwoWeekLow: 2200,
      },
      {
        symbol: 'HDFCBANK.NS',
        price: 1950,
        previousClose: 1940,
        changePercent: 0.52,
        currency: 'INR',
        volume: 4000000,
        marketCap: 13000000000000,
        trailingPE: 19,
        dividendYield: 0.012,
        fiftyTwoWeekHigh: 2100,
        fiftyTwoWeekLow: 1600,
      },
      {
        symbol: 'TCS.NS',
        price: 4100,
        previousClose: 4080,
        changePercent: 0.49,
        currency: 'INR',
        volume: 1000000,
        marketCap: 15000000000000,
        trailingPE: 26,
        dividendYield: 0.014,
        fiftyTwoWeekHigh: 4500,
        fiftyTwoWeekLow: 3200,
      },
    ];

    beforeEach(() => {
      prisma.marketHistory.findMany.mockImplementation((args: any) =>
        screenBars(args.where.symbol),
      );
      provider.quote.mockImplementation(screenQuote);
      provider.profile.mockImplementation(screenProfile);
    });

    const postScreen = (body: Record<string, unknown>) =>
      session(request(app.getHttpServer()).post('/api/market/screen')).send(
        body,
      );

    it("keeps today's default universe: NIFTY 50 + holdings + watchlist", async () => {
      const result = await postScreen({}).expect(200);
      expect(result.body).toMatchObject({
        universeKind: 'mine',
        universeSize: 50,
        failedOpen: false,
        evaluatedCount: 50,
      });
      expect(result.body.universe).toHaveLength(50);
      expect(result.body.matches).toHaveLength(50);
      expect(result.body.matches[0]).toMatchObject({
        // Screener ROE is percent (mock profile 0.18 → 18); the stock
        // page's profile fundamentals stay fractions.
        returnOnEquity: 18,
        debtToEquity: 0.5,
        pegRatio: 1.2,
        volume: 100000,
      });
      expect(provider.topIndianByMarketCap).not.toHaveBeenCalled();
    });

    it('screens the NIFTY 100 universe (98 unique symbols)', async () => {
      const result = await postScreen({ universe: 'nifty100' }).expect(200);
      expect(result.body).toMatchObject({
        universeKind: 'nifty100',
        universeSize: 98,
        failedOpen: false,
      });
      expect(result.body.matches).toHaveLength(50);
    });

    it('screens an index universe (SENSEX)', async () => {
      const result = await postScreen({ index: 'SENSEX' }).expect(200);
      expect(result.body).toMatchObject({
        universeKind: 'sensex',
        universeSize: 30,
        failedOpen: false,
      });
    });

    it('screens the top-500 universe from the Yahoo screener', async () => {
      provider.topIndianByMarketCap.mockResolvedValue(screenerTop3);
      const result = await postScreen({ universe: 'all' }).expect(200);
      expect(result.body).toMatchObject({
        universeKind: 'all',
        universeSize: 3,
        failedOpen: false,
        evaluatedCount: 3,
      });
      expect(result.body.universe).toEqual([
        'RELIANCE.NS',
        'HDFCBANK.NS',
        'TCS.NS',
      ]);
      expect(result.body.matches).toHaveLength(3);
      // Screener prices (not the quote mock's 1000) flow into matches.
      expect(result.body.matches[0]).toMatchObject({
        symbol: 'RELIANCE.NS',
        price: 2600,
        marketCap: 18000000000000,
      });
    });

    it('applies the new G3 filters on the top-500 universe', async () => {
      provider.topIndianByMarketCap.mockResolvedValue(screenerTop3);
      // 52-week positions: RELIANCE 0.5, HDFC 0.7, TCS ~0.69 — the
      // request carries percent (60), validation stores a fraction.
      const byPosition = await postScreen({
        universe: 'all',
        week52PositionMin: 60,
      }).expect(200);
      expect(
        byPosition.body.matches.map((m: { symbol: string }) => m.symbol),
      ).toEqual(['TCS.NS', 'HDFCBANK.NS']);
      // ROE 18% everywhere (mock profile 0.18 → percent in screen):
      // a 20 minimum matches nothing.
      const byRoe = await postScreen({
        universe: 'all',
        roeMin: 20,
      }).expect(200);
      expect(byRoe.body.matches).toHaveLength(0);
      // Debt/equity 0.5 everywhere: a 0.4 maximum matches nothing.
      const byDebt = await postScreen({
        universe: 'all',
        debtEquityMax: 0.4,
      }).expect(200);
      expect(byDebt.body.matches).toHaveLength(0);
      // Volume: only RELIANCE + HDFC clear 2,000,000.
      const byVolume = await postScreen({
        universe: 'all',
        volumeMin: 2000000,
      }).expect(200);
      expect(
        byVolume.body.matches.map((m: { symbol: string }) => m.symbol),
      ).toEqual(['RELIANCE.NS', 'HDFCBANK.NS']);
    });

    it('fails open to NIFTY 50 when the Yahoo screener is down', async () => {
      provider.topIndianByMarketCap.mockRejectedValue(
        new Error('Yahoo screener is down'),
      );
      const result = await postScreen({ universe: 'all' }).expect(200);
      expect(result.body).toMatchObject({
        universeKind: 'nifty50',
        universeSize: 50,
        failedOpen: true,
      });
      expect(result.body.note).toMatch(/fell back to the NIFTY 50/);
      expect(result.body.matches).toHaveLength(50);
    });

    it('rejects an invalid universe value with 400', async () => {
      await postScreen({ universe: 'nifty100', roeMin: 'high' }).expect(400);
    });
  });

  describe('valuation endpoint (G22)', () => {
    const providerData = {
      symbol: 'RELIANCE.NS',
      points: [
        { date: '2026-03-31', pe: 20 },
        { date: '2026-06-30', pe: 20 },
      ],
      medianPe: 20,
      currentPe: 20.2,
      currentPeAsOf: '2026-07-01',
    };

    it('serves the derived P/E series and caches the document', async () => {
      provider.valuation.mockResolvedValue(providerData);
      const result = await session(
        request(app.getHttpServer()).get('/api/market/valuation/RELIANCE.NS'),
      ).expect(200);
      expect(result.body).toMatchObject({
        symbol: 'RELIANCE.NS',
        points: providerData.points,
        medianPe: 20,
        currentPe: 20.2,
        currentPeAsOf: '2026-07-01',
        unavailable: false,
        stale: false,
        source: 'yahoo-fundamentals',
        derived: true,
      });
      expect(provider.valuation).toHaveBeenCalledWith('RELIANCE.NS');
      expect(prisma.marketValuation.upsert).toHaveBeenCalled();
    });

    it('serves a fresh cached document without calling the provider', async () => {
      const cached = {
        symbol: 'RELIANCE.NS',
        points: providerData.points,
        medianPe: 20,
        currentPe: 20.2,
        currentPeAsOf: '2026-07-01',
        unavailable: false,
        stale: false,
        source: 'yahoo-fundamentals',
        derived: true,
        method: 'cached',
      };
      prisma.marketValuation.findUnique.mockResolvedValue({
        symbol: 'RELIANCE.NS',
        data: cached,
        fetched_at: freshAt(),
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/valuation/RELIANCE.NS'),
      ).expect(200);
      expect(result.body).toEqual(cached);
      expect(provider.valuation).not.toHaveBeenCalled();
    });

    it('reports unavailable (never a fabricated series) when Yahoo has no EPS series', async () => {
      provider.valuation.mockResolvedValue({
        symbol: 'UNKNOWN.NS',
        points: [],
        medianPe: null,
        currentPe: null,
        currentPeAsOf: null,
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/valuation/UNKNOWN.NS'),
      ).expect(200);
      expect(result.body).toMatchObject({
        symbol: 'UNKNOWN.NS',
        points: [],
        medianPe: null,
        currentPe: null,
        unavailable: true,
        source: 'yahoo-fundamentals',
      });
    });

    it('reports unavailable when the provider fails and nothing is cached', async () => {
      provider.valuation.mockRejectedValue(new Error('Yahoo is down'));
      const result = await session(
        request(app.getHttpServer()).get('/api/market/valuation/UNKNOWN.NS'),
      ).expect(200);
      expect(result.body.unavailable).toBe(true);
      expect(result.body.points).toEqual([]);
    });
  });

  describe('movers endpoint (G25)', () => {
    // Per-symbol quotes so the universe top-up is attributable:
    // every NIFTY 50 name prices at 1000 vs a 950 previous close.
    const perSymbolQuote = async (symbol: string) => ({
      symbol,
      name: `${symbol} Ltd`,
      price: 1000,
      previousClose: 950,
      currency: 'INR',
      volume: 1000000,
      marketCap: 500000000000,
    });
    const screenerRow = (symbol: string, changePercent: number) => ({
      symbol,
      price: 2700,
      previousClose: 2600,
      changePercent,
      currency: 'INR',
      volume: 5000000,
      marketCap: 9000000000000,
    });

    it('tops the Yahoo screener lists up to 10 from the universe', async () => {
      provider.quote.mockImplementation(perSymbolQuote);
      provider.movers.mockResolvedValue({
        gainers: [screenerRow('RELIANCE.NS', 5.2)],
        losers: [screenerRow('ITC.NS', -3.1)],
        mostActive: [],
        trending: ['RELIANCE.NS'],
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/movers'),
      ).expect(200);
      expect(result.body.gainers).toHaveLength(10);
      expect(result.body.gainers[0]).toMatchObject({
        symbol: 'RELIANCE.NS',
        changePercent: 5.2,
      });
      expect(result.body.losers).toHaveLength(10);
      expect(result.body.losers[0]).toMatchObject({
        symbol: 'ITC.NS',
        changePercent: -3.1,
      });
      expect(result.body.mostActive).toHaveLength(10);
      expect(result.body.trending).toEqual(['RELIANCE.NS']);
      expect(result.body.source).toBe('yahoo-screener+universe');
      expect(result.body.failedOpen).toBe(false);
    });

    it('fails open to the universe top 10 when Yahoo returns nothing', async () => {
      provider.quote.mockImplementation(perSymbolQuote);
      provider.movers.mockResolvedValue({
        gainers: [],
        losers: [],
        mostActive: [],
        trending: [],
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/movers'),
      ).expect(200);
      expect(result.body.gainers).toHaveLength(10);
      expect(result.body.losers).toHaveLength(10);
      expect(result.body.mostActive).toHaveLength(10);
      expect(result.body.source).toBe('nifty50-universe');
      expect(result.body.failedOpen).toBe(true);
    });
  });

  describe('sector endpoint (G17)', () => {
    it('returns the sector aggregates, constituents and trend flag', async () => {
      provider.quote.mockImplementation(async (symbol: string) => ({
        symbol,
        name: `${symbol} Ltd`,
        price: 1000,
        previousClose: 950,
        currency: 'INR',
        volume: 1000000,
        marketCap: 500000000000,
      }));
      provider.profile.mockImplementation(async (symbol: string) => ({
        symbol,
        sector: 'Financial Services',
        currency: 'INR',
        trailingPE: 20,
      }));
      const result = await session(
        request(app.getHttpServer()).get(
          '/api/market/sector/financial-services',
        ),
      ).expect(200);
      // 11 Financial Services constituents in the Nov 2026 map.
      expect(result.body).toMatchObject({
        slug: 'financial-services',
        name: 'Financial Services',
        stockCount: 11,
        avgDayChange: 5.26,
        avgPe: 20,
        advancing: 11,
        declining: 0,
        unchanged: 0,
        trendUnavailable: true,
      });
      expect(result.body.constituents).toHaveLength(11);
      expect(result.body.constituents[0]).toMatchObject({
        price: 1000,
        dayChange: 5.26,
        pe: 20,
      });
      expect(result.body.trend).toEqual([]);
    });

    it('404s on an unknown slug', async () => {
      await session(
        request(app.getHttpServer()).get('/api/market/sector/not-a-sector'),
      ).expect(404);
    });
  });

  describe('news hub endpoint (G24)', () => {
    it('merges, dedupes, categorises and scores the hub tickers', async () => {
      provider.news.mockImplementation(async (symbol: string) => {
        if (symbol !== 'RELIANCE.NS') return [];
        return [
          {
            title: 'Reliance Q2 profit rises 10% on strong retail',
            publisher: 'Reuters',
            link: 'https://example.com/reliance-q2',
            publishedAt: new Date('2026-12-04T10:00:00Z'),
            relatedTickers: ['RELIANCE.NS'],
          },
          {
            title: 'RBI holds repo rate as inflation eases',
            publisher: 'Mint',
            link: 'https://example.com/rbi-rate',
            publishedAt: new Date('2026-12-04T09:00:00Z'),
            relatedTickers: ['RELIANCE.NS'],
          },
        ];
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/news'),
      ).expect(200);
      expect(result.body.items).toHaveLength(2);
      expect(result.body.items[0]).toMatchObject({
        title: 'Reliance Q2 profit rises 10% on strong retail',
        category: 'Earnings',
        symbol: 'RELIANCE.NS',
      });
      expect(result.body.items[0].sentiment.label).toBe('positive');
      expect(result.body.items[1]).toMatchObject({ category: 'Economy' });
      expect(result.body.counts).toEqual({
        All: 2,
        Markets: 0,
        Earnings: 1,
        Economy: 1,
      });
      expect(result.body.tickers).toHaveLength(12);
      expect(result.body.stale).toBe(false);
      expect(prisma.marketNewsHub.upsert).toHaveBeenCalled();
    });

    it('dedupes the same story across tickers and serves the cached document', async () => {
      provider.news.mockResolvedValue([
        {
          title: 'Shared headline',
          publisher: 'Reuters',
          link: 'https://example.com/shared',
          publishedAt: new Date('2026-12-04T10:00:00Z'),
          relatedTickers: ['RELIANCE.NS'],
        },
      ]);
      const first = await session(
        request(app.getHttpServer()).get('/api/market/news'),
      ).expect(200);
      expect(first.body.items).toHaveLength(1);
      const cached = {
        items: first.body.items,
        counts: first.body.counts,
        tickers: first.body.tickers,
        fetchedAt: first.body.fetchedAt,
        stale: false,
        source: 'Yahoo Finance',
      };
      prisma.marketNewsHub.findUnique.mockResolvedValue({
        id: 'hub',
        data: cached,
        fetched_at: freshAt(),
      });
      provider.news.mockClear();
      const second = await session(
        request(app.getHttpServer()).get('/api/market/news'),
      ).expect(200);
      expect(second.body).toEqual(cached);
      expect(provider.news).not.toHaveBeenCalled();
    });

    it('returns an honest empty hub when every ticker fails', async () => {
      provider.news.mockRejectedValue(new Error('Yahoo is down'));
      const result = await session(
        request(app.getHttpServer()).get('/api/market/news'),
      ).expect(200);
      expect(result.body.items).toEqual([]);
      expect(result.body.counts).toEqual({
        All: 0,
        Markets: 0,
        Earnings: 0,
        Economy: 0,
      });
    });
  });

  describe('mood endpoint (Market Mood Index)', () => {
    // 250 flat daily closes at 24000: momentum 50. Every NIFTY 50
    // quote prices up (1000 vs 950): breadth 100. VIX 13.5 → 77.5.
    // No cached constituent history: extremes unavailable → 50.
    // Total 0.3×50 + 0.3×100 + 0.2×77.5 + 0.2×50 = 70.5 → Greed.
    const niftyBars = Array.from({ length: 250 }, (_, i) => {
      const day = new Date(Date.UTC(2025, 11, 1 + i));
      return bar(day.toISOString().slice(0, 10), 24000, freshAt());
    });
    const moodQuotes = async (symbol: string) => {
      if (symbol === '^INDIAVIX') {
        return {
          symbol,
          name: 'India VIX',
          price: 13.5,
          previousClose: 13.1,
          currency: 'INR',
        };
      }
      return {
        symbol,
        name: `${symbol} Ltd`,
        price: 1000,
        previousClose: 950,
        currency: 'INR',
        volume: 1000000,
        marketCap: 500000000000,
      };
    };

    it('computes the mood from live inputs and caches the document', async () => {
      prisma.marketHistory.findMany.mockImplementation(async (args: any) =>
        args.where.symbol === '^NSEI' ? niftyBars : [],
      );
      provider.quote.mockImplementation(moodQuotes);
      const result = await session(
        request(app.getHttpServer()).get('/api/market/mood'),
      ).expect(200);
      expect(result.body.available).toBe(true);
      expect(result.body.score).toBe(70.5);
      expect(result.body.label).toBe('greed');
      expect(result.body.components.momentum).toMatchObject({
        available: true,
        score: 50,
      });
      expect(result.body.components.breadth).toMatchObject({
        available: true,
        score: 100,
      });
      expect(result.body.components.volatility).toMatchObject({
        available: true,
        score: 77.5,
      });
      expect(result.body.components.extremes).toMatchObject({
        available: false,
        score: 50,
      });
      expect(result.body.source).toBe('Yahoo Finance');
      expect(result.body.stale).toBe(false);
      expect(result.body.method).toMatch(/50-day average/);
      expect(prisma.marketMood.upsert).toHaveBeenCalled();
    });

    it('serves the cached document without recomputing', async () => {
      const cached = {
        available: true,
        score: 70.5,
        label: 'greed',
        components: {
          momentum: {
            available: true,
            score: 50,
            weight: 0.3,
            value: 'NIFTY 50 24,000 vs 50-day average 24,000',
            detail: '0.00% above the 50-day average.',
            reason: null,
          },
          breadth: {
            available: true,
            score: 100,
            weight: 0.3,
            value: '50 advancing · 0 declining',
            detail: '100.0% of priced NIFTY 50 constituents are up today.',
            reason: null,
          },
          volatility: {
            available: true,
            score: 77.5,
            weight: 0.2,
            value: 'India VIX 13.50',
            detail:
              'Volatility is low — the market is calm, which reads greedy.',
            reason: null,
          },
          extremes: {
            available: false,
            score: 50,
            weight: 0.2,
            value: '0 near high · 0 near low',
            detail: 'Needs at least 5 stocks near a 52-week extreme.',
            reason: 'Needs at least 5 stocks near a 52-week extreme; got 0.',
          },
        },
        asOf: '2026-08-07',
        method: 'cached',
        reason: null,
        source: 'Yahoo Finance',
        fetchedAt: new Date().toISOString(),
        stale: false,
      };
      prisma.marketMood.findUnique.mockResolvedValue({
        id: 'mood',
        data: cached,
        fetched_at: freshAt(),
      });
      provider.quote.mockClear();
      const result = await session(
        request(app.getHttpServer()).get('/api/market/mood'),
      ).expect(200);
      expect(result.body).toEqual(cached);
      expect(provider.quote).not.toHaveBeenCalled();
      expect(prisma.marketMood.upsert).not.toHaveBeenCalled();
    });

    it('returns an honest unavailable read when every input fails', async () => {
      provider.quote.mockRejectedValue(new Error('Yahoo is down'));
      provider.history.mockRejectedValue(new Error('Yahoo is down'));
      const result = await session(
        request(app.getHttpServer()).get('/api/market/mood'),
      ).expect(200);
      expect(result.body.available).toBe(false);
      expect(result.body.score).toBeNull();
      expect(result.body.label).toBeNull();
      expect(result.body.reason).toMatch(/No market data could be loaded/);
    });

    it('requires authentication', async () => {
      await request(app.getHttpServer()).get('/api/market/mood').expect(401);
      expect(prisma.marketMood.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('profile insider feed + shareholding (G23/G16)', () => {
    it('passes the Yahoo aggregates through, never as promoter/FII/DII', async () => {
      provider.profile.mockResolvedValue({
        symbol: 'NVDA',
        sector: 'Information Technology',
        currency: 'USD',
        insiderFeed: [
          {
            date: '2026-06-15',
            insider: 'Colette Kress',
            relation: 'Chief Financial Officer',
            transactionType: 'buy',
            shares: 5000,
            value: 600000,
          },
        ],
        insiderSentiment: { buys: 3, sells: 12, net: -9 },
        shareholding: {
          insidersPct: 0.02,
          institutionsPct: 0.35,
          publicPct: 0.63,
          source: 'yahoo-aggregates',
        },
      });
      const result = await session(
        request(app.getHttpServer()).get('/api/market/profile/NVDA'),
      ).expect(200);
      expect(result.body.fundamentals).toMatchObject({
        insiderFeed: [
          {
            date: '2026-06-15',
            insider: 'Colette Kress',
            transactionType: 'buy',
            shares: 5000,
          },
        ],
        insiderSentiment: { buys: 3, sells: 12, net: -9 },
        shareholding: {
          insidersPct: 0.02,
          institutionsPct: 0.35,
          publicPct: 0.63,
          source: 'yahoo-aggregates',
        },
      });
    });
  });

  describe('peers endpoint (G9)', () => {
    it('carries P/B and the 52-week range on the current and peer rows', async () => {
      // The profile mock returns the same fundamentals for every
      // symbol. RELIANCE.NS is 'Oil, Gas & Consumable Fuels' in the
      // sector map, so its same-sector NIFTY 50 peers are BPCL,
      // COALINDIA and ONGC.
      provider.profile.mockImplementation(async (symbol: string) => ({
        symbol,
        sector: 'Oil, Gas & Consumable Fuels',
        currency: 'INR',
        priceToBook: 2.5,
        fiftyTwoWeekHigh: 3000,
        fiftyTwoWeekLow: 2200,
      }));
      const result = await session(
        request(app.getHttpServer()).get('/api/market/peers/RELIANCE.NS'),
      ).expect(200);
      expect(result.body.current).toMatchObject({
        symbol: 'RELIANCE.NS',
        priceToBook: 2.5,
        fiftyTwoWeekHigh: 3000,
        fiftyTwoWeekLow: 2200,
      });
      expect(
        result.body.peers.map((p: { symbol: string }) => p.symbol),
      ).toEqual(['BPCL.NS', 'COALINDIA.NS', 'ONGC.NS']);
      for (const row of result.body.peers) {
        expect(row).toMatchObject({
          priceToBook: 2.5,
          fiftyTwoWeekHigh: 3000,
          fiftyTwoWeekLow: 2200,
        });
      }
    });

    it('leaves P/B and the 52-week range null when Yahoo reports none', async () => {
      provider.profile.mockImplementation(async (symbol: string) => ({
        symbol,
        sector: 'Oil, Gas & Consumable Fuels',
        currency: 'INR',
      }));
      const result = await session(
        request(app.getHttpServer()).get('/api/market/peers/RELIANCE.NS'),
      ).expect(200);
      expect(result.body.current).toMatchObject({
        priceToBook: null,
        fiftyTwoWeekHigh: null,
        fiftyTwoWeekLow: null,
      });
      expect(result.body.peers[0]).toMatchObject({
        priceToBook: null,
        fiftyTwoWeekHigh: null,
        fiftyTwoWeekLow: null,
      });
    });
  });
});
