import { Injectable, Optional } from '@nestjs/common';
import YahooFinance from 'yahoo-finance2';

/**
 * Market data behind a narrow interface so the services (and their tests)
 * never touch the Yahoo client directly. Every price the provider returns is
 * a plain number; the services decide how it is cached and presented.
 */
export interface MarketQuoteData {
  symbol: string;
  name?: string;
  price: number;
  previousClose?: number;
  currency: string;
  sector?: string;
  volume?: number;
  // Market capitalisation from the v7 quote response (Groww gap audit
  // G10, Global Top 10). Absent stays undefined, never zero.
  marketCap?: number;
}

export interface MarketHistoryBar {
  date: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface MarketSearchResult {
  symbol: string;
  name?: string;
  exchange?: string;
  type?: string;
}

export interface MarketProfileData {
  symbol: string;
  name?: string;
  sector?: string;
  industry?: string;
  marketCap?: number;
  trailingPE?: number;
  forwardPE?: number;
  dividendYield?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  description?: string;
  /**
   * Absent when Yahoo omits it for a non-Indian listing: a missing
   * currency is never defaulted to INR outside India (B21) — callers
   * must treat such a profile as unpriceable in that currency.
   */
  currency?: string;
  // Deeper fundamentals (Filings & Reports, Nov 2026): every field is
  // verified to exist in yahoo-finance2's quoteSummary types — book
  // value, price-to-book, beta and shares outstanding come from
  // defaultKeyStatistics; ROE, debt-to-equity and growth from
  // financialData; payout ratio from summaryDetail. Absent values stay
  // undefined and surface as null, never as zero.
  bookValue?: number;
  priceToBook?: number;
  returnOnEquity?: number;
  debtToEquity?: number;
  revenueGrowth?: number;
  earningsGrowth?: number;
  payoutRatio?: number;
  beta?: number;
  sharesOutstanding?: number;
  // G1 analyst view (Groww gap audit, Phase 1): price targets and
  // consensus from financialData, plus the distribution from the
  // recommendationTrend module. G4 fundamentals completion: real EPS,
  // PEG, 50/200-day averages and P/S. G26 company facts: CEO and
  // employee count from assetProfile. Absent values stay undefined
  // and surface as null, never as zero.
  targetMeanPrice?: number;
  targetMedianPrice?: number;
  targetHighPrice?: number;
  targetLowPrice?: number;
  recommendationMean?: number;
  recommendationKey?: string;
  numberOfAnalystOpinions?: number;
  recommendationTrend?: RecommendationTrendEntry[];
  trailingEps?: number;
  forwardEps?: number;
  pegRatio?: number;
  fiftyDayAverage?: number;
  twoHundredDayAverage?: number;
  priceToSalesTrailing12Months?: number;
  ceoName?: string;
  fullTimeEmployees?: number;
}

/**
 * One period of the analyst-recommendation distribution: how many
 * analysts rate the stock Strong Buy / Buy / Hold / Sell / Strong
 * Sell. The provider returns only the latest period entry (see
 * latestRecommendationTrend); the shape mirrors Yahoo's
 * RecommendationTrendTrend type.
 */
export interface RecommendationTrendEntry {
  period: string;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
}

/**
 * One news item from Yahoo search. Search news carries a title,
 * publisher, publish time and link but no article body — the RAG layer
 * indexes exactly that metadata and never pretends to have read the
 * full text.
 */
export interface MarketNewsItem {
  title: string;
  publisher: string;
  link: string;
  publishedAt: Date;
  relatedTickers?: string[];
}

export interface MarketDataProvider {
  activeIndianSymbols(): Promise<string[]>;
  quote(symbol: string): Promise<MarketQuoteData>;
  history(symbol: string, from: Date, to: Date): Promise<MarketHistoryBar[]>;
  search(query: string): Promise<MarketSearchResult[]>;
  profile(symbol: string): Promise<MarketProfileData>;
  news(symbol: string): Promise<MarketNewsItem[]>;
}

export const MARKET_DATA_PROVIDER = 'MARKET_DATA_PROVIDER';

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/**
 * The latest analyst-recommendation distribution from the
 * recommendationTrend module. Yahoo returns the trend newest-first
 * ("0m", "-1m", "-2m", "-3m"), so the "0m" entry is preferred and the
 * first entry is the fallback. Absent, empty or malformed trend stays
 * undefined — a distribution is never fabricated.
 */
function latestRecommendationTrend(
  module: { trend?: unknown } | undefined,
): RecommendationTrendEntry[] | undefined {
  const trend = module?.trend;
  if (!Array.isArray(trend) || trend.length === 0) return undefined;
  const entries = trend.filter(
    (entry): entry is Record<string, unknown> =>
      !!entry && typeof entry === 'object',
  );
  const latest = entries.find((entry) => entry.period === '0m') ?? entries[0];
  if (!latest) return undefined;
  const period = text(latest.period);
  const strongBuy = finite(latest.strongBuy);
  const buy = finite(latest.buy);
  const hold = finite(latest.hold);
  const sell = finite(latest.sell);
  const strongSell = finite(latest.strongSell);
  if (
    period === undefined ||
    strongBuy === undefined ||
    buy === undefined ||
    hold === undefined ||
    sell === undefined ||
    strongSell === undefined
  ) {
    return undefined;
  }
  return [{ period, strongBuy, buy, hold, sell, strongSell }];
}

const CEO_TITLE = /chief executive|CEO|managing director/i;
// A Deputy / Assistant / Joint MD is not the MD/CEO — a qualified
// title never counts as the CEO (verified against real HDFC data:
// "Deputy Managing Director" precedes "Managing Director & CEO" in
// Yahoo's officer list, and a naive first-match picks the deputy).
const QUALIFIED_TITLE = /deputy|assistant|joint/i;

/**
 * The CEO/MD from assetProfile.companyOfficers: the officer whose
 * title matches chief executive / CEO / managing director, preferring
 * a plain "CEO" title when several officers match. Any other title
 * (CFO, chairman, deputy MD, ...) is never guessed as the CEO —
 * absent stays undefined. Founded year is not in Yahoo and is not
 * mapped (G26).
 */
function ceoName(
  assetProfile: { companyOfficers?: unknown } | undefined,
): string | undefined {
  const officers = assetProfile?.companyOfficers;
  if (!Array.isArray(officers)) return undefined;
  const titled = officers.filter(
    (officer): officer is { name?: unknown; title?: unknown } =>
      !!officer && typeof officer === 'object',
  );
  const candidates = titled.filter((officer) => {
    const title = text(officer.title) ?? '';
    return CEO_TITLE.test(title) && !QUALIFIED_TITLE.test(title);
  });
  const ceo =
    candidates.find((officer) => /^CEO\b/i.test(text(officer.title) ?? '')) ??
    candidates[0];
  return text(ceo?.name);
}

/**
 * Yahoo Finance implementation (yahoo-finance2, free, no API key).
 * Throws on any provider failure; callers decide how to fall back
 * (stale cache, partial results, or a 503) and never invent a price.
 * The client is injectable for tests; in production Nest passes nothing
 * (@Optional) and the default client is built. The library's default
 * export is a const, not a class, so the instance type is spelled out.
 *
 * Timeouts (B20): every Yahoo call carries an AbortSignal that fails
 * the request after YAHOO_TIMEOUT_MS. The installed yahoo-finance2's
 * `queue.timeout` client option is a dead letter — the Queue never
 * reads it — so the timeout is passed per call via
 * `fetchOptions.signal`, which the library forwards to fetch.
 */
export const YAHOO_TIMEOUT_MS = 10_000;

/** Per-call module options carrying the Yahoo timeout signal. */
function timeoutOptions() {
  return { fetchOptions: { signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS) } };
}

/**
 * A known Indian listing: an NSE (`.NS`) or BSE (`.BO`) symbol. Only
 * these default a missing Yahoo currency to INR (B21) — a foreign
 * quote that omits its currency is unpriceable, not ₹.
 */
function isIndianListing(symbol: string): boolean {
  return /\.(NS|BO)$/i.test(symbol);
}

@Injectable()
export class YahooFinanceProvider implements MarketDataProvider {
  private readonly client: InstanceType<typeof YahooFinance>;

  constructor(@Optional() client?: InstanceType<typeof YahooFinance>) {
    this.client = client ?? new YahooFinance();
  }

  async activeIndianSymbols(): Promise<string[]> {
    const response = await fetch(
      'https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=most_actives_in&count=15',
      { signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) return [];
    const data = (await response.json()) as {
      finance?: {
        result?: { quotes?: { symbol?: string; quoteType?: string }[] }[];
      };
    };
    const quotes = data.finance?.result?.[0]?.quotes;
    if (!Array.isArray(quotes)) return [];
    return quotes.flatMap(({ symbol, quoteType }) =>
      quoteType === 'EQUITY' &&
      typeof symbol === 'string' &&
      /^[A-Z0-9&.-]{1,17}\.(NS|BO)$/.test(symbol)
        ? [symbol]
        : [],
    );
  }

  async quote(symbol: string): Promise<MarketQuoteData> {
    const result = await this.client.quote(symbol, undefined, timeoutOptions());
    const price = finite(result.regularMarketPrice);
    if (price === undefined || price <= 0) {
      throw new Error(`No usable price returned for ${symbol}.`);
    }
    const currency = text(result.currency);
    if (currency === undefined && !isIndianListing(symbol)) {
      // A foreign quote with no currency cannot be valued — it must
      // not silently become ₹ (B21). Callers fall back to the stale
      // cache or report the symbol unavailable.
      throw new Error(`No currency returned for ${symbol}.`);
    }
    return {
      symbol: result.symbol ?? symbol,
      name: text(result.longName) ?? text(result.shortName),
      price,
      previousClose: finite(result.regularMarketPreviousClose),
      currency: currency ?? 'INR',
      // Yahoo's quote module sometimes carries the sector; when it
      // does not, the NIFTY 50 sector map (nifty50.ts) covers the
      // universe instead of a guessed sector.
      sector: text((result as { sector?: unknown }).sector),
      volume: finite(result.regularMarketVolume),
      // v7 quote carries marketCap (yahoo-finance2 Quote type); the
      // service caches it on MarketQuote for the Global Top 10 (G10).
      marketCap: finite(result.marketCap),
    };
  }

  async history(
    symbol: string,
    from: Date,
    to: Date,
  ): Promise<MarketHistoryBar[]> {
    const { quotes: rows } = await this.client.chart(
      symbol,
      {
        interval: '1d',
        period1: from,
        period2: to,
      },
      timeoutOptions(),
    );
    const bars: MarketHistoryBar[] = [];
    for (const row of rows) {
      // A suspended or missing session can have null OHLC values.
      const open = finite(row.open);
      const high = finite(row.high);
      const low = finite(row.low);
      const close = finite(row.close);
      if (
        !(row.date instanceof Date) ||
        open === undefined ||
        high === undefined ||
        low === undefined ||
        close === undefined
      ) {
        continue;
      }
      bars.push({
        date: row.date,
        open,
        high,
        low,
        close,
        volume: finite(row.volume),
      });
    }
    bars.sort((a, b) => a.date.getTime() - b.date.getTime());
    return bars;
  }

  async search(query: string): Promise<MarketSearchResult[]> {
    const result = await this.client.search(query, undefined, timeoutOptions());
    // Non-Yahoo results (e.g. web links) carry no symbol; only Yahoo
    // quotes are tradeable instruments, so only those are returned.
    return result.quotes
      .filter(
        (item): item is typeof item & { symbol: string } =>
          typeof (item as { symbol?: unknown }).symbol === 'string',
      )
      .slice(0, 10)
      .map((item) => ({
        symbol: item.symbol,
        name: text(item.shortname) ?? text(item.longname),
        exchange: text(item.exchDisp),
        type: text(item.quoteType),
      }));
  }

  async news(symbol: string): Promise<MarketNewsItem[]> {
    const byTicker = await this.searchNews(symbol);
    if (byTicker.length > 0) return byTicker;
    // Yahoo's news search matches US tickers but returns nothing for
    // Indian (.NS/.BO) tickers — the same query by company name does
    // return headlines (verified live 1 Dec 2026: AAPL works,
    // RELIANCE.NS/INFY.NS empty). Resolve the name from Yahoo search
    // and retry by name; the honest empty state stays when even the
    // name query finds nothing.
    const name = await this.companyName(symbol);
    if (!name || name === symbol) return [];
    return this.searchNews(name);
  }

  /**
   * One Yahoo news search, parsed and validated. The client validates
   * the shape, but news items arrive from an external API — each one
   * is still checked before it is trusted.
   */
  private async searchNews(query: string): Promise<MarketNewsItem[]> {
    const result = await this.client.search(
      query,
      { newsCount: 10 },
      timeoutOptions(),
    );
    const items: MarketNewsItem[] = [];
    for (const raw of result.news as unknown[]) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const title = text(item.title);
      const link = text(item.link);
      const publishedAt = item.providerPublishTime;
      if (!title || !link || !(publishedAt instanceof Date)) continue;
      items.push({
        title,
        publisher: text(item.publisher) ?? 'Unknown',
        link,
        publishedAt,
        relatedTickers: Array.isArray(item.relatedTickers)
          ? item.relatedTickers.filter(
              (ticker): ticker is string => typeof ticker === 'string',
            )
          : undefined,
      });
    }
    return items;
  }

  /**
   * The company name behind a symbol, from Yahoo search — the
   * shortname (falling back to longname) of the exact-symbol match,
   * or of the first quote when no exact match comes back.
   */
  private async companyName(symbol: string): Promise<string | undefined> {
    const results = await this.search(symbol);
    const exact = results.find(
      (result) => result.symbol.toUpperCase() === symbol.toUpperCase(),
    );
    return (exact ?? results[0])?.name;
  }

  async profile(symbol: string): Promise<MarketProfileData> {
    const result = await this.client.quoteSummary(
      symbol,
      {
        modules: [
          'assetProfile',
          'summaryDetail',
          'price',
          'financialData',
          'defaultKeyStatistics',
          // G1: analyst-recommendation distribution (strongBuy … strongSell
          // per period). Same quoteSummary call, one extra module entry.
          'recommendationTrend',
        ],
      },
      timeoutOptions(),
    );
    const assetProfile = result.assetProfile;
    const summaryDetail = result.summaryDetail;
    const price = result.price;
    const financialData = result.financialData;
    const keyStatistics = result.defaultKeyStatistics;
    const recommendationTrend = result.recommendationTrend;
    return {
      symbol,
      name: text(price?.longName) ?? text(price?.shortName),
      sector: text(assetProfile?.sector),
      industry: text(assetProfile?.industry),
      marketCap: finite(summaryDetail?.marketCap),
      trailingPE: finite(summaryDetail?.trailingPE),
      forwardPE: finite(summaryDetail?.forwardPE),
      dividendYield: finite(summaryDetail?.dividendYield),
      fiftyTwoWeekHigh: finite(summaryDetail?.fiftyTwoWeekHigh),
      fiftyTwoWeekLow: finite(summaryDetail?.fiftyTwoWeekLow),
      description: text(assetProfile?.longBusinessSummary),
      // Only an Indian listing defaults a missing currency to INR; a
      // foreign profile without one reports no currency (B21).
      currency:
        text(price?.currency) ?? (isIndianListing(symbol) ? 'INR' : undefined),
      bookValue: finite(keyStatistics?.bookValue),
      priceToBook: finite(keyStatistics?.priceToBook),
      returnOnEquity: finite(financialData?.returnOnEquity),
      debtToEquity: finite(financialData?.debtToEquity),
      revenueGrowth: finite(financialData?.revenueGrowth),
      earningsGrowth: finite(financialData?.earningsGrowth),
      payoutRatio: finite(summaryDetail?.payoutRatio),
      beta: finite(keyStatistics?.beta),
      sharesOutstanding: finite(keyStatistics?.sharesOutstanding),
      // G1 analyst view: targets + consensus from financialData.
      targetMeanPrice: finite(financialData?.targetMeanPrice),
      targetMedianPrice: finite(financialData?.targetMedianPrice),
      targetHighPrice: finite(financialData?.targetHighPrice),
      targetLowPrice: finite(financialData?.targetLowPrice),
      recommendationMean: finite(financialData?.recommendationMean),
      recommendationKey: text(financialData?.recommendationKey),
      numberOfAnalystOpinions: finite(financialData?.numberOfAnalystOpinions),
      recommendationTrend: latestRecommendationTrend(recommendationTrend),
      // G4 fundamentals completion: real EPS, PEG, DMAs, P/S.
      trailingEps: finite(keyStatistics?.trailingEps),
      forwardEps: finite(keyStatistics?.forwardEps),
      pegRatio: finite(keyStatistics?.pegRatio),
      fiftyDayAverage: finite(summaryDetail?.fiftyDayAverage),
      twoHundredDayAverage: finite(summaryDetail?.twoHundredDayAverage),
      priceToSalesTrailing12Months: finite(
        summaryDetail?.priceToSalesTrailing12Months,
      ),
      // G26 company facts: CEO from officers, headcount from assetProfile.
      ceoName: ceoName(assetProfile),
      fullTimeEmployees: finite(assetProfile?.fullTimeEmployees),
    };
  }
}
