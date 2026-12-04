import YahooFinance from 'yahoo-finance2';
import { YahooFinanceProvider, YAHOO_TIMEOUT_MS } from './market.provider';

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
