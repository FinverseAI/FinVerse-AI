import YahooFinance from 'yahoo-finance2';
import {
  hasAdequateSeries,
  isYahooRateLimitError,
  YahooFinanceProvider,
  YAHOO_MAX_RETRIES,
  YAHOO_TIMEOUT_MS,
} from './market.provider';

describe('YahooFinanceProvider profile mapping', () => {
  const quoteSummary = jest.fn();
  const client = { quoteSummary } as unknown as InstanceType<
    typeof YahooFinance
  >;

  beforeEach(() => {
    quoteSummary.mockReset();
  });

  it('maps the deeper fundamentals from financialData and defaultKeyStatistics', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {
        sector: 'Financial Services',
        industry: 'Banks',
        longBusinessSummary: 'A large Indian bank.',
      },
      summaryDetail: {
        marketCap: 14000000000000,
        trailingPE: 19.5,
        forwardPE: 17.2,
        dividendYield: 0.012,
        fiftyTwoWeekHigh: 860,
        fiftyTwoWeekLow: 700,
        payoutRatio: 0.24,
      },
      price: {
        longName: 'HDFC Bank Limited',
        currency: 'INR',
      },
      financialData: {
        returnOnEquity: 0.168,
        debtToEquity: 12.4,
        revenueGrowth: 0.19,
        earningsGrowth: 0.22,
      },
      defaultKeyStatistics: {
        bookValue: 412.5,
        priceToBook: 1.95,
        beta: 1.05,
        sharesOutstanding: 7650000000,
      },
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('HDFCBANK.NS');
    expect(quoteSummary).toHaveBeenCalledWith(
      'HDFCBANK.NS',
      {
        modules: [
          'assetProfile',
          'summaryDetail',
          'price',
          'financialData',
          'defaultKeyStatistics',
          'recommendationTrend',
          // G5/G6: earnings calendar + dividend dates, same call.
          'calendarEvents',
          // G23/G16: insider trades + holders + net purchase activity +
          // aggregate holder breakdown, same call.
          'insiderTransactions',
          'insiderHolders',
          'majorDirectHolders',
          'netSharePurchaseActivity',
          'majorHoldersBreakdown',
        ],
      },
      expect.objectContaining({
        fetchOptions: expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      }),
    );
    expect(profile).toMatchObject({
      symbol: 'HDFCBANK.NS',
      name: 'HDFC Bank Limited',
      marketCap: 14000000000000,
      bookValue: 412.5,
      priceToBook: 1.95,
      returnOnEquity: 0.168,
      debtToEquity: 12.4,
      revenueGrowth: 0.19,
      earningsGrowth: 0.22,
      payoutRatio: 0.24,
      beta: 1.05,
      sharesOutstanding: 7650000000,
    });
  });

  it('leaves absent fundamentals undefined instead of inventing zeros', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('UNKNOWN.NS');
    expect(profile.bookValue).toBeUndefined();
    expect(profile.priceToBook).toBeUndefined();
    expect(profile.returnOnEquity).toBeUndefined();
    expect(profile.debtToEquity).toBeUndefined();
    expect(profile.revenueGrowth).toBeUndefined();
    expect(profile.earningsGrowth).toBeUndefined();
    expect(profile.payoutRatio).toBeUndefined();
    expect(profile.beta).toBeUndefined();
    expect(profile.sharesOutstanding).toBeUndefined();
    expect(profile.marketCap).toBeUndefined();
  });

  it('maps the analyst view: targets, consensus and the latest recommendation trend', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {
        targetMeanPrice: 950,
        targetMedianPrice: 940,
        targetHighPrice: 1100,
        targetLowPrice: 800,
        recommendationMean: 1.8,
        recommendationKey: 'buy',
        numberOfAnalystOpinions: 42,
      },
      defaultKeyStatistics: {},
      recommendationTrend: {
        trend: [
          {
            period: '0m',
            strongBuy: 12,
            buy: 18,
            hold: 9,
            sell: 2,
            strongSell: 1,
          },
          {
            period: '-1m',
            strongBuy: 10,
            buy: 17,
            hold: 11,
            sell: 3,
            strongSell: 1,
          },
          {
            period: '-2m',
            strongBuy: 9,
            buy: 16,
            hold: 12,
            sell: 3,
            strongSell: 2,
          },
        ],
        maxAge: 86400,
      },
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('HDFCBANK.NS');
    expect(profile).toMatchObject({
      targetMeanPrice: 950,
      targetMedianPrice: 940,
      targetHighPrice: 1100,
      targetLowPrice: 800,
      recommendationMean: 1.8,
      recommendationKey: 'buy',
      numberOfAnalystOpinions: 42,
      // Only the latest ("0m") period, never the whole history.
      recommendationTrend: [
        {
          period: '0m',
          strongBuy: 12,
          buy: 18,
          hold: 9,
          sell: 2,
          strongSell: 1,
        },
      ],
    });
  });

  it('maps real EPS, PEG, the 50/200-day averages and P/S (G4)', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {
        fiftyDayAverage: 812.4,
        twoHundredDayAverage: 790.1,
        priceToSalesTrailing12Months: 4.32,
      },
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {
        trailingEps: 44.1,
        forwardEps: 52.6,
        pegRatio: 1.18,
      },
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('HDFCBANK.NS');
    expect(profile).toMatchObject({
      trailingEps: 44.1,
      forwardEps: 52.6,
      pegRatio: 1.18,
      fiftyDayAverage: 812.4,
      twoHundredDayAverage: 790.1,
      priceToSalesTrailing12Months: 4.32,
    });
  });

  it('maps the earnings calendar, dividend dates and last dividend (G5/G6)', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {
        dividendRate: 9.5,
        exDividendDate: new Date('2026-08-14T00:00:00Z'),
      },
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {
        lastDividendDate: new Date('2025-08-16T00:00:00Z'),
        lastDividendValue: 5.5,
      },
      // Yahoo nests the earnings dates under calendarEvents.earnings
      // (not flat on calendarEvents) — the mapping follows the
      // yahoo-finance2@4.0.6 CalendarEvents type, not the audit text.
      calendarEvents: {
        earnings: {
          earningsDate: [
            new Date('2026-10-24T00:00:00Z'),
            new Date('2027-01-22T00:00:00Z'),
          ],
          isEarningsDateEstimate: true,
        },
        exDividendDate: new Date('2026-08-14T00:00:00Z'),
        dividendDate: new Date('2026-08-28T00:00:00Z'),
      },
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('HDFCBANK.NS');
    expect(profile).toMatchObject({
      earningsDate: ['2026-10-24', '2027-01-22'],
      earningsDateIsEstimate: true,
      exDividendDate: '2026-08-14',
      dividendDate: '2026-08-28',
      lastDividendDate: '2025-08-16',
      lastDividendValue: 5.5,
      dividendRate: 9.5,
      // Dividend history is not fetched from chart here (see
      // market.provider.ts) — the profile carries last-dividend-only.
      dividendHistory: null,
    });
  });

  it('leaves absent calendar and dividend dates null-shaped and the estimate flag false (G5/G6)', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
      calendarEvents: { earnings: { earningsDate: [] } },
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('UNKNOWN.NS');
    expect(profile.earningsDate).toBeUndefined();
    expect(profile.earningsDateIsEstimate).toBe(false);
    expect(profile.exDividendDate).toBeUndefined();
    expect(profile.dividendDate).toBeUndefined();
    expect(profile.lastDividendDate).toBeUndefined();
    expect(profile.lastDividendValue).toBeUndefined();
    expect(profile.dividendRate).toBeUndefined();
    expect(profile.dividendHistory).toBeNull();
  });

  it('leaves the estimate flag false when the calendar module is absent entirely (G5/G6)', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('UNKNOWN.NS');
    expect(profile.earningsDate).toBeUndefined();
    expect(profile.earningsDateIsEstimate).toBe(false);
  });

  it('maps day stats, bid/ask and average volumes from summaryDetail and price (G7)', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {
        open: 2590.1,
        dayHigh: 2612.4,
        dayLow: 2581.0,
        previousClose: 2580.0,
        bid: 2600.2,
        ask: 2600.9,
        averageVolume: 12345678,
      },
      price: {
        currency: 'INR',
        averageDailyVolume10Day: 11000000,
        averageDailyVolume3Month: 9800000,
      },
      financialData: {},
      defaultKeyStatistics: {},
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('HDFCBANK.NS');
    expect(profile).toMatchObject({
      dayOpen: 2590.1,
      dayHigh: 2612.4,
      dayLow: 2581.0,
      prevClose: 2580.0,
      bid: 2600.2,
      ask: 2600.9,
      averageVolume: 12345678,
      averageVolume10Day: 11000000,
      averageVolume3Month: 9800000,
    });
  });

  it('leaves absent day stats undefined instead of inventing zeros (G7)', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('UNKNOWN.NS');
    expect(profile.dayOpen).toBeUndefined();
    expect(profile.dayHigh).toBeUndefined();
    expect(profile.dayLow).toBeUndefined();
    expect(profile.prevClose).toBeUndefined();
    expect(profile.bid).toBeUndefined();
    expect(profile.ask).toBeUndefined();
    expect(profile.averageVolume).toBeUndefined();
    expect(profile.averageVolume10Day).toBeUndefined();
    expect(profile.averageVolume3Month).toBeUndefined();
  });

  it('picks the CEO from company officers and maps headcount (G26)', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {
        fullTimeEmployees: 213527,
        companyOfficers: [
          { name: 'Srinivasan Vaidyanathan', title: 'Chief Financial Officer' },
          { name: 'Kaizad Bharucha', title: 'Deputy Managing Director' },
          { name: 'Sashidhar Jagdishan', title: 'Managing Director & CEO' },
          { name: 'Renu Karnad', title: 'Non-Executive Chairperson' },
        ],
      },
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('HDFCBANK.NS');
    expect(profile.ceoName).toBe('Sashidhar Jagdishan');
    expect(profile.fullTimeEmployees).toBe(213527);
  });

  it('prefers a plain CEO title over a managing-director title', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {
        companyOfficers: [
          { name: 'M. D. Rao', title: 'Managing Director' },
          { name: 'A. B. Shah', title: 'CEO' },
        ],
      },
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('X.NS');
    expect(profile.ceoName).toBe('A. B. Shah');
  });

  it('leaves absent analyst, fundamentals and CEO data undefined instead of inventing zeros', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: { companyOfficers: [] },
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
      recommendationTrend: { trend: [], maxAge: 86400 },
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('UNKNOWN.NS');
    expect(profile.targetMeanPrice).toBeUndefined();
    expect(profile.targetMedianPrice).toBeUndefined();
    expect(profile.targetHighPrice).toBeUndefined();
    expect(profile.targetLowPrice).toBeUndefined();
    expect(profile.recommendationMean).toBeUndefined();
    expect(profile.recommendationKey).toBeUndefined();
    expect(profile.numberOfAnalystOpinions).toBeUndefined();
    expect(profile.recommendationTrend).toBeUndefined();
    expect(profile.trailingEps).toBeUndefined();
    expect(profile.forwardEps).toBeUndefined();
    expect(profile.pegRatio).toBeUndefined();
    expect(profile.fiftyDayAverage).toBeUndefined();
    expect(profile.twoHundredDayAverage).toBeUndefined();
    expect(profile.priceToSalesTrailing12Months).toBeUndefined();
    expect(profile.ceoName).toBeUndefined();
    expect(profile.fullTimeEmployees).toBeUndefined();
  });

  it('leaves ceoName undefined when no officer carries a CEO-like title', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {
        companyOfficers: [
          { name: 'Srinivasan Vaidyanathan', title: 'Chief Financial Officer' },
          { name: 'Renu Karnad', title: 'Non-Executive Chairperson' },
        ],
      },
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('X.NS');
    expect(profile.ceoName).toBeUndefined();
  });

  it('ignores non-finite values from the provider', async () => {
    quoteSummary.mockResolvedValue({
      summaryDetail: { payoutRatio: Number.NaN },
      financialData: { returnOnEquity: Number.POSITIVE_INFINITY },
      defaultKeyStatistics: { beta: 'high' },
      price: {},
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('X.NS');
    expect(profile.payoutRatio).toBeUndefined();
    expect(profile.returnOnEquity).toBeUndefined();
    expect(profile.beta).toBeUndefined();
  });

  it('ignores a malformed recommendation trend instead of fabricating one', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
      recommendationTrend: {
        trend: [{ period: '0m', strongBuy: 'many', buy: 2 }],
        maxAge: 86400,
      },
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('X.NS');
    expect(profile.recommendationTrend).toBeUndefined();
  });
});

describe('YahooFinanceProvider quote currency (B21)', () => {
  const quote = jest.fn();
  const client = { quote } as unknown as InstanceType<typeof YahooFinance>;

  beforeEach(() => {
    quote.mockReset();
  });

  it('defaults a missing currency to INR only for Indian listings', async () => {
    quote.mockResolvedValue({
      symbol: 'RELIANCE.NS',
      regularMarketPrice: 2600,
      currency: undefined,
    });
    const provider = new YahooFinanceProvider(client);
    expect((await provider.quote('RELIANCE.NS')).currency).toBe('INR');
    quote.mockResolvedValue({
      symbol: 'RELIANCE.BO',
      regularMarketPrice: 2600,
    });
    expect((await provider.quote('RELIANCE.BO')).currency).toBe('INR');
  });

  it('treats a foreign quote with no currency as unpriceable', async () => {
    quote.mockResolvedValue({
      symbol: 'AAPL',
      regularMarketPrice: 250,
    });
    const provider = new YahooFinanceProvider(client);
    await expect(provider.quote('AAPL')).rejects.toThrow(/currency/);
  });

  it('passes a timeout signal with every quote call (B20)', async () => {
    quote.mockResolvedValue({
      symbol: 'AAPL',
      regularMarketPrice: 250,
      currency: 'USD',
    });
    const provider = new YahooFinanceProvider(client);
    await provider.quote('AAPL');
    expect(quote).toHaveBeenCalledWith(
      'AAPL',
      undefined,
      expect.objectContaining({
        fetchOptions: expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      }),
    );
  });

  it('maps marketCap from the v7 quote response (G10)', async () => {
    quote.mockResolvedValue({
      symbol: 'AAPL',
      regularMarketPrice: 250,
      regularMarketPreviousClose: 245,
      currency: 'USD',
      marketCap: 3750000000000,
    });
    const provider = new YahooFinanceProvider(client);
    const result = await provider.quote('AAPL');
    expect(result.marketCap).toBe(3750000000000);
  });

  it('leaves marketCap undefined when the quote carries none', async () => {
    quote.mockResolvedValue({
      symbol: 'AAPL',
      regularMarketPrice: 250,
      currency: 'USD',
    });
    const provider = new YahooFinanceProvider(client);
    const result = await provider.quote('AAPL');
    expect(result.marketCap).toBeUndefined();
  });
});

describe('YahooFinanceProvider timeout against a hung upstream (B20)', () => {
  it('fails within the timeout instead of hanging forever', async () => {
    expect(YAHOO_TIMEOUT_MS).toBe(10_000);
    const hungFetch = jest.fn(
      (_input: unknown, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(
              new DOMException('The operation was aborted.', 'AbortError'),
            ),
          );
        }),
    );
    const client = new YahooFinance({
      fetch: hungFetch as unknown as typeof fetch,
      suppressNotices: ['yahooSurvey'],
    });
    const provider = new YahooFinanceProvider(client);
    const started = Date.now();
    // Real timers on purpose: AbortSignal.timeout's timer is a Node
    // internal that jest's fake timers cannot drive, so this test
    // waits out the real 10s timeout and proves a hung upstream
    // surfaces as a rejection instead of hanging the request.
    await expect(provider.quote('AAPL')).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(hungFetch).toHaveBeenCalled();
  }, 20_000);
});

describe('YahooFinanceProvider news by company name', () => {
  const search = jest.fn();
  const client = { search } as unknown as InstanceType<typeof YahooFinance>;

  const relianceNews = [
    {
      title: 'Reliance posts record quarter',
      publisher: 'Reuters',
      link: 'https://example.test/r1',
      providerPublishTime: new Date('2026-12-01T08:00:00Z'),
      relatedTickers: ['RELIANCE.NS'],
    },
    {
      title: 'Reliance Jio adds subscribers',
      publisher: 'Mint',
      link: 'https://example.test/r2',
      providerPublishTime: new Date('2026-12-01T07:00:00Z'),
    },
  ];
  // No link: the parser must skip it instead of trusting it.
  const malformed = {
    title: 'No link here',
    publisher: 'X',
    providerPublishTime: new Date('2026-12-01T08:00:00Z'),
  };

  beforeEach(() => {
    search.mockReset();
    search.mockImplementation(
      async (query: string, opts?: { newsCount?: number }) => {
        if (opts?.newsCount) {
          if (query === 'Reliance Industries') {
            return { news: [...relianceNews, malformed] };
          }
          return { news: [] };
        }
        // Quote search (no news options): resolve the company name.
        return {
          quotes: [
            {
              symbol: 'RELIANCE.NS',
              shortname: 'Reliance Industries',
              exchDisp: 'NSE',
              quoteType: 'EQUITY',
            },
          ],
        };
      },
    );
  });

  it('retries by company name when the ticker news search is empty', async () => {
    const provider = new YahooFinanceProvider(client);
    const items = await provider.news('RELIANCE.NS');
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: 'Reliance posts record quarter',
      publisher: 'Reuters',
    });
    // Ticker news first, then the name resolution, then name news.
    expect(search).toHaveBeenCalledTimes(3);
    expect(search).toHaveBeenNthCalledWith(
      1,
      'RELIANCE.NS',
      { newsCount: 10 },
      expect.objectContaining({
        fetchOptions: expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      }),
    );
    expect(search).toHaveBeenNthCalledWith(
      3,
      'Reliance Industries',
      { newsCount: 10 },
      expect.anything(),
    );
  });

  it('returns ticker news directly without a name search when it is non-empty', async () => {
    search.mockImplementation(async () => ({ news: relianceNews }));
    const provider = new YahooFinanceProvider(client);
    const items = await provider.news('AAPL');
    expect(items).toHaveLength(2);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('returns [] when neither the ticker nor the name finds news', async () => {
    search.mockImplementation(async () => ({ news: [], quotes: [] }));
    const provider = new YahooFinanceProvider(client);
    await expect(provider.news('UNKNOWN.NS')).resolves.toEqual([]);
  });
});

describe('YahooFinanceProvider financials mapping (G2/G14)', () => {
  const quoteSummary = jest.fn();
  const fundamentalsTimeSeries = jest.fn();
  const client = {
    quoteSummary,
    fundamentalsTimeSeries,
  } as unknown as InstanceType<typeof YahooFinance>;

  // Modelled on the live HDFCBANK.NS earnings module (4 Dec 2026):
  // 4 quarters, 4 fiscal years, EPS actual vs estimate + surprise %.
  const earningsModule = {
    financialCurrency: 'INR',
    earningsChart: {
      quarterly: [
        {
          date: '4Q2025',
          actual: 12.08,
          estimate: 10.485,
          fiscalQuarter: '4Q2026',
          calendarQuarter: '4Q2025',
          surprisePct: '15.21',
          periodEndDate: new Date('2025-12-31T00:00:00Z'),
        },
        {
          date: '1Q2026',
          actual: 12.45,
          estimate: 12.35,
          fiscalQuarter: '1Q2027',
          calendarQuarter: '1Q2026',
          surprisePct: '0.81',
          periodEndDate: new Date('2026-03-31T00:00:00Z'),
        },
        {
          date: '2Q2026',
          actual: 12.35,
          estimate: 12.515,
          fiscalQuarter: '1Q2027',
          calendarQuarter: '2Q2026',
          surprisePct: '-1.32',
          periodEndDate: new Date('2026-06-30T00:00:00Z'),
        },
        {
          date: '3Q2026',
          actual: 12.63,
          estimate: 12.494,
          fiscalQuarter: '2Q2027',
          calendarQuarter: '3Q2026',
          surprisePct: '1.09',
          periodEndDate: new Date('2026-09-30T00:00:00Z'),
        },
      ],
    },
    financialsChart: {
      quarterly: [
        {
          date: '4Q2025',
          fiscalQuarter: '4Q2026',
          revenue: 458688400000,
          earnings: 186537500000,
          profitMargin: 0.4067,
        },
        {
          date: '1Q2026',
          fiscalQuarter: '1Q2027',
          revenue: 462804500000,
          earnings: 192210500000,
          profitMargin: 0.4153,
        },
        {
          date: '2Q2026',
          fiscalQuarter: '1Q2027',
          revenue: 463555500000,
          earnings: 190597200000,
          profitMargin: 0.4112,
        },
        {
          date: '3Q2026',
          fiscalQuarter: '2Q2027',
          revenue: 484502000000,
          earnings: 195099600000,
          profitMargin: 0.4027,
        },
      ],
      yearly: [
        {
          date: 2023,
          revenue: 1180570700000,
          earnings: 441087100000,
          profitMargin: 0.3736,
        },
        {
          date: 2024,
          revenue: 1577734500000,
          earnings: 640620400000,
          profitMargin: 0.4061,
        },
        {
          date: 2025,
          revenue: 2870217300000,
          earnings: 707922500000,
          profitMargin: 0.2466,
        },
        {
          date: 2026,
          revenue: 1912186100000,
          earnings: 760259700000,
          profitMargin: 0.3976,
        },
      ],
    },
  };

  /** FTS rows use numeric strings, as Yahoo returns them live. */
  const ftsRows = (kind: 'financials' | 'balance-sheet' | 'cash-flow') => {
    if (kind === 'financials') {
      return [
        {
          date: new Date('2026-06-30T00:00:00Z'),
          totalRevenue: '463555500000',
          operatingIncome: '208498300000',
          dilutedEPS: '12.35',
        },
        {
          date: new Date('2026-09-30T00:00:00Z'),
          totalRevenue: '484502000000',
          operatingIncome: '220000000000',
          dilutedEPS: '12.63',
        },
      ];
    }
    if (kind === 'balance-sheet') {
      return [2025, 2026].flatMap((year) => [
        {
          date: new Date(`${year}-06-30T00:00:00Z`),
          totalAssets: '50000000000000',
          totalLiabilitiesNetMinorityInterest: '43000000000000',
          totalDebt: '6600000000000',
          cashAndCashEquivalents: '3600000000000',
          stockholdersEquity: '8100000000000',
        },
        {
          date: new Date(`${year}-09-30T00:00:00Z`),
          totalAssets: '52000000000000',
          totalLiabilitiesNetMinorityInterest: '44000000000000',
          totalDebt: '6700000000000',
          cashAndCashEquivalents: '3700000000000',
          stockholdersEquity: '8200000000000',
        },
      ]);
    }
    return [];
  };

  const mockFts = (cashFlow: 'empty' | 'filled') => {
    fundamentalsTimeSeries.mockImplementation(
      async (_symbol: string, options: { type: string; module: string }) => {
        if (options.module === 'cash-flow' && cashFlow === 'empty') return [];
        if (options.module === 'cash-flow') {
          return [2025, 2026].flatMap((year) => [
            {
              date: new Date(`${year}-06-30T00:00:00Z`),
              operatingCashFlow: '24000000000',
              freeCashFlow: '21000000000',
              capitalExpenditure: '-2600000000',
            },
            {
              date: new Date(`${year}-09-30T00:00:00Z`),
              operatingCashFlow: '25000000000',
              freeCashFlow: '22000000000',
              capitalExpenditure: '-2700000000',
            },
          ]);
        }
        if (options.module === 'financials' && options.type === 'annual') {
          return [
            {
              date: new Date('2025-03-31T00:00:00Z'),
              totalRevenue: '2870217300000',
              operatingIncome: '939027900000',
              dilutedEPS: '48.5',
            },
            {
              date: new Date('2026-03-31T00:00:00Z'),
              totalRevenue: '2495617500000',
              operatingIncome: '939027900000',
              dilutedEPS: '52.1',
            },
          ];
        }
        if (options.module === 'balance-sheet' && options.type === 'annual') {
          return [2025, 2026].map((year) => ({
            date: new Date(`${year}-03-31T00:00:00Z`),
            totalAssets: '50000000000000',
            totalLiabilitiesNetMinorityInterest: '43000000000000',
            totalDebt: '6600000000000',
            cashAndCashEquivalents: '3600000000000',
            stockholdersEquity: '8100000000000',
          }));
        }
        return ftsRows(options.module as 'financials' | 'balance-sheet');
      },
    );
  };

  beforeEach(() => {
    quoteSummary.mockReset();
    fundamentalsTimeSeries.mockReset();
    quoteSummary.mockResolvedValue({
      price: { currency: 'INR' },
      earnings: earningsModule,
    });
    mockFts('empty');
  });

  it('maps quarterly results from the earnings module, ascending, with EPS surprise', async () => {
    const provider = new YahooFinanceProvider(client);
    const data = await provider.financials('HDFCBANK.NS');
    expect(quoteSummary).toHaveBeenCalledWith(
      'HDFCBANK.NS',
      { modules: ['earnings', 'price'] },
      expect.objectContaining({
        fetchOptions: expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      }),
    );
    expect(data.symbol).toBe('HDFCBANK.NS');
    expect(data.currency).toBe('INR');
    // Yahoo returns 4 quarters, not 8 — the provider passes through
    // what Yahoo gives instead of synthesising the missing four.
    expect(data.quarterly).toHaveLength(4);
    expect(data.quarterly.map((q) => q.period)).toEqual([
      '2025-Q4',
      '2026-Q1',
      '2026-Q2',
      '2026-Q3',
    ]);
    expect(data.quarterly[3]).toMatchObject({
      period: '2026-Q3',
      label: 'Q2 FY27',
      revenue: 484502000000,
      netProfit: 195099600000,
      netMargin: 0.4027,
      eps: 12.63,
      epsActual: 12.63,
      epsEstimate: 12.494,
      surprisePct: 1.09,
    });
    // No year-ago quarter in a 4-quarter series, so no YoY is invented.
    for (const q of data.quarterly) {
      expect(q.yoyRevenuePct).toBeUndefined();
      expect(q.yoyProfitPct).toBeUndefined();
    }
    expect(data.annual.map((a) => a.period)).toEqual([
      'FY23',
      'FY24',
      'FY25',
      'FY26',
    ]);
    expect(data.annual[3]).toMatchObject({
      period: 'FY26',
      revenue: 1912186100000,
      netProfit: 760259700000,
      netMargin: 0.3976,
    });
  });

  it('computes operating margin and annual EPS from fundamentalsTimeSeries numeric strings', async () => {
    const provider = new YahooFinanceProvider(client);
    const data = await provider.financials('HDFCBANK.NS');
    const q3 = data.quarterly[3]!;
    expect(q3.operatingMargin).toBeCloseTo(220000000000 / 484502000000, 6);
    expect(data.annual[3]!.eps).toBe(52.1);
    expect(data.annual[3]!.operatingMargin).toBeCloseTo(
      939027900000 / 2495617500000,
      6,
    );
  });

  it('includes the balance-sheet series when adequate and omits cash flow when empty (HDFC-like)', async () => {
    const provider = new YahooFinanceProvider(client);
    const data = await provider.financials('HDFCBANK.NS');
    expect(data.balanceSheet).toBeDefined();
    expect(data.balanceSheet!.quarterly).toHaveLength(4);
    expect(data.balanceSheet!.quarterly[3]).toMatchObject({
      period: '2026-Q3',
      totalAssets: 52000000000000,
      totalDebt: 6700000000000,
      stockholdersEquity: 8200000000000,
    });
    expect(data.balanceSheet!.annual).toHaveLength(2);
    // HDFC quarterly cash flow is empty on Yahoo — omitted, not faked.
    expect(data.cashFlow).toBeUndefined();
  });

  it('includes the cash-flow series when adequate (NVDA-like)', async () => {
    mockFts('filled');
    const provider = new YahooFinanceProvider(client);
    const data = await provider.financials('NVDA');
    expect(data.cashFlow).toBeDefined();
    expect(data.cashFlow!.quarterly).toHaveLength(4);
    expect(data.cashFlow!.quarterly[3]).toMatchObject({
      period: '2026-Q3',
      operatingCashFlow: 25000000000,
      freeCashFlow: 22000000000,
      capitalExpenditure: -2700000000,
    });
  });

  it('returns empty quarterly/annual arrays when Yahoo returns no financials at all', async () => {
    quoteSummary.mockResolvedValue({
      price: { currency: 'INR' },
      earnings: {},
    });
    fundamentalsTimeSeries.mockResolvedValue([]);
    const provider = new YahooFinanceProvider(client);
    const data = await provider.financials('UNKNOWN.NS');
    expect(data.quarterly).toEqual([]);
    expect(data.annual).toEqual([]);
    expect(data.balanceSheet).toBeUndefined();
    expect(data.cashFlow).toBeUndefined();
  });

  it("joins EPS to revenue on Yahoo's date string when the fiscal quarter ends in the next calendar quarter (NVDA-like)", async () => {
    // NVDA's "3Q2026" ends 2026-10-31 (calendar Q4). Joining on
    // periodEndDate split it into two entries and misaligned EPS
    // with revenue (live bug found 4 Dec 2026).
    quoteSummary.mockResolvedValue({
      price: { currency: 'USD' },
      earnings: {
        ...earningsModule,
        earningsChart: {
          quarterly: earningsModule.earningsChart.quarterly.map((row) =>
            row.date === '3Q2026'
              ? {
                  ...row,
                  actual: 2.68,
                  estimate: 2.4752,
                  fiscalQuarter: '3Q2027',
                  surprisePct: '8.27',
                  periodEndDate: new Date('2026-10-31T00:00:00Z'),
                }
              : row,
          ),
        },
        financialsChart: {
          ...earningsModule.financialsChart,
          quarterly: earningsModule.financialsChart.quarterly.map((row) =>
            row.date === '3Q2026'
              ? { ...row, revenue: 115844000000, earnings: 65287000000 }
              : row,
          ),
        },
      },
    });
    fundamentalsTimeSeries.mockImplementation(
      async (_symbol: string, options: { type: string; module: string }) => {
        if (options.module === 'financials' && options.type === 'quarterly') {
          return [
            {
              date: new Date('2026-07-31T00:00:00Z'),
              totalRevenue: '96221000000',
              operatingIncome: '63000000000',
              dilutedEPS: '1.87',
            },
            {
              date: new Date('2026-10-31T00:00:00Z'),
              totalRevenue: '115844000000',
              operatingIncome: '73000000000',
              dilutedEPS: '2.68',
            },
          ];
        }
        return ftsRows(options.module as 'financials' | 'balance-sheet');
      },
    );
    const provider = new YahooFinanceProvider(client);
    const data = await provider.financials('NVDA');
    // One entry per Yahoo quarter — no phantom 5th entry.
    expect(data.quarterly).toHaveLength(4);
    const q3 = data.quarterly.find((q) => q.period === '2026-Q3')!;
    expect(q3).toMatchObject({
      revenue: 115844000000,
      eps: 2.68,
      epsActual: 2.68,
      epsEstimate: 2.4752,
      surprisePct: 8.27,
      periodEnd: '2026-10-31',
    });
    // FTS joins on the real period end too.
    expect(q3.operatingMargin).toBeCloseTo(73000000000 / 115844000000, 6);
  });

  it('computes YoY when a year-ago quarter is present', async () => {
    quoteSummary.mockResolvedValue({
      price: { currency: 'INR' },
      earnings: {
        ...earningsModule,
        earningsChart: {
          quarterly: [
            ...earningsModule.earningsChart.quarterly,
            {
              date: '3Q2025',
              actual: 11.9,
              estimate: 11.5,
              fiscalQuarter: '2Q2026',
              calendarQuarter: '3Q2025',
              surprisePct: '3.48',
              periodEndDate: new Date('2025-09-30T00:00:00Z'),
            },
          ],
        },
        financialsChart: {
          quarterly: [
            {
              date: '3Q2025',
              fiscalQuarter: '2Q2026',
              revenue: 440000000000,
              earnings: 180000000000,
              profitMargin: 0.4091,
            },
            ...earningsModule.financialsChart.quarterly,
          ],
          yearly: earningsModule.financialsChart.yearly,
        },
      },
    });
    const provider = new YahooFinanceProvider(client);
    const data = await provider.financials('HDFCBANK.NS');
    const q3 = data.quarterly.find((q) => q.period === '2026-Q3')!;
    expect(q3.yoyRevenuePct).toBeCloseTo(
      ((484502000000 - 440000000000) / 440000000000) * 100,
      2,
    );
    expect(q3.yoyProfitPct).toBeCloseTo(
      ((195099600000 - 180000000000) / 180000000000) * 100,
      2,
    );
  });
});

describe('hasAdequateSeries (G2 statement coverage gate)', () => {
  it('requires at least two rows with the key fields present', () => {
    expect(
      hasAdequateSeries(
        [
          {
            date: new Date('2026-03-31'),
            totalAssets: 1,
            stockholdersEquity: 2,
          },
          {
            date: new Date('2026-06-30'),
            totalAssets: 1,
            stockholdersEquity: 2,
          },
        ],
        ['totalAssets', 'stockholdersEquity'],
      ),
    ).toBe(true);
    expect(
      hasAdequateSeries(
        [
          {
            date: new Date('2026-03-31'),
            totalAssets: 1,
            stockholdersEquity: 2,
          },
        ],
        ['totalAssets', 'stockholdersEquity'],
      ),
    ).toBe(false);
    expect(
      hasAdequateSeries(
        [
          { date: new Date('2026-03-31'), totalAssets: 1 },
          { date: new Date('2026-06-30'), totalAssets: 1 },
        ],
        ['totalAssets', 'stockholdersEquity'],
      ),
    ).toBe(false);
    expect(hasAdequateSeries([], ['totalAssets'])).toBe(false);
  });
});

describe('YahooFinanceProvider topIndianByMarketCap (G3)', () => {
  const originalFetch = global.fetch;
  const client = {} as unknown as InstanceType<typeof YahooFinance>;

  const screenerPage = (quotes: Record<string, unknown>[]) => ({
    finance: { result: [{ quotes, total: quotes.length }] },
  });
  const quote = (symbol: string, marketCap: number) => ({
    symbol,
    regularMarketPrice: 1000,
    regularMarketPreviousClose: 990,
    regularMarketChangePercent: 1.01,
    currency: 'INR',
    regularMarketVolume: 500000,
    marketCap,
    trailingPE: 20,
    fiftyTwoWeekHigh: 1200,
    fiftyTwoWeekLow: 800,
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  it('returns NSE equities sorted by market cap, hard-capped at count', async () => {
    const fetchMock = jest.fn(async (url: string, _init?: unknown) => {
      if (String(url).startsWith('https://fc.yahoo.com')) {
        return new Response(null, {
          headers: { 'set-cookie': 'A3=test-crumb-cookie; Path=/' },
        });
      }
      if (String(url).includes('/v1/test/getcrumb')) {
        return new Response('crumb-123');
      }
      return Response.json(
        screenerPage([
          quote('RELIANCE.NS', 18000000000000),
          quote('HDFCBANK.NS', 13000000000000),
          // A US symbol and a priceless row are dropped, not returned.
          quote('NVDA', 400000000000000),
          { symbol: 'BAD.NS' },
        ]),
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const provider = new YahooFinanceProvider(client);
    const result = await provider.topIndianByMarketCap(2);
    expect(result.map((q) => q.symbol)).toEqual(['RELIANCE.NS', 'HDFCBANK.NS']);
    expect(result[0]).toMatchObject({
      price: 1000,
      previousClose: 990,
      changePercent: 1.01,
      currency: 'INR',
      volume: 500000,
      marketCap: 18000000000000,
      trailingPE: 20,
      fiftyTwoWeekHigh: 1200,
      fiftyTwoWeekLow: 800,
    });
    const postCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).includes('/v1/finance/screener'),
    )!;
    const postInit = postCall[1] as { method: string; body: string };
    expect(postInit.method).toBe('POST');
    const body = JSON.parse(postInit.body);
    expect(body).toMatchObject({
      size: 2,
      sortField: 'intradaymarketcap',
      sortType: 'DESC',
      quoteType: 'EQUITY',
    });
    expect(String(postCall[0])).toContain('crumb=crumb-123');
  });

  it('refreshes the crumb once after a 401 and retries', async () => {
    let screenerCalls = 0;
    global.fetch = jest.fn(async (url: string) => {
      if (String(url).startsWith('https://fc.yahoo.com')) {
        return new Response(null, {
          headers: { 'set-cookie': 'A3=cookie; Path=/' },
        });
      }
      if (String(url).includes('/v1/test/getcrumb')) {
        return new Response('crumb-xyz');
      }
      screenerCalls += 1;
      if (screenerCalls === 1)
        return new Response('unauthorized', { status: 401 });
      return Response.json(screenerPage([quote('RELIANCE.NS', 1)]));
    }) as unknown as typeof fetch;
    const provider = new YahooFinanceProvider(client);
    const result = await provider.topIndianByMarketCap(500);
    expect(result).toHaveLength(1);
    expect(screenerCalls).toBe(2);
  });

  it('keeps Yahoo order for rows whose marketCap is missing instead of sinking them', async () => {
    // Live 4 Dec 2026: RELIANCE.NS came back without marketCap in one
    // call (and missing from the top 5 in the next). A missing cap
    // must not drop the symbol to the bottom of the universe.
    global.fetch = jest.fn(async (url: string) => {
      if (String(url).startsWith('https://fc.yahoo.com')) {
        return new Response(null, {
          headers: { 'set-cookie': 'A3=cookie; Path=/' },
        });
      }
      if (String(url).includes('/v1/test/getcrumb')) {
        return new Response('crumb-xyz');
      }
      return Response.json(
        screenerPage([
          { ...quote('RELIANCE.NS', 0), marketCap: undefined },
          quote('HDFCBANK.NS', 13000000000000),
          quote('JPL.NS', 12900000000000),
        ]),
      );
    }) as unknown as typeof fetch;
    const provider = new YahooFinanceProvider(client);
    const result = await provider.topIndianByMarketCap(3);
    expect(result.map((q) => q.symbol)).toEqual([
      'RELIANCE.NS',
      'HDFCBANK.NS',
      'JPL.NS',
    ]);
  });

  it('throws when the screener stays down so the service can fail open', async () => {
    global.fetch = jest.fn(async (url: string) => {
      if (String(url).startsWith('https://fc.yahoo.com')) {
        return new Response(null, {
          headers: { 'set-cookie': 'A3=cookie; Path=/' },
        });
      }
      if (String(url).includes('/v1/test/getcrumb')) {
        return new Response('crumb-xyz');
      }
      return new Response('boom', { status: 500 });
    }) as unknown as typeof fetch;
    const provider = new YahooFinanceProvider(client);
    await expect(provider.topIndianByMarketCap(500)).rejects.toThrow(
      /HTTP 500/,
    );
  });
});

describe('YahooFinanceProvider insider feed + shareholding (G23/G16)', () => {
  const quoteSummary = jest.fn();
  const client = { quoteSummary } as unknown as InstanceType<
    typeof YahooFinance
  >;

  beforeEach(() => {
    quoteSummary.mockReset();
  });

  it('maps the trade feed, net sentiment and aggregate holders', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {},
      price: { currency: 'USD', longName: 'NVIDIA Corporation' },
      financialData: {},
      defaultKeyStatistics: {
        heldPercentInsiders: 0.02,
        heldPercentInstitutions: 0.35,
      },
      insiderTransactions: {
        transactions: [
          {
            startDate: new Date('2026-05-01T00:00:00Z'),
            filerName: 'Jen-Hsun Huang',
            filerRelation: 'Chief Executive Officer',
            transactionText: 'Sale',
            shares: 100000,
            value: 12000000,
          },
          {
            startDate: new Date('2026-06-15T00:00:00Z'),
            filerName: 'Colette Kress',
            filerRelation: 'Chief Financial Officer',
            transactionText: 'Purchase',
            shares: 5000,
            value: 600000,
          },
          // Unparseable direction is skipped, never guessed.
          {
            startDate: new Date('2026-06-20T00:00:00Z'),
            filerName: 'Someone Else',
            filerRelation: 'Director',
            transactionText: 'Grant',
            shares: 100,
            value: 1000,
          },
        ],
      },
      netSharePurchaseActivity: {
        buyInfoCount: 3,
        sellInfoCount: 12,
        netInfoCount: -9,
      },
      majorHoldersBreakdown: {
        insidersPercentHeld: 0.05,
        institutionsPercentHeld: 0.4,
      },
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('NVDA');
    expect(profile.insiderFeed).toEqual([
      {
        date: '2026-06-15',
        insider: 'Colette Kress',
        relation: 'Chief Financial Officer',
        transactionType: 'buy',
        shares: 5000,
        value: 600000,
      },
      {
        date: '2026-05-01',
        insider: 'Jen-Hsun Huang',
        relation: 'Chief Executive Officer',
        transactionType: 'sell',
        shares: 100000,
        value: 12000000,
      },
    ]);
    expect(profile.insiderSentiment).toEqual({ buys: 3, sells: 12, net: -9 });
    // defaultKeyStatistics wins over majorHoldersBreakdown; public is
    // the residual 1 − 0.02 − 0.35.
    expect(profile.shareholding).toEqual({
      insidersPct: 0.02,
      institutionsPct: 0.35,
      publicPct: 0.63,
      source: 'yahoo-aggregates',
    });
  });

  it('reads an empty feed and null aggregates when the modules are absent', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {},
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('RELIANCE.NS');
    expect(profile.insiderFeed).toEqual([]);
    expect(profile.insiderSentiment).toBeNull();
    expect(profile.shareholding).toBeNull();
  });

  it('reads publicPct as null when the holder percentages sum past 1', async () => {
    quoteSummary.mockResolvedValue({
      assetProfile: {},
      summaryDetail: {},
      price: { currency: 'INR' },
      financialData: {},
      defaultKeyStatistics: {
        heldPercentInsiders: 0.7,
        heldPercentInstitutions: 0.6,
      },
    });
    const provider = new YahooFinanceProvider(client);
    const profile = await provider.profile('RELIANCE.NS');
    expect(profile.shareholding).toEqual({
      insidersPct: 0.7,
      institutionsPct: 0.6,
      publicPct: null,
      source: 'yahoo-aggregates',
    });
  });
});

describe('YahooFinanceProvider valuation (G22)', () => {
  const fundamentalsTimeSeries = jest.fn();
  const chart = jest.fn();
  const client = {
    fundamentalsTimeSeries,
    chart,
  } as unknown as InstanceType<typeof YahooFinance>;

  beforeEach(() => {
    fundamentalsTimeSeries.mockReset();
    chart.mockReset();
  });

  const ftsRows = [
    { date: new Date('2025-06-30T00:00:00Z'), dilutedEPS: 10 },
    { date: new Date('2025-09-30T00:00:00Z'), dilutedEPS: 11 },
    { date: new Date('2025-12-31T00:00:00Z'), dilutedEPS: 12 },
    { date: new Date('2026-03-31T00:00:00Z'), dilutedEPS: 13 },
    { date: new Date('2026-06-30T00:00:00Z'), dilutedEPS: 14 },
  ];
  const chartBars = [
    {
      date: new Date('2026-03-30T00:00:00Z'),
      open: 910,
      high: 918,
      low: 908,
      close: 915,
      volume: 1000,
    },
    {
      date: new Date('2026-03-31T00:00:00Z'),
      open: 915,
      high: 922,
      low: 914,
      close: 920,
      volume: 1100,
    },
    {
      date: new Date('2026-06-29T00:00:00Z'),
      open: 985,
      high: 992,
      low: 984,
      close: 990,
      volume: 1200,
    },
    {
      date: new Date('2026-06-30T00:00:00Z'),
      open: 990,
      high: 1002,
      low: 989,
      close: 1000,
      volume: 1300,
    },
    {
      date: new Date('2026-07-01T00:00:00Z'),
      open: 1000,
      high: 1012,
      low: 999,
      close: 1010,
      volume: 1400,
    },
  ];

  it('derives P/E points from quarter-end closes over TTM diluted EPS', async () => {
    fundamentalsTimeSeries.mockResolvedValue(ftsRows);
    chart.mockResolvedValue({ quotes: chartBars });
    const provider = new YahooFinanceProvider(client);
    const valuation = await provider.valuation('RELIANCE.NS');
    // TTM EPS: 46 at 2026-03-31 (920/46 = 20), 50 at 2026-06-30
    // (1000/50 = 20); current P/E is the latest close 1010 / 50.
    expect(valuation.points).toEqual([
      { date: '2026-03-31', pe: 20 },
      { date: '2026-06-30', pe: 20 },
    ]);
    expect(valuation.medianPe).toBe(20);
    expect(valuation.currentPe).toBeCloseTo(20.2, 9);
    expect(valuation.currentPeAsOf).toBe('2026-07-01');
  });

  it('returns empty points when the EPS series is unusable', async () => {
    fundamentalsTimeSeries.mockResolvedValue([
      { date: new Date('2025-06-30T00:00:00Z') },
      { date: new Date('2025-09-30T00:00:00Z'), dilutedEPS: 11 },
    ]);
    chart.mockResolvedValue({ quotes: chartBars });
    const provider = new YahooFinanceProvider(client);
    const valuation = await provider.valuation('UNKNOWN.NS');
    expect(valuation.points).toEqual([]);
    expect(valuation.medianPe).toBeNull();
    expect(valuation.currentPe).toBeNull();
    expect(valuation.currentPeAsOf).toBe('2026-07-01');
  });

  it('skips quarters with non-positive TTM EPS', async () => {
    fundamentalsTimeSeries.mockResolvedValue([
      { date: new Date('2025-06-30T00:00:00Z'), dilutedEPS: -5 },
      { date: new Date('2025-09-30T00:00:00Z'), dilutedEPS: -5 },
      { date: new Date('2025-12-31T00:00:00Z'), dilutedEPS: -5 },
      { date: new Date('2026-03-31T00:00:00Z'), dilutedEPS: -5 },
      { date: new Date('2026-06-30T00:00:00Z'), dilutedEPS: 14 },
    ]);
    chart.mockResolvedValue({ quotes: chartBars });
    const provider = new YahooFinanceProvider(client);
    const valuation = await provider.valuation('LOSSMAKER.NS');
    expect(valuation.points).toEqual([]);
  });
});

describe('YahooFinanceProvider movers (G25)', () => {
  const screener = jest.fn();
  const trendingSymbols = jest.fn();
  const client = {
    screener,
    trendingSymbols,
  } as unknown as InstanceType<typeof YahooFinance>;

  beforeEach(() => {
    screener.mockReset();
    trendingSymbols.mockReset();
  });

  const screenerQuote = (symbol: string, changePercent: number) => ({
    symbol,
    regularMarketPrice: 100,
    regularMarketPreviousClose: 95,
    regularMarketChangePercent: changePercent,
    regularMarketVolume: 1000000,
    marketCap: 1000000000,
    currency: 'INR',
    fiftyTwoWeekHigh: 120,
    fiftyTwoWeekLow: 80,
    shortName: `${symbol} Ltd`,
  });

  it('maps the predefined screener lists, Indian symbols only', async () => {
    screener.mockImplementation(async (options: { scrIds: string }) => ({
      quotes:
        options.scrIds === 'day_gainers'
          ? [screenerQuote('RELIANCE.NS', 5.2), screenerQuote('AAPL', 9.9)]
          : options.scrIds === 'day_losers'
            ? [screenerQuote('ITC.NS', -3.1)]
            : [screenerQuote('HDFCBANK.NS', 0.5)],
    }));
    trendingSymbols.mockResolvedValue({
      quotes: [{ symbol: 'RELIANCE.NS' }, { symbol: 'AAPL' }],
    });
    const provider = new YahooFinanceProvider(client);
    const movers = await provider.movers();
    expect(movers.gainers.map((q) => q.symbol)).toEqual(['RELIANCE.NS']);
    expect(movers.gainers[0]?.name).toBe('RELIANCE.NS Ltd');
    expect(movers.losers.map((q) => q.symbol)).toEqual(['ITC.NS']);
    expect(movers.mostActive.map((q) => q.symbol)).toEqual(['HDFCBANK.NS']);
    // Trending is symbols only, Indian only.
    expect(movers.trending).toEqual(['RELIANCE.NS']);
    expect(screener).toHaveBeenCalledWith(
      { scrIds: 'day_gainers', region: 'IN', count: 25 },
      undefined,
      expect.objectContaining({
        fetchOptions: expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      }),
    );
  });

  it('fails each list open to [] instead of throwing', async () => {
    screener.mockRejectedValue(new Error('Yahoo is down'));
    trendingSymbols.mockRejectedValue(new Error('Yahoo is down'));
    const provider = new YahooFinanceProvider(client);
    const movers = await provider.movers();
    expect(movers).toEqual({
      gainers: [],
      losers: [],
      mostActive: [],
      trending: [],
    });
  });
});

describe('YahooFinanceProvider 429 handling (item 10)', () => {
  const quote = jest.fn();
  const client = { quote } as unknown as InstanceType<typeof YahooFinance>;
  const liveQuote = {
    symbol: 'RELIANCE.NS',
    regularMarketPrice: 2610.5,
    regularMarketPreviousClose: 2580,
    currency: 'INR',
  };
  // The shape yahoo-finance2 throws for a 429: an HTTPError whose
  // `code` is the response status (see yahooFinanceFetch).
  const rateLimitError = () => {
    const error = new Error('Too Many Requests') as Error & { code: number };
    error.code = 429;
    return error;
  };

  beforeEach(() => {
    quote.mockReset();
  });

  it('retries a 429 and returns the data once Yahoo recovers', async () => {
    quote
      .mockRejectedValueOnce(rateLimitError())
      .mockRejectedValueOnce(rateLimitError())
      .mockResolvedValue(liveQuote);
    const provider = new YahooFinanceProvider(client);
    const result = await provider.quote('RELIANCE.NS');
    expect(result).toMatchObject({
      symbol: 'RELIANCE.NS',
      price: 2610.5,
      currency: 'INR',
    });
    expect(quote).toHaveBeenCalledTimes(3);
  });

  it('still throws after the retries are exhausted, never faking a price', async () => {
    quote.mockRejectedValue(rateLimitError());
    const provider = new YahooFinanceProvider(client);
    await expect(provider.quote('RELIANCE.NS')).rejects.toThrow(
      'Too Many Requests',
    );
    // One attempt + YAHOO_MAX_RETRIES retries.
    expect(quote).toHaveBeenCalledTimes(1 + YAHOO_MAX_RETRIES);
  });

  it('does not retry a non-429 error', async () => {
    quote.mockRejectedValue(new Error('Yahoo is down'));
    const provider = new YahooFinanceProvider(client);
    await expect(provider.quote('RELIANCE.NS')).rejects.toThrow(
      'Yahoo is down',
    );
    expect(quote).toHaveBeenCalledTimes(1);
  });

  it('retries a 429 carried only in the error message', async () => {
    quote
      .mockRejectedValueOnce(new Error('Request failed with status code 429'))
      .mockResolvedValue(liveQuote);
    const provider = new YahooFinanceProvider(client);
    const result = await provider.quote('RELIANCE.NS');
    expect(result.price).toBe(2610.5);
    expect(quote).toHaveBeenCalledTimes(2);
  });

  it('detects the real 429 shapes and nothing else', () => {
    expect(isYahooRateLimitError(rateLimitError())).toBe(true);
    expect(
      isYahooRateLimitError(Object.assign(new Error('x'), { status: '429' })),
    ).toBe(true);
    expect(
      isYahooRateLimitError(
        Object.assign(new Error('x'), { response: { status: 429 } }),
      ),
    ).toBe(true);
    expect(isYahooRateLimitError(new Error('Too Many Requests'))).toBe(true);
    expect(isYahooRateLimitError(new Error('Yahoo is down'))).toBe(false);
    expect(
      isYahooRateLimitError(Object.assign(new Error('x'), { code: 404 })),
    ).toBe(false);
    expect(isYahooRateLimitError(null)).toBe(false);
    expect(isYahooRateLimitError('429')).toBe(false);
  });
});
