import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { MarketHistory, MarketQuote, WatchlistItem } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  bollingerBands,
  ema,
  macd,
  rsi,
  sma,
  stochastic,
} from '../ai/indicators';
import { scoreSentiment, type SentimentResult } from '../rag/rag.sentiment';
import {
  evaluateAlert,
  type AlertDecision,
  type AlertDirection,
} from './market.alerts';
import {
  MARKET_DATA_PROVIDER,
  type MarketDataProvider,
  type MarketFinancialsData,
  type MarketQuoteData,
  type MarketScreenerQuote,
  type MarketValuationData,
} from './market.provider';
import {
  ECONOMIC_CALENDAR,
  marketStatus,
  NIFTY_100_SYMBOLS,
  NIFTY_100_UNIVERSE_LABEL,
  NIFTY_50_SECTORS,
  NIFTY_50_SYMBOLS,
  NIFTY_50_UNIVERSE_LABEL,
  NIFTY_BANK_SYMBOLS,
  NIFTY_BANK_UNIVERSE_LABEL,
  NSE_HOLIDAYS,
  SECTORS_BY_SLUG,
  SENSEX_SYMBOLS,
  SENSEX_UNIVERSE_LABEL,
} from './nifty50';
import { classifyRegime, type RegimeClassification } from './market.regime';
import {
  computeMood,
  MOOD_EXTREMES_WINDOW_PCT,
  MOOD_MIN_BARS_EXTREMES,
  type MarketMoodResponse,
} from './market.mood';
import {
  normalizeSymbol,
  rangeDays,
  validateRange,
  validateScreenFilters,
  validateSearchQuery,
  type HistoryRange,
} from './market.validation';

/** Quotes are refetched when the cached row is older than this. */
export const QUOTE_TTL_MS = 15 * 60 * 1000;
/** History is refetched when the newest cached bar was fetched longer ago. */
export const HISTORY_TTL_MS = 24 * 60 * 60 * 1000;
/** Financials are refetched when the cached document is older than this. */
export const FINANCIALS_TTL_MS = 24 * 60 * 60 * 1000;
/** Valuation history is refetched when the cached document is older than this. */
export const VALUATION_TTL_MS = 24 * 60 * 60 * 1000;
/** News-hub document TTL (same 6h as the per-symbol news path). */
export const NEWS_HUB_TTL_MS = 6 * 60 * 60 * 1000;
/** Market-mood document TTL (same 15min as the quote cache). */
export const MOOD_TTL_MS = 15 * 60 * 1000;
/** Movers lists are top 10 per list (G25). */
export const MOVERS_LIMIT = 10;
/** Sector trend window in days (G17): cached daily closes only. */
export const SECTOR_TREND_DAYS = 30;
/** Top-500-by-market-cap universe size for screen universe 'all' (G3). */
export const ALL_UNIVERSE_SIZE = 500;
/**
 * History/profile evaluation cap for the 'all' universe (G3): Yahoo
 * rate-limits under bursts, so only the top N by market cap are
 * evaluated per request — the cheap screener fields filter the 500
 * first, and this cap bounds the per-symbol calls. The response
 * reports the cap in `evaluatedCount` + `note` when it bites.
 */
export const ALL_UNIVERSE_EVALUATION_CAP = 100;
/** Max Yahoo batches in flight at once in batchedQuotes (item 11). */
export const BATCHED_QUOTES_CONCURRENCY = 3;
/** A fired alert stays in the notification centre for this long, then
 * expires on its own — there is no background job to clear it (B26). */
export const FIRED_ALERT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Most fired alerts ever returned by GET /api/market/alerts (B26). */
export const FIRED_ALERTS_LIMIT = 50;

const indexNames: Record<string, string> = {
  '^NSEI': 'NIFTY 50',
  '^BSESN': 'SENSEX',
  '^NSEBANK': 'NIFTY Bank',
  '^INDIAVIX': 'India VIX',
  'GC=F': 'Gold futures',
  'SI=F': 'Silver futures',
  // G11 indices expansion (Groww gap audit, Phase 3): symbols verified
  // live 4 Dec 2026 via the Yahoo chart endpoint (^NSEMDCP50 NIFTY
  // MIDCAP 50, ^NSMIDCP NIFTY NEXT 50, ^IXIC NASDAQ Composite).
  // GIFT NIFTY is NOT here: Yahoo carries no symbol for it (Yahoo
  // search returns nothing for "GIFT NIFTY"; ^GIFTNIFTY and GIFTNIFTY
  // both return "Not Found") — it is omitted rather than guessed.
  '^NSEMDCP50': 'NIFTY MIDCAP 50',
  '^NSMIDCP': 'NIFTY NEXT 50',
  '^IXIC': 'NASDAQ',
};
export const overviewIndices = Object.keys(indexNames);

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

/**
 * A fired timestamp older than the notification-centre window: the
 * alert has expired (or was dismissed, which ages the timestamp past
 * the window — see dismissAlert). Expired alerts read as unfired
 * everywhere except the crossing logic, where a non-null timestamp
 * still suppresses a re-fire until the price re-arms.
 */
function isFiredAlertExpired(firedAt: Date | null | undefined): boolean {
  return !firedAt || Date.now() - firedAt.getTime() > FIRED_ALERT_TTL_MS;
}

/**
 * Run `fn` over `items` with at most `limit` invocations in flight at
 * once, returning results in input order (not completion order). The
 * index claim is synchronous between awaits, so no two workers take
 * the same item.
 */
async function runBounded<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = Array.from({ length: items.length });
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index]!);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

function quoteResponse(row: MarketQuote, stale: boolean) {
  const price = Number(row.price);
  const previousClose =
    row.previous_close === null ? null : Number(row.previous_close);
  const change = previousClose === null ? null : round2(price - previousClose);
  const changePercent =
    previousClose === null || previousClose === 0
      ? null
      : round2(((price - previousClose) / previousClose) * 100);
  return {
    symbol: row.symbol,
    name: row.name,
    price,
    previousClose,
    change,
    changePercent,
    currency: row.currency,
    sector: row.sector,
    volume: row.volume === null ? null : Number(row.volume),
    // G10: cached market cap for the Global Top 10 ranking; null when
    // Yahoo did not report one (undefined rows from older mocks read
    // as null too, never NaN).
    marketCap:
      row.marketCap === null || row.marketCap === undefined
        ? null
        : Number(row.marketCap),
    fetchedAt: row.fetched_at.toISOString(),
    stale,
  };
}

function historyResponse(
  symbol: string,
  range: HistoryRange,
  bars: MarketHistory[],
  stale: boolean,
) {
  const fetchedAt = bars.reduce(
    (latest, bar) =>
      bar.fetched_at.getTime() > latest ? bar.fetched_at.getTime() : latest,
    0,
  );
  // Indicators are computed here, from the same bars this response
  // carries, so the web never computes them a second time: the backend
  // indicators module is the single home for SMA/EMA/RSI/MACD. Each
  // series is aligned with `bars` (null until it can be computed).
  const closes = bars.map((bar) => Number(bar.close));
  const highs = bars.map((bar) => Number(bar.high));
  const lows = bars.map((bar) => Number(bar.low));
  const historyBars = bars.map((bar) => ({
    date: bar.date.toISOString().slice(0, 10),
    open: Number(bar.open),
    high: Number(bar.high),
    low: Number(bar.low),
    close: Number(bar.close),
    volume: bar.volume === null ? null : Number(bar.volume),
  }));
  return {
    symbol,
    range,
    bars: historyBars,
    indicators: {
      sma20: sma(closes, 20),
      sma50: sma(closes, 50),
      ema12: ema(closes, 12),
      ema26: ema(closes, 26),
      rsi14: rsi(closes, 14),
      macd: macd(closes, 12, 26, 9),
      // G21: Bollinger (20, 2) + Stochastic (14, 3, 3) from the same
      // bars. VWAP is deliberately absent — it needs intraday bars.
      bollinger20: bollingerBands(closes, 20, 2),
      stochastic1433: stochastic(highs, lows, closes, 14, 3, 3),
    },
    fetchedAt: fetchedAt ? new Date(fetchedAt).toISOString() : null,
    stale,
  };
}

/**
 * The GET /api/market/financials/:symbol response (Groww gap audit
 * G2/G14) — the contract the stock page was built against
 * (apps/web/lib/market.ts `FinancialsResponse`). Every numeric field
 * is `number | null`: a missing Yahoo value is null, never zero and
 * never omitted. YoY and surprise figures are percent points
 * (1.09 = +1.09%); margins are fractions (0.41 = 41%). `surprise`
 * carries the last 4 quarters that have an EPS estimate.
 * `statementsAvailable` is false when Yahoo reports no statement
 * series for the symbol — the page then says so instead of rendering
 * empty tables. The cached document IS this shape, so a cache hit
 * needs no re-mapping.
 *
 * Additive fields beyond the page contract: `period` per entry
 * ("2026-Q3" / "FY26"), `latestQuarter`, `beatMiss` (G14 counts),
 * `unavailable` (true when Yahoo returned no results at all),
 * `stale` (served from an expired cache), `source`, and the
 * `balanceSheet` / `cashFlow` series themselves when coverage is
 * adequate — the page reads `statementsAvailable` and ignores the
 * series, but the data is in the response for future use.
 */
export type FinancialsPeriod = {
  /** Calendar quarter ("2026-Q3") or fiscal year ("FY26"). */
  period: string;
  label: string;
  date: string;
  revenue: number | null;
  netIncome: number | null;
  operatingMargin: number | null;
  netMargin: number | null;
  eps: number | null;
  revenueYoY: number | null;
  profitYoY: number | null;
};

export type FinancialsSurprise = {
  label: string;
  date: string;
  epsActual: number | null;
  epsEstimate: number | null;
  surprisePct: number | null;
};

export type FinancialsBalanceSheetPeriod = {
  period: string;
  label: string;
  date: string;
  totalAssets: number | null;
  totalLiabilities: number | null;
  totalDebt: number | null;
  cashAndEquivalents: number | null;
  stockholdersEquity: number | null;
};

export type FinancialsCashFlowPeriod = {
  period: string;
  label: string;
  date: string;
  operatingCashFlow: number | null;
  freeCashFlow: number | null;
  capitalExpenditure: number | null;
};

export type FinancialsResponse = {
  symbol: string;
  currency: string | null;
  asOf: string | null;
  quarterly: FinancialsPeriod[];
  annual: FinancialsPeriod[];
  latestQuarter: FinancialsPeriod | null;
  surprise: FinancialsSurprise[];
  beatMiss: { beats: number; misses: number; last4: number };
  balanceSheet?: {
    quarterly: FinancialsBalanceSheetPeriod[];
    annual: FinancialsBalanceSheetPeriod[];
  };
  cashFlow?: {
    quarterly: FinancialsCashFlowPeriod[];
    annual: FinancialsCashFlowPeriod[];
  };
  statementsAvailable: boolean;
  unavailable: boolean;
  stale: boolean;
  source: 'Yahoo Finance';
};

function toFinancialPeriod(entry: {
  period: string;
  label: string;
  periodEnd?: string;
  revenue?: number;
  netProfit?: number;
  operatingMargin?: number;
  netMargin?: number;
  eps?: number;
  yoyRevenuePct?: number;
  yoyProfitPct?: number;
}): FinancialsPeriod {
  return {
    period: entry.period,
    label: entry.label,
    date: entry.periodEnd ?? '',
    revenue: entry.revenue ?? null,
    netIncome: entry.netProfit ?? null,
    operatingMargin: entry.operatingMargin ?? null,
    netMargin: entry.netMargin ?? null,
    eps: entry.eps ?? null,
    revenueYoY: entry.yoyRevenuePct ?? null,
    profitYoY: entry.yoyProfitPct ?? null,
  };
}

function toBalanceSheetPeriod(entry: {
  period: string;
  label: string;
  periodEnd?: string;
  totalAssets?: number;
  totalLiabilities?: number;
  totalDebt?: number;
  cashAndEquivalents?: number;
  stockholdersEquity?: number;
}): FinancialsBalanceSheetPeriod {
  return {
    period: entry.period,
    label: entry.label,
    date: entry.periodEnd ?? '',
    totalAssets: entry.totalAssets ?? null,
    totalLiabilities: entry.totalLiabilities ?? null,
    totalDebt: entry.totalDebt ?? null,
    cashAndEquivalents: entry.cashAndEquivalents ?? null,
    stockholdersEquity: entry.stockholdersEquity ?? null,
  };
}

function toCashFlowPeriod(entry: {
  period: string;
  label: string;
  periodEnd?: string;
  operatingCashFlow?: number;
  freeCashFlow?: number;
  capitalExpenditure?: number;
}): FinancialsCashFlowPeriod {
  return {
    period: entry.period,
    label: entry.label,
    date: entry.periodEnd ?? '',
    operatingCashFlow: entry.operatingCashFlow ?? null,
    freeCashFlow: entry.freeCashFlow ?? null,
    capitalExpenditure: entry.capitalExpenditure ?? null,
  };
}

function buildFinancialsResponse(
  data: MarketFinancialsData,
  stale: boolean,
): FinancialsResponse {
  const quarterly = data.quarterly.map(toFinancialPeriod);
  const annual = data.annual.map(toFinancialPeriod);
  const surprise: FinancialsSurprise[] = data.quarterly
    .filter(
      (q) =>
        q.surprisePct !== undefined ||
        q.epsActual !== undefined ||
        q.epsEstimate !== undefined,
    )
    .slice(-4)
    .map((q) => ({
      label: q.label,
      date: q.periodEnd ?? '',
      epsActual: q.epsActual ?? null,
      epsEstimate: q.epsEstimate ?? null,
      surprisePct: q.surprisePct ?? null,
    }));
  const lastQuarter = data.quarterly[data.quarterly.length - 1];
  const lastAnnual = data.annual[data.annual.length - 1];
  const surprises = data.quarterly
    .map((q) => q.surprisePct)
    .filter((value): value is number => value !== undefined);
  return {
    symbol: data.symbol,
    currency: data.currency ?? null,
    asOf: lastQuarter?.periodEnd ?? lastAnnual?.periodEnd ?? null,
    quarterly,
    annual,
    latestQuarter: quarterly.length ? quarterly[quarterly.length - 1]! : null,
    surprise,
    beatMiss: {
      beats: surprises.filter((value) => value > 0).length,
      misses: surprises.filter((value) => value < 0).length,
      last4: Math.min(surprises.length, 4),
    },
    ...(data.balanceSheet
      ? {
          balanceSheet: {
            quarterly: data.balanceSheet.quarterly.map(toBalanceSheetPeriod),
            annual: data.balanceSheet.annual.map(toBalanceSheetPeriod),
          },
        }
      : {}),
    ...(data.cashFlow
      ? {
          cashFlow: {
            quarterly: data.cashFlow.quarterly.map(toCashFlowPeriod),
            annual: data.cashFlow.annual.map(toCashFlowPeriod),
          },
        }
      : {}),
    statementsAvailable:
      data.balanceSheet !== undefined || data.cashFlow !== undefined,
    unavailable: data.quarterly.length === 0 && data.annual.length === 0,
    stale,
    source: 'Yahoo Finance',
  };
}

function unavailableFinancialsResponse(symbol: string): FinancialsResponse {
  return {
    symbol,
    currency: null,
    asOf: null,
    quarterly: [],
    annual: [],
    latestQuarter: null,
    surprise: [],
    beatMiss: { beats: 0, misses: 0, last4: 0 },
    statementsAvailable: false,
    unavailable: true,
    stale: false,
    source: 'Yahoo Finance',
  };
}

/**
 * The GET /api/market/valuation/:symbol response (Groww gap audit
 * G22). The points are DERIVED — Yahoo's fundamentalsTimeSeries
 * carries no trailing-P/E series — from the close at each fiscal
 * quarter end divided by trailing-twelve-month diluted EPS (see
 * YahooFinanceProvider.valuation). `currentPe` is the latest close
 * over the latest TTM EPS; `currentPeAsOf` is that close's date.
 * `unavailable` is true when Yahoo returned no usable EPS series.
 * The cached document IS this shape.
 */
export type ValuationResponse = {
  symbol: string;
  points: { date: string; pe: number }[];
  medianPe: number | null;
  currentPe: number | null;
  currentPeAsOf: string | null;
  unavailable: boolean;
  stale: boolean;
  source: 'yahoo-fundamentals';
  derived: true;
  method: string;
};

const VALUATION_METHOD =
  'Close on (or nearest trading day before) each fiscal quarter end divided by trailing-twelve-month diluted EPS from Yahoo fundamentalsTimeSeries; current P/E is the latest close over the latest TTM EPS. No trailing-P/E series exists in Yahoo — the points are derived, not reported.';

function buildValuationResponse(
  data: MarketValuationData,
  stale: boolean,
): ValuationResponse {
  return {
    symbol: data.symbol,
    points: data.points,
    medianPe: data.medianPe,
    currentPe: data.currentPe,
    currentPeAsOf: data.currentPeAsOf,
    unavailable: data.points.length === 0,
    stale,
    source: 'yahoo-fundamentals',
    derived: true,
    method: VALUATION_METHOD,
  };
}

function unavailableValuationResponse(symbol: string): ValuationResponse {
  return {
    symbol,
    points: [],
    medianPe: null,
    currentPe: null,
    currentPeAsOf: null,
    unavailable: true,
    stale: false,
    source: 'yahoo-fundamentals',
    derived: true,
    method: VALUATION_METHOD,
  };
}

/** One row of a movers list (G25). `changePercent` is the day change in percent. */
export type MoverRow = {
  symbol: string;
  name: string | null;
  price: number;
  changePercent: number | null;
  volume: number | null;
  marketCap: number | null;
  currency: string;
};

/**
 * The GET /api/market/movers response (Groww gap audit G25): top 10
 * gainers / losers / most active. `source` says where the lists came
 * from — the Yahoo predefined screener alone, the screener topped up
 * from the NIFTY 50 universe, or the universe alone when Yahoo
 * returned nothing (`failedOpen: true`). `trending` is Yahoo's
 * trending-symbols list for India — symbols only, no prices.
 */
export type MoversResponse = {
  gainers: MoverRow[];
  losers: MoverRow[];
  mostActive: MoverRow[];
  trending: string[];
  source: 'yahoo-screener' | 'yahoo-screener+universe' | 'nifty50-universe';
  failedOpen: boolean;
  fetchedAt: string;
};

/**
 * The GET /api/market/sector/:slug response (Groww gap audit G17).
 * `dayChange` is the day change in percent. `trend` is the
 * equal-weighted mean close of the constituents per day over the last
 * 30 days, from cached history rows only — never fetched per
 * constituent; `trendUnavailable` is true when no cached history
 * covers the sector at all. `avgPe` averages the constituents'
 * trailing P/E where Yahoo reports one.
 */
export type SectorResponse = {
  slug: string;
  name: string;
  stockCount: number;
  avgDayChange: number | null;
  avgPe: number | null;
  advancing: number;
  declining: number;
  unchanged: number;
  constituents: {
    symbol: string;
    name: string | null;
    price: number | null;
    dayChange: number | null;
    pe: number | null;
    marketCap: number | null;
  }[];
  trend: { date: string; value: number }[];
  trendUnavailable: boolean;
  source: string;
  fetchedAt: string;
};

/** One news-hub item (G24): category + lexicon sentiment per item. */
export type NewsHubItem = {
  title: string;
  publisher: string;
  link: string;
  publishedAt: string;
  symbol: string;
  category: 'Markets' | 'Earnings' | 'Economy';
  sentiment: SentimentResult;
};

/**
 * The GET /api/market/news response (Groww gap audit G24): the
 * merged, deduped, newest-first feed across the hub ticker set, with
 * deterministic keyword categories and lexicon sentiment per item.
 * `counts` counts the returned items per filter (All included).
 */
export type NewsHubResponse = {
  items: NewsHubItem[];
  counts: { All: number; Markets: number; Earnings: number; Economy: number };
  tickers: string[];
  fetchedAt: string;
  stale: boolean;
  source: 'Yahoo Finance';
};

/**
 * The hub ticker set (G24): the overview rail's 6 large-caps plus 6
 * more NIFTY 50 names, one per major sector the first six miss
 * (ICICI Bank, Bharti Airtel, Tata Motors, Maruti, Sun Pharma, L&T).
 * The per-symbol path is the existing provider.news() (Yahoo search
 * with newsCount, name fallback for .NS); the hub merges and dedupes
 * across the set under one 6h cache document.
 */
export const NEWS_HUB_TICKERS = [
  'RELIANCE.NS',
  'HDFCBANK.NS',
  'INFY.NS',
  'TCS.NS',
  'SBIN.NS',
  'ITC.NS',
  'ICICIBANK.NS',
  'BHARTIARTL.NS',
  'TATAMOTORS.NS',
  'MARUTI.NS',
  'SUNPHARMA.NS',
  'LT.NS',
] as const;

/**
 * Deterministic news categorisation (G24): keyword rules on the
 * headline, checked in order — Earnings first, then Economy, else
 * Markets. No LLM, no sentiment model: the same lexicon approach as
 * the per-stock news sentiment. A headline matching neither rule is
 * Markets, not "uncategorised".
 */
export function categoriseNews(
  title: string,
): 'Markets' | 'Earnings' | 'Economy' {
  const lower = title.toLowerCase();
  if (
    /\b(earnings|results|profit|revenue|eps|quarterly|net profit|dividend|q[1-4]\b|q[1-4] fy)/.test(
      lower,
    )
  ) {
    return 'Earnings';
  }
  if (
    /\b(rbi|inflation|gdp|repo rate|interest rate|economy|economic|budget|fiscal|deficit|monetary policy|gst)\b/.test(
      lower,
    )
  ) {
    return 'Economy';
  }
  return 'Markets';
}

function emptyNewsHubResponse(): NewsHubResponse {
  return {
    items: [],
    counts: { All: 0, Markets: 0, Earnings: 0, Economy: 0 },
    tickers: [...NEWS_HUB_TICKERS],
    fetchedAt: new Date().toISOString(),
    stale: false,
    source: 'Yahoo Finance',
  };
}

@Injectable()
export class MarketService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(MARKET_DATA_PROVIDER)
    private readonly provider: MarketDataProvider,
  ) {}

  private async cacheQuote(data: MarketQuoteData) {
    const volume =
      data.volume === undefined ? null : BigInt(Math.round(data.volume));
    // G10: market cap cached like volume (BigInt); null when Yahoo did
    // not report one, never zero-filled.
    const marketCap =
      data.marketCap === undefined ? null : BigInt(Math.round(data.marketCap));
    return this.prisma.marketQuote.upsert({
      where: { symbol: data.symbol },
      update: {
        name: data.name ?? null,
        price: data.price.toFixed(4),
        previous_close:
          data.previousClose === undefined
            ? null
            : data.previousClose.toFixed(4),
        currency: data.currency,
        sector: data.sector ?? null,
        volume,
        marketCap,
        fetched_at: new Date(),
      },
      create: {
        symbol: data.symbol,
        name: data.name ?? null,
        price: data.price.toFixed(4),
        previous_close:
          data.previousClose === undefined
            ? null
            : data.previousClose.toFixed(4),
        currency: data.currency,
        sector: data.sector ?? null,
        volume,
        marketCap,
        fetched_at: new Date(),
      },
    });
  }

  /**
   * One quote, served from the cache when fresh. When the provider fails,
   * the last-known price is returned marked stale; a price is never
   * invented, and a symbol with no cached price at all reports 503.
   */
  async quote(symbolInput: string) {
    const symbol = normalizeSymbol(symbolInput);
    const cached = await this.prisma.marketQuote.findUnique({
      where: { symbol },
    });
    if (cached && Date.now() - cached.fetched_at.getTime() < QUOTE_TTL_MS) {
      return quoteResponse(cached, false);
    }
    try {
      return quoteResponse(
        await this.cacheQuote(await this.provider.quote(symbol)),
        false,
      );
    } catch {
      if (cached) return quoteResponse(cached, true);
      throw new ServiceUnavailableException(
        'Market data is unavailable right now. Please try again.',
      );
    }
  }

  /**
   * Several quotes at once. Symbols that fail (no cache and the provider
   * down) are listed under `unavailable` instead of failing the whole call.
   */
  async quotes(symbolInputs: string[]) {
    const symbols = [...new Set(symbolInputs.map(normalizeSymbol))];
    const settled = await Promise.allSettled(
      symbols.map((symbol) => this.quote(symbol)),
    );
    const quotes: ReturnType<typeof quoteResponse>[] = [];
    const unavailable: string[] = [];
    settled.forEach((result, index) => {
      if (result.status === 'fulfilled') quotes.push(result.value);
      else unavailable.push(symbols[index]);
    });
    return { quotes, unavailable };
  }

  async search(queryInput: unknown) {
    const query = validateSearchQuery(queryInput);
    try {
      return await this.provider.search(query);
    } catch {
      throw new ServiceUnavailableException(
        'Market search is unavailable right now. Please try again.',
      );
    }
  }

  /**
   * Daily bars for a range, served from the cache when it covers the range
   * and was refreshed within a day. Bars are immutable once a trading day
   * closes, so cached rows are kept and only the missing days are fetched;
   * today's still-moving bar is always refetched.
   *
   * G8 intraday (1D/1W) is deliberately NOT here: Prisma MarketHistory
   * is keyed by daily bars (@@unique([symbol, date])), so 1m/5m/15m
   * bars need a new MarketIntradayBar model + migration + a parallel
   * cache path, not a param change. That build was deferred (Phase 3
   * backend report, 4 Dec 2026) — the frontend ships 3Y only until
   * then. The 3Y range above is daily bars through this same path.
   */
  async history(symbolInput: string, rangeInput: unknown) {
    const symbol = normalizeSymbol(symbolInput);
    const range = validateRange(rangeInput);
    const from = new Date(Date.now() - rangeDays[range] * 24 * 60 * 60 * 1000);
    from.setUTCHours(0, 0, 0, 0);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const cached = await this.prisma.marketHistory.findMany({
      where: { symbol, date: { gte: from } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
    });
    const newestFetchedAt = cached.reduce(
      (latest, bar) =>
        bar.fetched_at.getTime() > latest ? bar.fetched_at.getTime() : latest,
      0,
    );
    const earliestDate = cached.length
      ? cached[0].date.getTime()
      : Number.POSITIVE_INFINITY;
    const needsRefresh =
      cached.length === 0 ||
      Date.now() - newestFetchedAt > HISTORY_TTL_MS ||
      earliestDate > from.getTime();
    let stale = false;
    let refreshFailed = false;
    if (needsRefresh) {
      try {
        const bars = await this.provider.history(symbol, from, new Date());
        // Today's bar is still moving: drop it so the fresh value replaces
        // the earlier fetch instead of being skipped as a duplicate.
        // Delete + insert run in one transaction (B25): a failed insert
        // must not leave today's bar deleted until the next refresh.
        const writes = [
          this.prisma.marketHistory.deleteMany({
            where: { symbol, date: { gte: today } },
          }),
        ];
        if (bars.length > 0) {
          writes.push(
            this.prisma.marketHistory.createMany({
              data: bars.map((bar) => ({
                symbol,
                date: bar.date,
                open: bar.open.toFixed(4),
                high: bar.high.toFixed(4),
                low: bar.low.toFixed(4),
                close: bar.close.toFixed(4),
                volume:
                  bar.volume === undefined
                    ? null
                    : BigInt(Math.round(bar.volume)),
                fetched_at: new Date(),
              })),
              skipDuplicates: true,
            }),
          );
        }
        await this.prisma.$transaction(writes);
      } catch {
        stale = true;
        refreshFailed = true;
      }
    }
    const bars = needsRefresh
      ? await this.prisma.marketHistory.findMany({
          where: { symbol, date: { gte: from } },
          orderBy: [{ date: 'asc' }, { id: 'asc' }],
        })
      : cached;
    if (bars.length === 0 && refreshFailed) {
      throw new ServiceUnavailableException(
        'Market history is unavailable right now. Please try again.',
      );
    }
    // No bars after a successful refresh means the symbol genuinely has no
    // history in this range (e.g. newly listed) — an honest empty list,
    // not an error.
    return historyResponse(symbol, range, bars, stale);
  }

  /**
   * Quote plus fundamentals. Fundamentals are fetched live and are allowed
   * to fail independently: the quote is still returned, with
   * `fundamentalsAvailable: false`, instead of failing the whole profile.
   */
  async profile(symbolInput: string) {
    const symbol = normalizeSymbol(symbolInput);
    const quote = await this.quote(symbol);
    try {
      const data = await this.provider.profile(symbol);
      return {
        ...quote,
        fundamentals: {
          sector: data.sector ?? quote.sector,
          industry: data.industry ?? null,
          marketCap: data.marketCap ?? null,
          trailingPE: data.trailingPE ?? null,
          forwardPE: data.forwardPE ?? null,
          dividendYield: data.dividendYield ?? null,
          fiftyTwoWeekHigh: data.fiftyTwoWeekHigh ?? null,
          fiftyTwoWeekLow: data.fiftyTwoWeekLow ?? null,
          description: data.description ?? null,
          bookValue: data.bookValue ?? null,
          priceToBook: data.priceToBook ?? null,
          returnOnEquity: data.returnOnEquity ?? null,
          debtToEquity: data.debtToEquity ?? null,
          revenueGrowth: data.revenueGrowth ?? null,
          earningsGrowth: data.earningsGrowth ?? null,
          payoutRatio: data.payoutRatio ?? null,
          beta: data.beta ?? null,
          sharesOutstanding: data.sharesOutstanding ?? null,
          // G1 analyst view: targets + consensus + distribution.
          targetMeanPrice: data.targetMeanPrice ?? null,
          targetMedianPrice: data.targetMedianPrice ?? null,
          targetHighPrice: data.targetHighPrice ?? null,
          targetLowPrice: data.targetLowPrice ?? null,
          recommendationMean: data.recommendationMean ?? null,
          recommendationKey: data.recommendationKey ?? null,
          numberOfAnalystOpinions: data.numberOfAnalystOpinions ?? null,
          recommendationTrend: data.recommendationTrend ?? null,
          // G4 fundamentals completion: real EPS, PEG, DMAs, P/S.
          trailingEps: data.trailingEps ?? null,
          forwardEps: data.forwardEps ?? null,
          pegRatio: data.pegRatio ?? null,
          fiftyDayAverage: data.fiftyDayAverage ?? null,
          twoHundredDayAverage: data.twoHundredDayAverage ?? null,
          priceToSalesTrailing12Months:
            data.priceToSalesTrailing12Months ?? null,
          // G26 company facts: CEO + headcount.
          ceoName: data.ceoName ?? null,
          fullTimeEmployees: data.fullTimeEmployees ?? null,
          // G5/G6 dividends + earnings calendar: ISO dates, null when
          // Yahoo did not report them. dividendHistory stays null —
          // the provider does not fetch it (see market.provider.ts).
          earningsDate: data.earningsDate ?? null,
          earningsDateIsEstimate: data.earningsDateIsEstimate ?? false,
          exDividendDate: data.exDividendDate ?? null,
          dividendDate: data.dividendDate ?? null,
          lastDividendDate: data.lastDividendDate ?? null,
          lastDividendValue: data.lastDividendValue ?? null,
          dividendRate: data.dividendRate ?? null,
          dividendHistory: data.dividendHistory ?? null,
          // G7 day stats: all already in the requested modules.
          dayOpen: data.dayOpen ?? null,
          dayHigh: data.dayHigh ?? null,
          dayLow: data.dayLow ?? null,
          prevClose: data.prevClose ?? null,
          bid: data.bid ?? null,
          ask: data.ask ?? null,
          averageVolume: data.averageVolume ?? null,
          averageVolume10Day: data.averageVolume10Day ?? null,
          averageVolume3Month: data.averageVolume3Month ?? null,
          // G23/G16 insider feed + shareholding: Yahoo aggregates
          // (US SEC-based, thin/absent for .NS) — never presented as
          // Indian promoter/FII/DII. Feed is [] when absent.
          insiderFeed: data.insiderFeed,
          insiderSentiment: data.insiderSentiment,
          shareholding: data.shareholding,
        },
        fundamentalsAvailable: true,
      };
    } catch {
      return {
        ...quote,
        fundamentals: null,
        fundamentalsAvailable: false,
      };
    }
  }

  /**
   * Quarterly/annual results for a stock (Groww gap audit G2/G14).
   * The response document is cached for 24h (MarketFinancials) — the
   * cached document IS the response shape, so a hit needs no
   * re-mapping. On a provider failure the stale document is served
   * (marked `stale: true`); with no cache at all the honest
   * `unavailable: true` response is returned (200, empty arrays —
   * never zeros-as-real-data). A failed cache write never fails the
   * response.
   */
  async financials(symbolInput: string) {
    const symbol = normalizeSymbol(symbolInput);
    const cached = await this.prisma.marketFinancials.findUnique({
      where: { symbol },
    });
    if (
      cached &&
      Date.now() - cached.fetched_at.getTime() < FINANCIALS_TTL_MS
    ) {
      return cached.data as FinancialsResponse;
    }
    try {
      const data = await this.provider.financials(symbol);
      const response = buildFinancialsResponse(data, false);
      // The document is stored as JSONB: strip undefined fields first
      // (Prisma JsonValue has no undefined), so the cached document is
      // exactly what a cache hit returns.
      const document = JSON.parse(JSON.stringify(response)) as never;
      await this.prisma.marketFinancials
        .upsert({
          where: { symbol },
          update: { data: document, fetched_at: new Date() },
          create: { symbol, data: document, fetched_at: new Date() },
        })
        .catch(() => undefined);
      return response;
    } catch {
      if (cached) {
        return { ...(cached.data as FinancialsResponse), stale: true };
      }
      return unavailableFinancialsResponse(symbol);
    }
  }

  /**
   * Valuation history for a stock (Groww gap audit G22). The response
   * document is cached for 24h (MarketValuation) — the cached document
   * IS the response shape, so a hit needs no re-mapping. On a provider
   * failure the stale document is served (marked `stale: true`); with
   * no cache at all the honest `unavailable: true` response is
   * returned (200, empty points — never a fabricated series). A failed
   * cache write never fails the response.
   */
  async valuation(symbolInput: string) {
    const symbol = normalizeSymbol(symbolInput);
    const cached = await this.prisma.marketValuation.findUnique({
      where: { symbol },
    });
    if (cached && Date.now() - cached.fetched_at.getTime() < VALUATION_TTL_MS) {
      return cached.data as ValuationResponse;
    }
    try {
      const data = await this.provider.valuation(symbol);
      const response = buildValuationResponse(data, false);
      // The document is stored as JSONB: strip undefined fields first
      // (Prisma JsonValue has no undefined), so the cached document is
      // exactly what a cache hit returns.
      const document = JSON.parse(JSON.stringify(response)) as never;
      await this.prisma.marketValuation
        .upsert({
          where: { symbol },
          update: { data: document, fetched_at: new Date() },
          create: { symbol, data: document, fetched_at: new Date() },
        })
        .catch(() => undefined);
      return response;
    } catch {
      if (cached) {
        return { ...(cached.data as ValuationResponse), stale: true };
      }
      return unavailableValuationResponse(symbol);
    }
  }

  /**
   * Day movers (Groww gap audit G25): top 10 gainers / losers / most
   * active. The Yahoo predefined screener lists come first; each list
   * is topped up from the NIFTY 50 universe quotes (already cached,
   * 15 min) when Yahoo returns fewer than 10 Indian rows. When Yahoo
   * returns nothing at all the lists are the universe top 10 and the
   * response says so (`failedOpen: true`, source
   * 'nifty50-universe') — the overview's existing top-5 lists, grown
   * to 10. The provider call itself never throws (per-list fail-open);
   * a universe failure still returns empty lists rather than a 503.
   */
  async movers(): Promise<MoversResponse> {
    const data = await this.provider.movers().catch(() => ({
      gainers: [] as MarketScreenerQuote[],
      losers: [] as MarketScreenerQuote[],
      mostActive: [] as MarketScreenerQuote[],
      trending: [] as string[],
    }));
    let universeQuotes: ReturnType<typeof quoteResponse>[] = [];
    try {
      universeQuotes = (await this.batchedQuotes([...NIFTY_50_SYMBOLS])).quotes;
    } catch {
      universeQuotes = [];
    }
    const toRow = (q: MarketScreenerQuote): MoverRow => ({
      symbol: q.symbol,
      name: q.name ?? null,
      price: q.price,
      changePercent: q.changePercent ?? null,
      volume: q.volume ?? null,
      marketCap: q.marketCap ?? null,
      currency: q.currency,
    });
    const rowFromQuote = (q: ReturnType<typeof quoteResponse>): MoverRow => ({
      symbol: q.symbol,
      name: q.name,
      price: q.price,
      changePercent: q.changePercent,
      volume: q.volume,
      marketCap: q.marketCap,
      currency: q.currency,
    });
    const changeDesc = (a: MoverRow, b: MoverRow) =>
      (b.changePercent ?? -Infinity) - (a.changePercent ?? -Infinity);
    const changeAsc = (a: MoverRow, b: MoverRow) =>
      (a.changePercent ?? Infinity) - (b.changePercent ?? Infinity);
    const volumeDesc = (a: MoverRow, b: MoverRow) =>
      (b.volume ?? -1) - (a.volume ?? -1);
    let toppedUp = false;
    const buildList = (
      screenerRows: MarketScreenerQuote[],
      universeSort: (a: MoverRow, b: MoverRow) => number,
    ): MoverRow[] => {
      const rows: MoverRow[] = [];
      const seen = new Set<string>();
      for (const q of screenerRows) {
        if (seen.has(q.symbol)) continue;
        seen.add(q.symbol);
        rows.push(toRow(q));
      }
      if (rows.length < MOVERS_LIMIT) {
        toppedUp = true;
        const universeRows = universeQuotes
          .map(rowFromQuote)
          .sort(universeSort);
        for (const row of universeRows) {
          if (rows.length >= MOVERS_LIMIT) break;
          if (seen.has(row.symbol)) continue;
          seen.add(row.symbol);
          rows.push(row);
        }
      }
      return rows.slice(0, MOVERS_LIMIT);
    };
    const gainers = buildList(data.gainers, changeDesc);
    const losers = buildList(data.losers, changeAsc);
    const mostActive = buildList(data.mostActive, volumeDesc);
    const yahooEmpty =
      data.gainers.length === 0 &&
      data.losers.length === 0 &&
      data.mostActive.length === 0;
    return {
      gainers,
      losers,
      mostActive,
      trending: data.trending,
      source: yahooEmpty
        ? 'nifty50-universe'
        : toppedUp
          ? 'yahoo-screener+universe'
          : 'yahoo-screener',
      failedOpen: yahooEmpty,
      fetchedAt: new Date().toISOString(),
    };
  }

  /**
   * One sector (Groww gap audit G17). The slug comes from the static
   * sector map (nifty50.ts SECTORS_BY_SLUG); an unknown slug is a 404,
   * never a guessed sector. Constituents are the NIFTY 50 symbols in
   * that sector, priced from the cached quotes; P/E comes from
   * profile() in batches of 5 (same pattern as peers/screen). The
   * 1-month trend is the equal-weighted mean close per day from
   * cached MarketHistory rows only — no per-constituent history fetch;
   * a day counts only when at least half the constituents have a bar
   * for it, and an empty trend reads `trendUnavailable: true`.
   */
  async sector(slugInput: string): Promise<SectorResponse> {
    const slug = slugInput.toLowerCase();
    const name = SECTORS_BY_SLUG[slug];
    if (!name) {
      throw new NotFoundException(`No sector matches '${slugInput}'.`);
    }
    const symbols = NIFTY_50_SYMBOLS.filter(
      (symbol) => NIFTY_50_SECTORS[symbol] === name,
    );
    const { quotes } = await this.batchedQuotes(symbols);
    const bySymbol = new Map(quotes.map((quote) => [quote.symbol, quote]));
    const peBySymbol = new Map<string, number | null>();
    for (let i = 0; i < symbols.length; i += 5) {
      const settled = await Promise.allSettled(
        symbols.slice(i, i + 5).map((symbol) => this.profile(symbol)),
      );
      settled.forEach((result, j) => {
        peBySymbol.set(
          symbols[i + j]!,
          result.status === 'fulfilled'
            ? (result.value.fundamentals?.trailingPE ?? null)
            : null,
        );
      });
    }
    const constituents = symbols.map((symbol) => {
      const quote = bySymbol.get(symbol);
      return {
        symbol,
        name: quote?.name ?? null,
        price: quote?.price ?? null,
        dayChange: quote?.changePercent ?? null,
        pe: peBySymbol.get(symbol) ?? null,
        marketCap: quote?.marketCap ?? null,
      };
    });
    const priced = constituents.filter(
      (c): c is typeof c & { dayChange: number } => c.dayChange !== null,
    );
    const avgDayChange =
      priced.length === 0
        ? null
        : round2(
            priced.reduce((sum, c) => sum + c.dayChange, 0) / priced.length,
          );
    const pes = constituents
      .map((c) => c.pe)
      .filter((pe): pe is number => pe !== null);
    const avgPe =
      pes.length === 0
        ? null
        : round2(pes.reduce((sum, pe) => sum + pe, 0) / pes.length);
    const advancing = priced.filter((c) => c.dayChange > 0).length;
    const declining = priced.filter((c) => c.dayChange < 0).length;
    const unchanged = priced.length - advancing - declining;
    const from = new Date(Date.now() - SECTOR_TREND_DAYS * 24 * 60 * 60 * 1000);
    const bars = await this.prisma.marketHistory.findMany({
      where: { symbol: { in: symbols }, date: { gte: from } },
      orderBy: [{ date: 'asc' }],
    });
    const closesByDate = new Map<string, number[]>();
    for (const bar of bars) {
      const key = bar.date.toISOString().slice(0, 10);
      const closes = closesByDate.get(key) ?? [];
      closes.push(Number(bar.close));
      closesByDate.set(key, closes);
    }
    const trend: { date: string; value: number }[] = [];
    for (const [date, closes] of [...closesByDate.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (closes.length < Math.ceil(symbols.length / 2)) continue;
      trend.push({
        date,
        value: round2(
          closes.reduce((sum, close) => sum + close, 0) / closes.length,
        ),
      });
    }
    return {
      slug,
      name,
      stockCount: symbols.length,
      avgDayChange,
      avgPe,
      advancing,
      declining,
      unchanged,
      constituents,
      trend,
      trendUnavailable: trend.length === 0,
      source: 'NIFTY 50 sector map (curated, Nov 2026) + Yahoo quotes',
      fetchedAt: new Date().toISOString(),
    };
  }

  /**
   * The market news hub (Groww gap audit G24): the merged, deduped,
   * newest-first feed across NEWS_HUB_TICKERS, categorised by
   * deterministic keyword rules and scored with the existing lexicon
   * sentiment — no LLM. The merged document is cached for 6h
   * (MarketNewsHub, single row); a failed rebuild serves the stale
   * document, and with no cache at all the honest empty response.
   * Per-symbol failures are tolerated (allSettled, batches of 4).
   */
  async newsHub(): Promise<NewsHubResponse> {
    const cached = await this.prisma.marketNewsHub.findUnique({
      where: { id: 'hub' },
    });
    if (cached && Date.now() - cached.fetched_at.getTime() < NEWS_HUB_TTL_MS) {
      return cached.data as unknown as NewsHubResponse;
    }
    try {
      const items: NewsHubItem[] = [];
      const seen = new Set<string>();
      for (let i = 0; i < NEWS_HUB_TICKERS.length; i += 4) {
        const batch = NEWS_HUB_TICKERS.slice(i, i + 4);
        const settled = await Promise.allSettled(
          batch.map((symbol) => this.provider.news(symbol)),
        );
        settled.forEach((result, j) => {
          if (result.status !== 'fulfilled') return;
          for (const item of result.value) {
            if (seen.has(item.link)) continue;
            seen.add(item.link);
            items.push({
              title: item.title,
              publisher: item.publisher,
              link: item.link,
              publishedAt: item.publishedAt.toISOString(),
              symbol: batch[j]!,
              category: categoriseNews(item.title),
              sentiment: scoreSentiment(item.title),
            });
          }
        });
      }
      items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
      const trimmed = items.slice(0, 60);
      const response: NewsHubResponse = {
        items: trimmed,
        counts: {
          All: trimmed.length,
          Markets: trimmed.filter((item) => item.category === 'Markets').length,
          Earnings: trimmed.filter((item) => item.category === 'Earnings')
            .length,
          Economy: trimmed.filter((item) => item.category === 'Economy').length,
        },
        tickers: [...NEWS_HUB_TICKERS],
        fetchedAt: new Date().toISOString(),
        stale: false,
        source: 'Yahoo Finance',
      };
      const document = JSON.parse(JSON.stringify(response)) as never;
      await this.prisma.marketNewsHub
        .upsert({
          where: { id: 'hub' },
          update: { data: document, fetched_at: new Date() },
          create: { id: 'hub', data: document, fetched_at: new Date() },
        })
        .catch(() => undefined);
      return response;
    } catch {
      if (cached) {
        return { ...(cached.data as unknown as NewsHubResponse), stale: true };
      }
      return emptyNewsHubResponse();
    }
  }

  /**
   * The screener universe (item 53): the NIFTY 50 constituents plus the
   * provider's most-active Indian symbols. The NIFTY 50 list is static
   * and always present, so a provider failure can no longer shrink the
   * universe to holdings + watchlist alone.
   */
  async activeIndianSymbols() {
    const actives = await this.provider
      .activeIndianSymbols()
      .catch(() => [] as string[]);
    return [...new Set([...NIFTY_50_SYMBOLS, ...actives])];
  }

  /**
   * Price-alert triggering, evaluated on the overview load — there is
   * no background-job system, so the quotes refresh is the trigger
   * point (the market page re-fetches the overview every 15 minutes
   * while it is open). A crossed alert fires once per crossing and
   * re-arms when the price moves back; see market.alerts.ts.
   *
   * Fail-open by design: every item is evaluated and written
   * independently, and any failure (a bad row, a down database) is
   * swallowed — the quotes response is never affected. An alert is
   * only reported as fired AFTER its fired_at write succeeds, so a
   * failed write re-fires on the next load instead of losing the
   * notification.
   *
   * Concurrency (B19): the fire/re-arm write is conditional on the
   * state read at load time (`alert_fired_at: null` for a fire,
   * non-null for a re-arm), and the alert is only reported when the
   * update actually changes a row (`count === 1`). Two simultaneous
   * overview loads therefore fire the same crossing exactly once —
   * the loser sees `count === 0` and reports nothing.
   */
  private async evaluatePriceAlerts(
    items: WatchlistItem[],
    bySymbol: Map<string, ReturnType<typeof quoteResponse>>,
  ): Promise<{
    fired: {
      id: string;
      symbol: string;
      name: string | null;
      alertDirection: AlertDirection;
      alertPrice: number;
      price: number;
      currency: string;
      firedAt: string;
    }[];
    firedAtById: Map<string, Date | null>;
  }> {
    const fired: {
      id: string;
      symbol: string;
      name: string | null;
      alertDirection: AlertDirection;
      alertPrice: number;
      price: number;
      currency: string;
      firedAt: string;
    }[] = [];
    const firedAtById = new Map<string, Date | null>();
    for (const item of items) {
      let decision: AlertDecision;
      try {
        decision = evaluateAlert(item, bySymbol.get(item.symbol) ?? null);
      } catch {
        continue;
      }
      if (decision === 'none') continue;
      const firedAt = decision === 'fire' ? new Date() : null;
      // B26: store the quote currency at fire time so the notification
      // centre never has to guess one; cleared on re-arm.
      const fireCurrency =
        decision === 'fire'
          ? (bySymbol.get(item.symbol)?.currency ?? null)
          : null;
      let written: { count: number };
      try {
        // Conditional write: fire only if still unfired, re-arm only
        // if still fired (B19). A concurrent load that already fired
        // (or re-armed) this alert makes the count 0.
        written =
          decision === 'fire'
            ? await this.prisma.watchlistItem.updateMany({
                where: { id: item.id, alert_fired_at: null },
                data: { alert_fired_at: firedAt, alert_currency: fireCurrency },
              })
            : await this.prisma.watchlistItem.updateMany({
                where: { id: item.id, alert_fired_at: { not: null } },
                data: { alert_fired_at: null, alert_currency: null },
              });
      } catch {
        // A failed write re-fires (or re-arms) on the next load.
        continue;
      }
      // Lost the race: another load already changed this alert, so
      // this load reports nothing — not even a stale fired timestamp.
      if (written.count !== 1) continue;
      firedAtById.set(item.id, firedAt);
      if (decision === 'fire') {
        const quote = bySymbol.get(item.symbol);
        if (!quote) continue;
        fired.push({
          id: item.id,
          symbol: item.symbol,
          name: item.name,
          alertDirection: item.alert_direction as AlertDirection,
          alertPrice: Number(item.alert_price),
          price: quote.price,
          currency: quote.currency,
          firedAt: firedAt!.toISOString(),
        });
      }
    }
    return { fired, firedAtById };
  }

  /**
   * Alerts currently fired, for the notification centre: a cheap
   * database-only read — no quote fetching, no evaluation. The
   * dashboard reads this alongside the bills; evaluation itself
   * happens on the market-overview load.
   *
   * Bounded (B26): at most FIRED_ALERTS_LIMIT rows, and only alerts
   * fired within FIRED_ALERT_TTL_MS — a fired alert expires on its
   * own instead of sitting in the centre forever. The currency is the
   * one stored on the watchlist item when the alert fired; the cached
   * quote is only a fallback for alerts fired before that column
   * existed, and with neither it is null, never a guessed ₹.
   */
  async firedAlerts(userId: string) {
    const items = await this.prisma.watchlistItem.findMany({
      where: {
        user_id: userId,
        alert_direction: { not: null },
        alert_fired_at: {
          gte: new Date(Date.now() - FIRED_ALERT_TTL_MS),
        },
      },
      orderBy: [{ alert_fired_at: 'desc' }, { id: 'asc' }],
      take: FIRED_ALERTS_LIMIT,
    });
    // The target price needs its currency for display. Prefer the
    // currency stored on the item when the alert fired (B26); the
    // cached quote is only a fallback for alerts fired before that
    // column existed. With neither, the currency is unknown (null) —
    // a foreign symbol must not be displayed as ₹.
    const quotes = items.length
      ? await this.prisma.marketQuote.findMany({
          where: { symbol: { in: items.map((item) => item.symbol) } },
        })
      : [];
    const currencyBySymbol = new Map(
      quotes.map((quote) => [quote.symbol, quote.currency]),
    );
    return items.map((item) => ({
      id: item.id,
      symbol: item.symbol,
      name: item.name,
      alertDirection: item.alert_direction,
      alertPrice: item.alert_price == null ? null : Number(item.alert_price),
      currency:
        item.alert_currency ?? currencyBySymbol.get(item.symbol) ?? null,
      firedAt: item.alert_fired_at ? item.alert_fired_at.toISOString() : null,
    }));
  }

  /**
   * Dismiss a fired alert from the notification centre (B26). There is
   * no dismissed flag on the row — that needs a migration — so a
   * dismiss ages `alert_fired_at` past the expiry window: the alert
   * leaves the fired list and reads as unfired, but because the
   * timestamp stays non-null a still-crossed price does NOT re-fire it
   * on the next overview load. It re-arms normally when the price
   * moves back across the target.
   */
  async dismissAlert(userId: string, id: string) {
    const dismissedAt = new Date(Date.now() - FIRED_ALERT_TTL_MS - 1000);
    const result = await this.prisma.watchlistItem.updateMany({
      where: { id, user_id: userId, alert_fired_at: { not: null } },
      data: { alert_fired_at: dismissedAt },
    });
    if (!result.count) {
      throw new NotFoundException('This alert is no longer fired.');
    }
    return { dismissed: true };
  }

  /** The NIFTY 50 universe, for sector/breadth/screen/peers (items 36/37/53/61). */
  nifty50Symbols(): string[] {
    return [...NIFTY_50_SYMBOLS];
  }

  /**
   * Quotes in batches of 10 so a 50-symbol universe never fires 50 Yahoo
   * calls at once. The batches run with bounded parallelism (item 11):
   * at most BATCHED_QUOTES_CONCURRENCY batches in flight, so a cold
   * 50-symbol load finishes in ~2 rounds instead of 5 sequential ones
   * and fits inside the web forwarder's 15s window. Results merge in
   * batch order — the same quotes + unavailable, in the same order, as
   * the sequential version. Parallelism raises 429 pressure; the
   * provider's per-call backoff (item 10) absorbs it.
   */
  private async batchedQuotes(symbols: string[]) {
    const batches: string[][] = [];
    for (let i = 0; i < symbols.length; i += 10) {
      batches.push(symbols.slice(i, i + 10));
    }
    const results = await runBounded(
      batches,
      BATCHED_QUOTES_CONCURRENCY,
      (batch) => this.quotes(batch),
    );
    const quotes: ReturnType<typeof quoteResponse>[] = [];
    const unavailable: string[] = [];
    for (const batch of results) {
      quotes.push(...batch.quotes);
      unavailable.push(...batch.unavailable);
    }
    return { quotes, unavailable };
  }

  /** The curated economic calendar (item 42) — static, dated, sourced. */
  calendar() {
    return {
      events: ECONOMIC_CALENDAR,
      holidays: NSE_HOLIDAYS,
      source:
        'Curated from public calendars (RBI, MoSPI, US Federal Reserve, NSE). Events marked expected follow a conventional schedule, not a confirmed announcement.',
    };
  }

  /** NSE market-hours status for right now (item 41). */
  status() {
    return marketStatus();
  }

  /**
   * Market regime (audit item 14): the deterministic NIFTY 50
   * classification from market.regime.ts, computed from the 1-year
   * daily history — the same cached bars the charts draw, so the
   * regime can never disagree with the history endpoint. A failed
   * history load or too few bars reads `available: false`, never a
   * guessed regime and never a 503: the overview section shows its
   * honest empty state instead.
   */
  async regime(): Promise<
    RegimeClassification & { symbol: string; source: string }
  > {
    try {
      const data = await this.history('^NSEI', '1y');
      const closes = data.bars.map((bar) => bar.close);
      const lastBar = data.bars[data.bars.length - 1];
      return {
        symbol: '^NSEI',
        source: 'Yahoo Finance',
        ...classifyRegime(closes, lastBar ? lastBar.date : null),
      };
    } catch {
      // A failed history load is not "too few bars" — say so, so the
      // empty state names the real cause.
      return {
        symbol: '^NSEI',
        source: 'Yahoo Finance',
        ...classifyRegime([], null),
        reason: 'Market history could not be loaded.',
      };
    }
  }

  /**
   * Market Mood Index (5 Dec 2026): the deterministic 0–100
   * fear-and-greed read from market.mood.ts, computed from live
   * Yahoo data — NIFTY 50 momentum vs its 50-day average, NIFTY 50
   * breadth, the India VIX, and 52-week extremes from cached
   * history rows only (one Prisma query, no per-symbol fetch). The
   * computed document is cached for 15min (MarketMood, single
   * row); a failed rebuild serves the stale document, and with no
   * cache at all the honest unavailable response — never a guessed
   * score and never a 503, so the overview gauge shows its empty
   * state instead.
   */
  async mood(): Promise<MarketMoodResponse> {
    const cached = await this.prisma.marketMood.findUnique({
      where: { id: 'mood' },
    });
    if (cached && Date.now() - cached.fetched_at.getTime() < MOOD_TTL_MS) {
      return cached.data as unknown as MarketMoodResponse;
    }
    try {
      const response = await this.computeMoodFresh();
      const document = JSON.parse(JSON.stringify(response)) as never;
      await this.prisma.marketMood
        .upsert({
          where: { id: 'mood' },
          update: { data: document, fetched_at: new Date() },
          create: { id: 'mood', data: document, fetched_at: new Date() },
        })
        .catch(() => undefined);
      return response;
    } catch {
      if (cached) {
        return {
          ...(cached.data as unknown as MarketMoodResponse),
          stale: true,
        };
      }
      return {
        ...computeMood({
          niftyCloses: [],
          advancing: 0,
          declining: 0,
          vix: null,
          nearHigh: 0,
          nearLow: 0,
        }),
        reason: 'Market mood could not be computed.',
        source: 'Yahoo Finance',
        fetchedAt: new Date().toISOString(),
        stale: false,
      };
    }
  }

  private async computeMoodFresh(): Promise<MarketMoodResponse> {
    // Each input gathers independently and fails to "unavailable" —
    // a dead VIX quote or thin history cache never aborts the rest.
    let niftyCloses: number[] = [];
    let asOf: string | null = null;
    try {
      const data = await this.history('^NSEI', '1y');
      niftyCloses = data.bars.map((bar) => bar.close);
      const lastBar = data.bars[data.bars.length - 1];
      asOf = lastBar ? lastBar.date : null;
    } catch {
      niftyCloses = [];
    }
    let advancing = 0;
    let declining = 0;
    try {
      const { quotes } = await this.batchedQuotes([...NIFTY_50_SYMBOLS]);
      for (const quote of quotes) {
        if (quote.changePercent === null || quote.changePercent === undefined)
          continue;
        if (quote.changePercent > 0) advancing += 1;
        else if (quote.changePercent < 0) declining += 1;
      }
    } catch {
      advancing = 0;
      declining = 0;
    }
    let vix: number | null = null;
    try {
      vix = (await this.quote('^INDIAVIX')).price;
    } catch {
      vix = null;
    }
    // 52-week extremes from cached history rows only — the same
    // pattern as the sector trend (no per-constituent fetch). A
    // symbol counts only with at least 200 cached bars; thin cache
    // reads unavailable, never a guessed extreme.
    let nearHigh = 0;
    let nearLow = 0;
    try {
      const from = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
      const rows = await this.prisma.marketHistory.findMany({
        where: { symbol: { in: [...NIFTY_50_SYMBOLS] }, date: { gte: from } },
        orderBy: [{ symbol: 'asc' }, { date: 'asc' }],
      });
      const closesBySymbol = new Map<string, number[]>();
      for (const row of rows) {
        const closes = closesBySymbol.get(row.symbol) ?? [];
        closes.push(Number(row.close));
        closesBySymbol.set(row.symbol, closes);
      }
      for (const closes of closesBySymbol.values()) {
        if (closes.length < MOOD_MIN_BARS_EXTREMES) continue;
        const last = closes[closes.length - 1]!;
        const high = Math.max(...closes);
        const low = Math.min(...closes);
        if (last >= high * (1 - MOOD_EXTREMES_WINDOW_PCT / 100)) nearHigh += 1;
        if (last <= low * (1 + MOOD_EXTREMES_WINDOW_PCT / 100)) nearLow += 1;
      }
    } catch {
      nearHigh = 0;
      nearLow = 0;
    }
    return {
      ...computeMood({
        niftyCloses,
        advancing,
        declining,
        vix,
        nearHigh,
        nearLow,
        asOf,
      }),
      source: 'Yahoo Finance',
      fetchedAt: new Date().toISOString(),
      stale: false,
    };
  }

  /**
   * On-demand alert evaluation (item 52): the same crossing logic the
   * overview runs on load, callable from the alerts page. There is no
   * background scheduler — a real scheduler is the follow-up; until
   * then alerts are evaluated on overview loads and on this endpoint.
   */
  async evaluateAlerts(userId: string) {
    const items = await this.prisma.watchlistItem.findMany({
      where: { user_id: userId },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    const { quotes } = await this.batchedQuotes(
      items.map((item) => item.symbol),
    );
    const bySymbol = new Map(quotes.map((quote) => [quote.symbol, quote]));
    const { fired } = await this.evaluatePriceAlerts(items, bySymbol);
    return {
      fired,
      evaluatedAt: new Date().toISOString(),
      note: 'Alerts are evaluated on demand here and on every market overview load. A scheduled check is available via POST /api/market/alerts/evaluate-all, protected by the ALERTS_CRON_SECRET — point an external cron trigger at it and alerts fire on schedule; until one is configured, an alert can only fire while the app checks prices.',
    };
  }

  /**
   * Cron-callable evaluation for ALL users with alerts set (item 12).
   * There is no in-process scheduler on the Render free tier — an
   * external trigger (cron-job.org, a Render cron job, or curl) calls
   * POST /api/market/alerts/evaluate-all, which runs this. Each user
   * is evaluated through the same evaluateAlerts() path as the
   * overview load, so the firing rules are identical. A failure for
   * one user (bad row, down database) is recorded and skipped — it
   * never aborts the other users' evaluations.
   */
  async evaluateAlertsForAll() {
    const rows = await this.prisma.watchlistItem.findMany({
      where: { alert_direction: { not: null }, alert_price: { not: null } },
      select: { user_id: true },
    });
    const userIds = [...new Set(rows.map((row) => row.user_id))];
    const fired: {
      userId: string;
      id: string;
      symbol: string;
      name: string | null;
      alertDirection: AlertDirection;
      alertPrice: number;
      price: number;
      currency: string;
      firedAt: string;
    }[] = [];
    const perUser: { userId: string; fired: number }[] = [];
    let usersEvaluated = 0;
    let usersFailed = 0;
    for (const userId of userIds) {
      try {
        const result = await this.evaluateAlerts(userId);
        usersEvaluated += 1;
        perUser.push({ userId, fired: result.fired.length });
        for (const alert of result.fired) {
          fired.push({ userId, ...alert });
        }
      } catch {
        usersFailed += 1;
      }
    }
    return {
      evaluatedAt: new Date().toISOString(),
      usersWithAlerts: userIds.length,
      usersEvaluated,
      usersFailed,
      firedCount: fired.length,
      fired,
      perUser,
    };
  }

  /**
   * Backend screener over the NIFTY 50 universe plus the user's holdings
   * and watchlist (item 53). A stock with a missing metric cannot pass a
   * filter that constrains it. Profiles (P/E, market cap, dividend yield,
   * 52-week range) are fetched only for symbols that pass the
   * quote/history filters, in batches of 5, so an unfiltered screen does
   * not fire 50 quoteSummary calls.
   */
  /**
   * Backend screener (item 53 + Groww gap audit G3). Universes:
   * - omitted (today's default): NIFTY 50 + holdings + watchlist.
   * - 'mine': holdings + watchlist only.
   * - 'nifty50': the static NIFTY 50 list; `index: 'NIFTY 50'` is the
   *   same list. `index` also selects NIFTY 100 / SENSEX / NIFTY Bank
   *   from the curated lists in nifty50.ts, and `universe: 'nifty100'`
   *   selects the NIFTY 100 directly.
   * - 'all': top 500 NSE stocks by market cap from the Yahoo screener,
   *   hard-capped at 500. On ANY screener error it fails open to the
   *   NIFTY 50 universe and reports `failedOpen: true`.
   *
   * Stages, cheapest first, so a 500-symbol universe never fires 500
   * quote calls: screener/quote fields filter first (price, market
   * cap, volume, P/E, dividend yield, 52-week position), then — for
   * 'all' — only the top 100 by market cap are evaluated for history
   * (RSI/SMA/1-month/trend) and profiles (ROE, debt/equity, PEG).
   * Profiles stay batched ×5 for survivors, quotes ×10. A stock with
   * a missing metric cannot pass a filter that constrains it — at the
   * final stage; an earlier stage only applies a filter when the value
   * is already known, and defers it otherwise.
   */
  async screen(userId: string, input: unknown) {
    const filters = validateScreenFilters(input);
    const holdings = await this.prisma.userHolding.findMany({
      where: { user_id: userId },
      select: { symbol: true },
    });
    const watchlist = await this.prisma.watchlistItem.findMany({
      where: { user_id: userId },
      select: { symbol: true },
    });
    const mineSymbols = [
      ...new Set([
        ...holdings.map((h) => h.symbol),
        ...watchlist.map((w) => w.symbol),
      ]),
    ];

    // Resolve the universe. `index` selects a curated index list and
    // wins over `universe` when both are given. All four index lists
    // live in nifty50.ts (NIFTY 100 is the 50 + Next 50 union, 98
    // unique symbols — WIPRO and BPCL sit in both source lists).
    const indexLists = {
      'NIFTY 50': {
        symbols: [...NIFTY_50_SYMBOLS],
        label: NIFTY_50_UNIVERSE_LABEL,
        kind: 'nifty50' as const,
      },
      'NIFTY 100': {
        symbols: [...NIFTY_100_SYMBOLS],
        label: NIFTY_100_UNIVERSE_LABEL,
        kind: 'nifty100' as const,
      },
      SENSEX: {
        symbols: [...SENSEX_SYMBOLS],
        label: SENSEX_UNIVERSE_LABEL,
        kind: 'sensex' as const,
      },
      'NIFTY Bank': {
        symbols: [...NIFTY_BANK_SYMBOLS],
        label: NIFTY_BANK_UNIVERSE_LABEL,
        kind: 'niftybank' as const,
      },
    };
    let universeKind:
      'nifty50' | 'nifty100' | 'sensex' | 'niftybank' | 'all' | 'mine' = 'mine';
    let universeLabel = 'NIFTY 50 + your holdings & watchlist';
    let universe: string[] = [
      ...new Set([...NIFTY_50_SYMBOLS, ...mineSymbols]),
    ];
    let failedOpen = false;
    let screenerQuotes: MarketScreenerQuote[] | null = null;
    if (filters.index) {
      const selected = indexLists[filters.index];
      universeKind = selected.kind;
      universe = selected.symbols;
      universeLabel = selected.label;
    } else if (filters.universe === 'nifty50') {
      universeKind = 'nifty50';
      universe = [...NIFTY_50_SYMBOLS];
      universeLabel = NIFTY_50_UNIVERSE_LABEL;
    } else if (filters.universe === 'nifty100') {
      universeKind = 'nifty100';
      universe = [...NIFTY_100_SYMBOLS];
      universeLabel = NIFTY_100_UNIVERSE_LABEL;
    } else if (filters.universe === 'mine') {
      universeKind = 'mine';
      universe = mineSymbols;
      universeLabel = 'Your holdings & watchlist';
    } else if (filters.universe === 'all') {
      universeKind = 'all';
      try {
        screenerQuotes =
          await this.provider.topIndianByMarketCap(ALL_UNIVERSE_SIZE);
        universe = screenerQuotes.map((q) => q.symbol);
        universeLabel = 'Top 500 NSE stocks by market cap (Yahoo screener)';
      } catch {
        // Fail open: the NIFTY 50 universe is static and always
        // available, so a dead screener degrades the screen instead
        // of failing it.
        failedOpen = true;
        universeKind = 'nifty50';
        universe = [...NIFTY_50_SYMBOLS];
        universeLabel = NIFTY_50_UNIVERSE_LABEL;
      }
    }

    type Candidate = {
      symbol: string;
      name: string | null;
      price: number | null;
      changePercent: number | null;
      sector: string | null;
      currency: string;
      stale: boolean;
      fetchedAt: string | null;
      rsi14: number | null;
      sma20: number | null;
      sma50: number | null;
      change1moPercent: number | null;
      volume: number | null;
      marketCap: number | null;
      trailingPE: number | null;
      dividendYield: number | null;
      fiftyTwoWeekHigh: number | null;
      fiftyTwoWeekLow: number | null;
      returnOnEquity: number | null;
      debtToEquity: number | null;
      pegRatio: number | null;
    };
    const baseCandidate = (
      partial: Omit<
        Candidate,
        | 'rsi14'
        | 'sma20'
        | 'sma50'
        | 'change1moPercent'
        | 'returnOnEquity'
        | 'debtToEquity'
        | 'pegRatio'
      >,
    ): Candidate => ({
      ...partial,
      rsi14: null,
      sma20: null,
      sma50: null,
      change1moPercent: null,
      returnOnEquity: null,
      debtToEquity: null,
      pegRatio: null,
    });

    let unavailable: string[] = [];
    let candidates: Candidate[];
    if (screenerQuotes) {
      // The 'all' universe arrives pre-priced from the screener — no
      // quote calls for the 500, and no per-symbol failures to report.
      candidates = screenerQuotes.map((q) =>
        baseCandidate({
          symbol: q.symbol,
          name: null,
          price: q.price,
          changePercent: q.changePercent ?? null,
          sector: NIFTY_50_SECTORS[q.symbol] ?? null,
          currency: q.currency,
          stale: false,
          fetchedAt: new Date().toISOString(),
          volume: q.volume ?? null,
          marketCap: q.marketCap ?? null,
          trailingPE: q.trailingPE ?? null,
          dividendYield: q.dividendYield ?? null,
          fiftyTwoWeekHigh: q.fiftyTwoWeekHigh ?? null,
          fiftyTwoWeekLow: q.fiftyTwoWeekLow ?? null,
        }),
      );
    } else {
      const { quotes, unavailable: missing } =
        await this.batchedQuotes(universe);
      unavailable = missing;
      candidates = quotes.map((q) =>
        baseCandidate({
          symbol: q.symbol,
          name: q.name,
          price: q.price,
          changePercent: q.changePercent,
          sector: NIFTY_50_SECTORS[q.symbol] ?? q.sector ?? null,
          currency: q.currency,
          stale: q.stale,
          fetchedAt: q.fetchedAt,
          volume: q.volume ?? null,
          marketCap: q.marketCap ?? null,
          trailingPE: null,
          dividendYield: null,
          fiftyTwoWeekHigh: null,
          fiftyTwoWeekLow: null,
        }),
      );
    }

    // A missing metric cannot pass a filter that constrains it — at
    // the final stage. Before that, a filter only applies when the
    // value is already known (cheap stage); otherwise it is deferred
    // to the profile stage instead of dropping the candidate early.
    const check = (value: number | null, min?: number, max?: number) => {
      if (min !== undefined && (value === null || value < min)) return false;
      if (max !== undefined && (value === null || value > max)) return false;
      return true;
    };
    const checkIfKnown = (value: number | null, min?: number, max?: number) => {
      if (min === undefined && max === undefined) return true;
      if (value === null) return true;
      return check(value, min, max);
    };
    const marketCapCr = (value: number | null) =>
      value === null ? null : value / 1e7;
    const fiftyTwoWeekPosition = (c: Candidate) =>
      c.fiftyTwoWeekHigh !== null &&
      c.fiftyTwoWeekLow !== null &&
      c.price !== null &&
      c.fiftyTwoWeekHigh > c.fiftyTwoWeekLow
        ? (c.price - c.fiftyTwoWeekLow) /
          (c.fiftyTwoWeekHigh - c.fiftyTwoWeekLow)
        : null;

    // Cheap stage: fields already known per candidate (screener fields
    // for 'all'; quote fields for the static universes).
    const passesCheapFilters = (c: Candidate) => {
      if (!checkIfKnown(c.price, filters.minPrice, filters.maxPrice)) {
        return false;
      }
      if (
        !checkIfKnown(
          marketCapCr(c.marketCap),
          filters.minMarketCapCr,
          filters.maxMarketCapCr,
        )
      ) {
        return false;
      }
      if (!checkIfKnown(c.volume, filters.volumeMin, undefined)) return false;
      if (!checkIfKnown(c.trailingPE, filters.minPe, filters.maxPe)) {
        return false;
      }
      if (
        !checkIfKnown(
          c.dividendYield === null ? null : c.dividendYield * 100,
          filters.minDividendYield,
          filters.maxDividendYield,
        )
      ) {
        return false;
      }
      if (
        !checkIfKnown(
          fiftyTwoWeekPosition(c),
          filters.week52PositionMin,
          filters.week52PositionMax,
        )
      ) {
        return false;
      }
      if (filters.sectors && filters.sectors.length > 0) {
        if (!c.sector || !filters.sectors.includes(c.sector)) return false;
      }
      return true;
    };
    let pool = candidates.filter(passesCheapFilters);

    // 'all' evaluation cap: only the top N by market cap go on to
    // history + profile calls. Unfiltered, the top 50 by market cap
    // are the answer anyway, so the cap never changes that result.
    let capped = false;
    if (universeKind === 'all' && pool.length > ALL_UNIVERSE_EVALUATION_CAP) {
      pool = [...pool]
        .sort((a, b) => (b.marketCap ?? -1) - (a.marketCap ?? -1))
        .slice(0, ALL_UNIVERSE_EVALUATION_CAP);
      capped = true;
    }
    const evaluatedCount = pool.length;

    // 3 months of closes per evaluated symbol, for RSI/SMA/1-month
    // change (cached 24h in the DB, so repeat screens are cheap).
    const histories = new Map<
      string,
      Awaited<ReturnType<typeof this.history>>
    >();
    for (let i = 0; i < pool.length; i += 10) {
      const settled = await Promise.allSettled(
        pool.slice(i, i + 10).map((q) => this.history(q.symbol, '3mo')),
      );
      settled.forEach((result, j) => {
        if (result.status === 'fulfilled')
          histories.set(pool[i + j]!.symbol, result.value);
      });
    }
    const withHistory: Candidate[] = pool.map((c) => {
      const history = histories.get(c.symbol);
      const closes = history?.bars.map((b) => b.close) ?? [];
      const rsiSeries = history?.indicators.rsi14 ?? [];
      const sma20Series = history?.indicators.sma20 ?? [];
      const sma50Series = history?.indicators.sma50 ?? [];
      const last = (series: (number | null)[]) =>
        series.length ? series[series.length - 1]! : null;
      const monthAgo = closes.length > 21 ? closes[closes.length - 22]! : null;
      return {
        ...c,
        rsi14: last(rsiSeries),
        sma20: last(sma20Series),
        sma50: last(sma50Series),
        change1moPercent:
          c.price !== null && monthAgo !== null && monthAgo !== 0
            ? round2(((c.price - monthAgo) / monthAgo) * 100)
            : null,
      };
    });
    const passesHistoryFilters = (c: Candidate) => {
      if (!check(c.rsi14, filters.minRsi, filters.maxRsi)) return false;
      if (
        !check(c.change1moPercent, filters.minChange1mo, filters.maxChange1mo)
      )
        return false;
      if (filters.trend) {
        const { trend } = filters;
        if (
          trend === 'above-sma20' &&
          !(c.price !== null && c.sma20 !== null && c.price > c.sma20)
        )
          return false;
        if (
          trend === 'below-sma20' &&
          !(c.price !== null && c.sma20 !== null && c.price < c.sma20)
        )
          return false;
        if (
          trend === 'above-sma50' &&
          !(c.price !== null && c.sma50 !== null && c.price > c.sma50)
        )
          return false;
        if (
          trend === 'below-sma50' &&
          !(c.price !== null && c.sma50 !== null && c.price < c.sma50)
        )
          return false;
        if (
          trend === 'golden-cross' &&
          !(c.sma20 !== null && c.sma50 !== null && c.sma20 > c.sma50)
        )
          return false;
        if (
          trend === 'death-cross' &&
          !(c.sma20 !== null && c.sma50 !== null && c.sma20 < c.sma50)
        )
          return false;
      }
      return true;
    };
    const preFiltered = withHistory.filter(passesHistoryFilters);

    // Profiles only for the survivors, in batches of 5. A screener
    // value wins when present — it was fetched in this request, while
    // the profile goes through the quote cache; the profile fills the
    // gaps (the static universes have no screener values at all).
    const enriched: Candidate[] = [];
    for (let i = 0; i < preFiltered.length; i += 5) {
      const settled = await Promise.allSettled(
        preFiltered.slice(i, i + 5).map((c) => this.profile(c.symbol)),
      );
      settled.forEach((result, j) => {
        const c = preFiltered[i + j]!;
        const f =
          result.status === 'fulfilled' && result.value.fundamentals
            ? result.value.fundamentals
            : null;
        enriched.push({
          ...c,
          sector: f?.sector ?? c.sector,
          marketCap: c.marketCap ?? f?.marketCap ?? null,
          trailingPE: c.trailingPE ?? f?.trailingPE ?? null,
          dividendYield: c.dividendYield ?? f?.dividendYield ?? null,
          fiftyTwoWeekHigh: c.fiftyTwoWeekHigh ?? f?.fiftyTwoWeekHigh ?? null,
          fiftyTwoWeekLow: c.fiftyTwoWeekLow ?? f?.fiftyTwoWeekLow ?? null,
          // Screener ROE is percent (the frontend compares roeMin as
          // percent and renders `ROE 18.0%`); profile fundamentals
          // stay fractions everywhere else, so convert here only.
          returnOnEquity:
            f?.returnOnEquity != null ? round2(f.returnOnEquity * 100) : null,
          debtToEquity: f?.debtToEquity ?? null,
          pegRatio: f?.pegRatio ?? null,
        });
      });
    }
    const matches = enriched
      .filter(
        (c) =>
          check(
            marketCapCr(c.marketCap),
            filters.minMarketCapCr,
            filters.maxMarketCapCr,
          ) &&
          check(c.trailingPE, filters.minPe, filters.maxPe) &&
          check(
            c.dividendYield === null ? null : c.dividendYield * 100,
            filters.minDividendYield,
            filters.maxDividendYield,
          ) &&
          // G3 profile filters: ROE (min, percent), debt/equity (max),
          // PEG (max), 52-week position (min/max — the request carries
          // percent 0–100, validation converts to a 0–1 fraction).
          check(c.returnOnEquity, filters.roeMin, undefined) &&
          check(c.debtToEquity, undefined, filters.debtEquityMax) &&
          check(c.pegRatio, undefined, filters.pegMax) &&
          check(
            fiftyTwoWeekPosition(c),
            filters.week52PositionMin,
            filters.week52PositionMax,
          ),
      )
      .sort((a, b) => (b.marketCap ?? -1) - (a.marketCap ?? -1))
      .slice(0, filters.limit ?? 50)
      .map((c) => ({
        symbol: c.symbol,
        name: c.name,
        fiftyTwoWeekHigh: c.fiftyTwoWeekHigh,
        fiftyTwoWeekLow: c.fiftyTwoWeekLow,
        fiftyTwoWeekPosition: fiftyTwoWeekPosition(c),
        currency: c.currency,
        fetchedAt: c.fetchedAt,
        price: c.price,
        changePercent: c.changePercent,
        marketCap: c.marketCap,
        trailingPE: c.trailingPE,
        sector: c.sector,
        rsi14: c.rsi14,
        sma20: c.sma20,
        sma50: c.sma50,
        change1moPercent: c.change1moPercent,
        volume: c.volume,
        returnOnEquity: c.returnOnEquity,
        debtToEquity: c.debtToEquity,
        pegRatio: c.pegRatio,
        stale: c.stale,
      }));
    return {
      filters,
      universe,
      universeLabel,
      universeKind,
      universeSize: universe.length,
      failedOpen,
      evaluatedCount,
      ...(failedOpen
        ? {
            note: 'Yahoo screener failed — fell back to the NIFTY 50 universe.',
          }
        : capped
          ? {
              note: `History and profile checks ran on the top ${ALL_UNIVERSE_EVALUATION_CAP} by market cap; lower-cap matches may exist.`,
            }
          : {}),
      matches,
      unavailable,
      evaluatedAt: new Date().toISOString(),
    };
  }

  /**
   * Same-sector peers for a stock (item 61), over the NIFTY 50 universe.
   * The current stock is highlighted by the frontend; peers carry P/E,
   * ROE, dividend yield, 1-year return and market cap.
   */
  async peers(symbolInput: string) {
    const symbol = normalizeSymbol(symbolInput);
    const currentProfile = await this.profile(symbol);
    const sector =
      currentProfile.fundamentals?.sector ?? NIFTY_50_SECTORS[symbol] ?? null;
    const peerSymbols = NIFTY_50_SYMBOLS.filter(
      (s) => s !== symbol && NIFTY_50_SECTORS[s] === sector,
    );
    const peer = async (peerSymbol: string) => {
      try {
        const [profile, history] = await Promise.all([
          this.profile(peerSymbol),
          this.history(peerSymbol, '1y').catch(() => null),
        ]);
        const closes = history?.bars.map((b) => b.close) ?? [];
        const first = closes.length ? closes[0]! : null;
        const last = closes.length ? closes[closes.length - 1]! : null;
        const f = profile.fundamentals;
        return {
          symbol: peerSymbol,
          name: profile.name,
          price: profile.price,
          changePercent: profile.changePercent,
          marketCap: f?.marketCap ?? null,
          trailingPE: f?.trailingPE ?? null,
          returnOnEquity: f?.returnOnEquity ?? null,
          dividendYield: f?.dividendYield ?? null,
          // G9 peer depth (Groww gap audit, Phase 3): P/B and the
          // 52-week range per peer — already in profile.fundamentals,
          // they just were not carried into the peer rows.
          priceToBook: f?.priceToBook ?? null,
          fiftyTwoWeekHigh: f?.fiftyTwoWeekHigh ?? null,
          fiftyTwoWeekLow: f?.fiftyTwoWeekLow ?? null,
          change1yPercent:
            first !== null && last !== null && first !== 0
              ? round2(((last - first) / first) * 100)
              : null,
        };
      } catch {
        return null;
      }
    };
    const peerRows: NonNullable<Awaited<ReturnType<typeof peer>>>[] = [];
    for (let i = 0; i < peerSymbols.length; i += 5) {
      const settled = await Promise.allSettled(
        peerSymbols.slice(i, i + 5).map(peer),
      );
      for (const result of settled) {
        if (result.status === 'fulfilled' && result.value)
          peerRows.push(result.value);
      }
    }
    const currentHistory = await this.history(symbol, '1y').catch(() => null);
    const currentCloses = currentHistory?.bars.map((b) => b.close) ?? [];
    const cFirst = currentCloses.length ? currentCloses[0]! : null;
    const cLast = currentCloses.length
      ? currentCloses[currentCloses.length - 1]!
      : null;
    const cf = currentProfile.fundamentals;
    return {
      symbol,
      sector,
      sectorSource: 'NIFTY 50 sector map (curated, Nov 2026)',
      asOf: new Date().toISOString(),
      current: {
        symbol,
        name: currentProfile.name,
        price: currentProfile.price,
        changePercent: currentProfile.changePercent,
        marketCap: cf?.marketCap ?? null,
        trailingPE: cf?.trailingPE ?? null,
        returnOnEquity: cf?.returnOnEquity ?? null,
        dividendYield: cf?.dividendYield ?? null,
        // G9 peer depth: same three fields on the "This stock" row.
        priceToBook: cf?.priceToBook ?? null,
        fiftyTwoWeekHigh: cf?.fiftyTwoWeekHigh ?? null,
        fiftyTwoWeekLow: cf?.fiftyTwoWeekLow ?? null,
        change1yPercent:
          cFirst !== null && cLast !== null && cFirst !== 0
            ? round2(((cLast - cFirst) / cFirst) * 100)
            : null,
      },
      peers: peerRows,
    };
  }

  async overview(userId: string) {
    const items = await this.prisma.watchlistItem.findMany({
      where: { user_id: userId },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    const { quotes, unavailable } = await this.quotes([
      ...overviewIndices,
      ...items.map((item) => item.symbol),
    ]);
    const bySymbol = new Map(quotes.map((quote) => [quote.symbol, quote]));
    const { fired, firedAtById } = await this.evaluatePriceAlerts(
      items,
      bySymbol,
    );
    // NIFTY 50 universe (items 36/37): batched quotes, cached 15 min.
    const universeResult = await this.batchedQuotes([...NIFTY_50_SYMBOLS]);
    const universeQuotes = universeResult.quotes;
    const priced = universeQuotes.filter((q) => q.changePercent !== null);
    const advancing = priced.filter((q) => q.changePercent! > 0).length;
    const declining = priced.filter((q) => q.changePercent! < 0).length;
    const unchanged = priced.length - advancing - declining;
    const sectorMap = new Map<
      string,
      {
        sector: string;
        count: number;
        advancing: number;
        declining: number;
        unchanged: number;
        changes: number[];
      }
    >();
    for (const q of universeQuotes) {
      const sector = NIFTY_50_SECTORS[q.symbol] ?? q.sector ?? 'Unknown';
      const entry = sectorMap.get(sector) ?? {
        sector,
        count: 0,
        advancing: 0,
        declining: 0,
        unchanged: 0,
        changes: [],
      };
      entry.count += 1;
      if (q.changePercent !== null) {
        entry.changes.push(q.changePercent);
        if (q.changePercent > 0) entry.advancing += 1;
        else if (q.changePercent < 0) entry.declining += 1;
        else entry.unchanged += 1;
      }
      sectorMap.set(sector, entry);
    }
    const sectors = [...sectorMap.values()]
      .map((entry) => ({
        sector: entry.sector,
        count: entry.count,
        advancing: entry.advancing,
        declining: entry.declining,
        unchanged: entry.unchanged,
        avgChangePercent:
          entry.changes.length === 0
            ? null
            : round2(
                entry.changes.reduce((sum, v) => sum + v, 0) /
                  entry.changes.length,
              ),
      }))
      .sort((a, b) => b.count - a.count);
    let fx: ReturnType<typeof quoteResponse> | null = null;
    try {
      fx = await this.quote('USDINR=X');
    } catch {
      fx = null;
    }
    return {
      indices: overviewIndices.map((symbol) => ({
        ...(bySymbol.get(symbol) ?? {
          symbol,
          name: indexNames[symbol],
          price: null,
          previousClose: null,
          change: null,
          changePercent: null,
          currency: '',
          sector: null,
          fetchedAt: null,
          // No price at all: this is a failed fetch, not a fresh
          // zero — a consumer reading the index alone must be able to
          // tell (B29). `available: false` says it outright.
          stale: true,
          available: false,
        }),
        name: bySymbol.get(symbol)?.name ?? indexNames[symbol],
      })),
      watchlist: items.map((item) => ({
        id: item.id,
        symbol: item.symbol,
        name: item.name,
        note: item.note ?? null,
        alertDirection: item.alert_direction ?? null,
        alertPrice: item.alert_price == null ? null : Number(item.alert_price),
        // The post-evaluation state: a just-fired alert already shows
        // its fired time; a just-re-armed one already shows null. An
        // untouched alert shows its stored time — unless it expired
        // (or was dismissed), in which case it reads as unfired.
        alertFiredAt: firedAtById.has(item.id)
          ? (firedAtById.get(item.id)?.toISOString() ?? null)
          : !isFiredAlertExpired(item.alert_fired_at)
            ? (item.alert_fired_at?.toISOString() ?? null)
            : null,
        quote: bySymbol.get(item.symbol) ?? null,
      })),
      // Alerts that fired on THIS load — the in-app notification.
      alerts: fired,
      unavailable: [
        ...new Set([...unavailable, ...universeResult.unavailable]),
      ],
      // NIFTY 50 universe aggregates (items 36/37/40/41).
      universe: universeQuotes,
      universeLabel: NIFTY_50_UNIVERSE_LABEL,
      universeSize: NIFTY_50_SYMBOLS.length,
      sectors,
      breadth: {
        advancing,
        declining,
        unchanged,
        priced: priced.length,
        total: NIFTY_50_SYMBOLS.length,
        advanceDeclineRatio:
          declining === 0 ? null : round2(advancing / declining),
      },
      fx,
      marketStatus: marketStatus(),
    };
  }
}
