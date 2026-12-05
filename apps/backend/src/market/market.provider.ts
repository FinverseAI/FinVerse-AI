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
  // G5/G6 dividends + earnings calendar (Groww gap audit, Phase 3):
  // calendar events from the calendarEvents module, last-dividend
  // facts from defaultKeyStatistics, dividend rate from
  // summaryDetail. Dates are ISO YYYY-MM-DD strings; absent stays
  // undefined and surfaces as null, never zero. `dividendHistory` is
  // null: the chart call the provider already makes carries no
  // dividend events unless `events=div` is passed, and profile()
  // never fetches history — wiring it would be a second Yahoo call
  // for this field alone, so the frontend renders last-dividend-only.
  earningsDate?: string[];
  earningsDateIsEstimate: boolean;
  exDividendDate?: string;
  dividendDate?: string;
  lastDividendDate?: string;
  lastDividendValue?: number;
  dividendRate?: number;
  dividendHistory: { date: string; value: number }[] | null;
  // G7 day stats (Groww gap audit, Phase 3): open / day high / low /
  // previous close / bid / ask / average volume from summaryDetail,
  // 10-day and 3-month average volume from price. All already in the
  // requested modules — zero new calls. Absent stays undefined.
  dayOpen?: number;
  dayHigh?: number;
  dayLow?: number;
  prevClose?: number;
  bid?: number;
  ask?: number;
  averageVolume?: number;
  averageVolume10Day?: number;
  averageVolume3Month?: number;
  // G23/G16 insider feed + shareholding (Groww gap audit, Phase 4):
  // insiderTransactions / netSharePurchaseActivity /
  // majorHoldersBreakdown are US SEC-based Yahoo aggregates — thin or
  // absent for .NS. insiderFeed is [] when the module is absent (never
  // null); insiderSentiment and shareholding are null when their
  // modules are absent. These are NEVER Indian promoter/FII/DII
  // figures — that detail is not in Yahoo (see the audit's
  // "Blocked on data"). Fractions, not percents (0.05 = 5%).
  insiderFeed: InsiderTransaction[];
  insiderSentiment: InsiderSentiment | null;
  shareholding: Shareholding | null;
}

/** One insider trade from the Yahoo insiderTransactions module. */
export interface InsiderTransaction {
  /** ISO YYYY-MM-DD of the trade. */
  date: string;
  insider: string;
  relation: string | null;
  transactionType: 'buy' | 'sell';
  shares: number;
  /** Trade value in the listing currency; null when Yahoo omits it. */
  value: number | null;
}

/** Net insider buying over the module's window (US SEC-based). */
export interface InsiderSentiment {
  buys: number;
  sells: number;
  net: number;
}

/**
 * Yahoo aggregate holders (US-style): insider / institution /
 * public percentages. `publicPct` is 1 − insiders − institutions
 * when both are present and their sum is ≤ 1, else null — it is a
 * residual, not a reported figure.
 */
export interface Shareholding {
  insidersPct: number | null;
  institutionsPct: number | null;
  publicPct: number | null;
  source: 'yahoo-aggregates';
}

/** One trailing-P/E point: the P/E at a fiscal quarter end. */
export interface ValuationPoint {
  /** ISO YYYY-MM-DD of the fiscal quarter end. */
  date: string;
  pe: number;
}

/**
 * Valuation history (Groww gap audit G22). There is NO trailing-P/E
 * series in fundamentalsTimeSeries — the points are DERIVED from real
 * Yahoo data: the close on (or nearest trading day before) each
 * fiscal quarter end divided by the trailing-twelve-month diluted EPS
 * from the quarterly financials series (four complete quarters, TTM
 * EPS > 0 only). `currentPe` is the latest close divided by the
 * latest TTM EPS. A symbol with no usable EPS series comes back with
 * empty points and null medians — never a fabricated series.
 */
export interface MarketValuationData {
  symbol: string;
  points: ValuationPoint[];
  medianPe: number | null;
  currentPe: number | null;
  currentPeAsOf: string | null;
}

/** One day-movers list, from a Yahoo predefined screener. */
export interface MarketMoversData {
  gainers: MarketScreenerQuote[];
  losers: MarketScreenerQuote[];
  mostActive: MarketScreenerQuote[];
  /** Trending symbols for region IN — symbols only, no prices. */
  trending: string[];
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

/**
 * One results period from the Yahoo `earnings` module (Groww gap audit
 * G2/G14). All numeric fields are optional: a missing value stays
 * undefined and surfaces as absent, never as zero. Margins are
 * fractions (0.41 = 41%); surprise and YoY figures are percents
 * (1.09 = +1.09%). `periodEnd` is internal (sorting / as-of) and is
 * stripped from the HTTP response.
 */
export interface FinancialsPeriod {
  /** Calendar quarter ("2026-Q3") or fiscal year ("FY26"). */
  period: string;
  /** "Q2 FY27" (from Yahoo's fiscal quarter) or "FY26". */
  label: string;
  periodEnd?: string;
  revenue?: number;
  netProfit?: number;
  operatingMargin?: number;
  netMargin?: number;
  /** EPS actual for the quarter (annual: diluted EPS from FTS). */
  eps?: number;
  epsActual?: number;
  epsEstimate?: number;
  surprisePct?: number;
  yoyRevenuePct?: number;
  yoyProfitPct?: number;
}

/** One balance-sheet period from fundamentalsTimeSeries (G2). */
export interface BalanceSheetPeriod {
  period: string;
  label: string;
  periodEnd?: string;
  totalAssets?: number;
  totalLiabilities?: number;
  totalDebt?: number;
  cashAndEquivalents?: number;
  stockholdersEquity?: number;
}

/** One cash-flow period from fundamentalsTimeSeries (G2). */
export interface CashFlowPeriod {
  period: string;
  label: string;
  periodEnd?: string;
  operatingCashFlow?: number;
  freeCashFlow?: number;
  /** Yahoo reports capex as a negative outflow; kept raw. */
  capitalExpenditure?: number;
}

/**
 * Financials for a symbol: quarterly/annual P&L from the `earnings`
 * module, plus balance-sheet / cash-flow series from
 * fundamentalsTimeSeries — present ONLY when that series' coverage is
 * adequate (see hasAdequateSeries). A symbol with no earnings data at
 * all comes back with empty quarterly/annual arrays; the service maps
 * that to `unavailable: true`.
 */
export interface MarketFinancialsData {
  symbol: string;
  currency?: string;
  quarterly: FinancialsPeriod[];
  annual: FinancialsPeriod[];
  balanceSheet?: {
    quarterly: BalanceSheetPeriod[];
    annual: BalanceSheetPeriod[];
  };
  cashFlow?: {
    quarterly: CashFlowPeriod[];
    annual: CashFlowPeriod[];
  };
}

/**
 * One quote from the Yahoo screener (G3 'all' universe): the fields the
 * screener itself returns, so the screen can cheap-filter 500 symbols
 * without a quote call each. Sector is NOT in the screener response —
 * only the NIFTY 50 sector map covers it.
 */
export interface MarketScreenerQuote {
  symbol: string;
  /** Short name when the source carries one (predefined screener only). */
  name?: string;
  price: number;
  previousClose?: number;
  changePercent?: number;
  currency: string;
  volume?: number;
  marketCap?: number;
  trailingPE?: number;
  dividendYield?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
}

export interface MarketDataProvider {
  activeIndianSymbols(): Promise<string[]>;
  quote(symbol: string): Promise<MarketQuoteData>;
  history(symbol: string, from: Date, to: Date): Promise<MarketHistoryBar[]>;
  search(query: string): Promise<MarketSearchResult[]>;
  profile(symbol: string): Promise<MarketProfileData>;
  news(symbol: string): Promise<MarketNewsItem[]>;
  financials(symbol: string): Promise<MarketFinancialsData>;
  topIndianByMarketCap(count: number): Promise<MarketScreenerQuote[]>;
  valuation(symbol: string): Promise<MarketValuationData>;
  movers(): Promise<MarketMoversData>;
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
 * An ISO YYYY-MM-DD date from a Yahoo Date (calendarEvents dates,
 * lastDividendDate). A missing, invalid or non-Date value stays
 * undefined — never a fabricated date.
 */
function isoDate(value: unknown): string | undefined {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    return undefined;
  }
  return value.toISOString().slice(0, 10);
}

/** ISO dates from Yahoo's earnings-date array, ascending, skipping invalid entries. */
function isoDates(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const dates = value.flatMap((entry) => {
    const iso = isoDate(entry);
    return iso ? [iso] : [];
  });
  if (dates.length === 0) return undefined;
  return dates.sort();
}

/**
 * A number from Yahoo, which returns some fields as numeric strings
 * (fundamentalsTimeSeries) and others as numbers (quoteSummary).
 * Anything unparseable stays undefined — never zero.
 */
function numeric(value: unknown): number | undefined {
  if (typeof value === 'number') return finite(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** Calendar quarter of a date: 1–4. */
function calendarQuarter(date: Date): number {
  return Math.floor(date.getUTCMonth() / 3) + 1;
}

/** "2026-Q3" for a date. */
function periodKey(date: Date): string {
  return `${date.getUTCFullYear()}-Q${calendarQuarter(date)}`;
}

/** "Q3 2026" for a date (calendar label, used for BS/CF series). */
function calendarLabel(date: Date): string {
  return `Q${calendarQuarter(date)} ${date.getUTCFullYear()}`;
}

/** "2026-Q3" from Yahoo's "3Q2026" date string. */
function periodFromDateString(dateString: string): string | undefined {
  const match = /^([1-4])Q(\d{4})$/.exec(dateString.trim());
  if (!match) return undefined;
  return `${match[2]}-Q${match[1]}`;
}

/**
 * The last day of a calendar quarter from Yahoo's "3Q2026" date
 * string, as YYYY-MM-DD. Used when a series entry carries no real
 * period-end date (financialsChart quarterly rows).
 */
function quarterEndDate(dateString: string): string | undefined {
  const match = /^([1-4])Q(\d{4})$/.exec(dateString.trim());
  if (!match) return undefined;
  const quarter = Number(match[1]);
  const year = Number(match[2]);
  const endMonth = quarter * 3; // 1-based month of the quarter's last month
  const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
  return `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * "Q2 FY27" from Yahoo's fiscal quarter "2Q2027"; falls back to the
 * calendar label when Yahoo gives no fiscal quarter.
 */
function fiscalLabel(fiscalQuarter: string | undefined, date: Date): string {
  const match = fiscalQuarter
    ? /^([1-4])Q(\d{4})$/.exec(fiscalQuarter.trim())
    : null;
  if (!match) return calendarLabel(date);
  return `Q${match[1]} FY${match[2]!.slice(2)}`;
}

/**
 * Whether a fundamentalsTimeSeries series is worth showing (G2):
 * at least two periods, with the key fields present in at least two
 * of them. A thin or empty series is omitted outright so the frontend
 * can show an honest "statements unavailable" state instead of a
 * one-row table. Verified live 4 Dec 2026: HDFC Bank quarterly
 * balance sheet passes (4 rows, fully filled) while its quarterly
 * cash flow fails (0 rows); NVDA passes both.
 */
export function hasAdequateSeries(
  rows: { date?: Date; [key: string]: unknown }[],
  requiredFields: string[],
): boolean {
  if (rows.length < 2) return false;
  let filled = 0;
  for (const row of rows) {
    if (requiredFields.every((field) => numeric(row[field]) !== undefined)) {
      filled += 1;
    }
  }
  return filled >= 2;
}

/** User-Agent for the raw Yahoo screener calls (same host as the client). */
const YAHOO_USER_AGENT = 'Mozilla/5.0';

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
 * The insider trade feed from the insiderTransactions module (G23).
 * A row is kept only when its date, insider name, share count and
 * direction can all be read: `transactionText` carries "Sale" or
 * "Purchase" — anything else is skipped rather than guessed as a buy
 * or a sell. Newest first, capped at 20. An absent module reads as
 * an empty feed, never null.
 */
function insiderFeed(
  module: { transactions?: unknown } | undefined,
): InsiderTransaction[] {
  const transactions = module?.transactions;
  if (!Array.isArray(transactions)) return [];
  const feed: (InsiderTransaction & { sortDate: number })[] = [];
  for (const raw of transactions) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Record<string, unknown>;
    const date = entry.startDate;
    const insider = text(entry.filerName);
    const shares = finite(entry.shares);
    const transactionText = text(entry.transactionText) ?? '';
    const transactionType = /sale/i.test(transactionText)
      ? 'sell'
      : /purchase/i.test(transactionText)
        ? 'buy'
        : undefined;
    if (
      !(date instanceof Date) ||
      !Number.isFinite(date.getTime()) ||
      insider === undefined ||
      shares === undefined ||
      transactionType === undefined
    ) {
      continue;
    }
    feed.push({
      date: date.toISOString().slice(0, 10),
      insider,
      relation: text(entry.filerRelation) ?? null,
      transactionType,
      shares,
      value: finite(entry.value) ?? null,
      sortDate: date.getTime(),
    });
  }
  return feed
    .sort((a, b) => b.sortDate - a.sortDate)
    .slice(0, 20)
    .map(({ sortDate: _sortDate, ...row }) => row);
}

/** Net insider buying from netSharePurchaseActivity (G23). */
function insiderSentiment(
  module:
    | {
        buyInfoCount?: unknown;
        sellInfoCount?: unknown;
        netInfoCount?: unknown;
      }
    | null
    | undefined,
): InsiderSentiment | null {
  if (!module) return null;
  const buys = finite(module.buyInfoCount);
  const sells = finite(module.sellInfoCount);
  const net = finite(module.netInfoCount);
  if (buys === undefined || sells === undefined || net === undefined) {
    return null;
  }
  return { buys, sells, net };
}

/**
 * Yahoo aggregate holders (G16). `heldPercentInsiders` /
 * `heldPercentInstitutions` from defaultKeyStatistics win; the
 * majorHoldersBreakdown percentages are the fallback. Absent on both
 * sides reads as null — never an Indian promoter/FII/DII split,
 * which Yahoo does not carry.
 */
function shareholding(
  keyStatistics:
    | { heldPercentInsiders?: unknown; heldPercentInstitutions?: unknown }
    | undefined,
  breakdown:
    | {
        insidersPercentHeld?: unknown;
        institutionsPercentHeld?: unknown;
      }
    | undefined,
): Shareholding | null {
  const insidersPct =
    finite(keyStatistics?.heldPercentInsiders) ??
    finite(breakdown?.insidersPercentHeld) ??
    null;
  const institutionsPct =
    finite(keyStatistics?.heldPercentInstitutions) ??
    finite(breakdown?.institutionsPercentHeld) ??
    null;
  if (insidersPct === null && institutionsPct === null) return null;
  const publicPct =
    insidersPct !== null &&
    institutionsPct !== null &&
    insidersPct + institutionsPct <= 1
      ? 1 - insidersPct - institutionsPct
      : null;
  return {
    insidersPct,
    institutionsPct,
    publicPct,
    source: 'yahoo-aggregates',
  };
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

/**
 * Yahoo 429 handling (item 10). Yahoo rate-limits aggressively when
 * many quotes fire at once, and yahoo-finance2 surfaces that as an
 * HTTPError carrying `code: 429` (see yahooFinanceFetch: a non-OK
 * response throws `new HTTPError(responseText)` with
 * `error.code = response.status`), or as a plain Error whose message
 * carries "429" / "Too Many Requests" when the 429 arrives inside a
 * 200 JSON error body. A persistent 429 still throws after the
 * retries — callers fall back to stale cache or a 503, and a price is
 * never fabricated. Non-429 errors are never retried.
 */
export const YAHOO_MAX_RETRIES = 3;
/** Base of the exponential backoff ceiling (500ms, 1s, 2s per attempt). */
export const YAHOO_RETRY_BASE_MS = 500;
/** No single backoff wait (or honoured Retry-After) exceeds this. */
export const YAHOO_RETRY_MAX_MS = 10_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Whether an error is Yahoo rate-limiting. The shapes handled are the
 * ones yahoo-finance2 actually throws: `code` / `status` 429 (number
 * or string), a `response.status` of 429 (fetch-style wrappers), and
 * a message containing 429 / "Too Many Requests".
 */
export function isYahooRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as Record<string, unknown>;
  if (err.code === 429 || err.code === '429') return true;
  if (err.status === 429 || err.status === '429') return true;
  const response = err.response as Record<string, unknown> | undefined;
  if (response && (response.status === 429 || response.status === '429')) {
    return true;
  }
  const message = typeof err.message === 'string' ? err.message : '';
  return /429|too many requests/i.test(message);
}

/** Retry-After in ms, when the error carries one (seconds, per RFC 9110). */
function retryAfterMs(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const err = error as Record<string, unknown>;
  if (typeof err.retryAfter === 'number' && Number.isFinite(err.retryAfter)) {
    return Math.max(0, err.retryAfter) * 1000;
  }
  const headers = err.headers as
    | { get: (name: string) => string | null }
    | Record<string, string>
    | undefined;
  let raw: string | null | undefined;
  if (typeof headers?.get === 'function') {
    raw = headers.get('retry-after');
  } else if (headers) {
    const plain = headers as Record<string, string>;
    raw = plain['retry-after'] ?? plain['Retry-After'];
  }
  if (typeof raw !== 'string') return undefined;
  const seconds = Number(raw.trim());
  if (!Number.isFinite(seconds) || seconds < 0) return undefined;
  return seconds * 1000;
}

/**
 * Backoff wait for a retry: a honoured Retry-After wins (capped), else
 * exponential backoff with full jitter — the ceiling doubles per
 * attempt and the actual wait is random within it, so a burst of 429s
 * does not re-hit Yahoo in lockstep.
 */
function retryDelayMs(attempt: number, retryAfter?: number): number {
  if (retryAfter !== undefined) {
    return Math.min(retryAfter, YAHOO_RETRY_MAX_MS);
  }
  const ceiling = Math.min(
    YAHOO_RETRY_BASE_MS * 2 ** attempt,
    YAHOO_RETRY_MAX_MS,
  );
  return Math.floor(Math.random() * ceiling);
}

/**
 * Run one Yahoo call, retrying rate-limit failures only, up to
 * YAHOO_MAX_RETRIES times. Every other error — including a persistent
 * 429 after the retries — is rethrown unchanged.
 */
async function withYahooRetry<T>(attempt: () => Promise<T>): Promise<T> {
  let retries = 0;
  for (;;) {
    try {
      return await attempt();
    } catch (error) {
      if (!isYahooRateLimitError(error) || retries >= YAHOO_MAX_RETRIES) {
        throw error;
      }
      retries += 1;
      await sleep(retryDelayMs(retries - 1, retryAfterMs(error)));
    }
  }
}

/**
 * Raw Yahoo fetch with the same 429 policy: a 429 response is retried
 * (honouring its Retry-After header), anything else is returned as-is
 * for the caller to handle. The discarded 429 body is never read.
 */
async function yahooFetch(input: string, init: RequestInit): Promise<Response> {
  let retries = 0;
  for (;;) {
    const response = await fetch(input, init);
    if (response.status !== 429 || retries >= YAHOO_MAX_RETRIES) {
      return response;
    }
    retries += 1;
    const raw = response.headers.get('retry-after');
    const seconds = raw === null ? NaN : Number(raw.trim());
    await sleep(
      retryDelayMs(
        retries - 1,
        Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined,
      ),
    );
  }
}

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
    const response = await yahooFetch(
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
    const result = await withYahooRetry(() =>
      this.client.quote(symbol, undefined, timeoutOptions()),
    );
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
    const { quotes: rows } = await withYahooRetry(() =>
      this.client.chart(
        symbol,
        {
          interval: '1d',
          period1: from,
          period2: to,
        },
        timeoutOptions(),
      ),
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
    const result = await withYahooRetry(() =>
      this.client.search(query, undefined, timeoutOptions()),
    );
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
    const result = await withYahooRetry(() =>
      this.client.search(query, { newsCount: 10 }, timeoutOptions()),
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
    const result = await withYahooRetry(() =>
      this.client.quoteSummary(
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
            // G5/G6: earnings calendar + dividend dates. Same call, one
            // extra module entry.
            'calendarEvents',
            // G23/G16: insider trades + holders + net purchase activity +
            // aggregate holder breakdown. Same call, five extra module
            // entries. US SEC-based — thin/absent for .NS. insiderHolders
            // and majorDirectHolders are fetched per the audit's module
            // list but not surfaced: the contract carries the trade feed,
            // the net sentiment and the aggregates only (no per-holder
            // list); institutionOwnership / fundOwnership are not fetched
            // — the aggregates above already cover the shareholding shape.
            'insiderTransactions',
            'insiderHolders',
            'majorDirectHolders',
            'netSharePurchaseActivity',
            'majorHoldersBreakdown',
          ],
        },
        timeoutOptions(),
      ),
    );
    const assetProfile = result.assetProfile;
    const summaryDetail = result.summaryDetail;
    const price = result.price;
    const financialData = result.financialData;
    const keyStatistics = result.defaultKeyStatistics;
    const recommendationTrend = result.recommendationTrend;
    // G5/G6: Yahoo nests the earnings dates under
    // calendarEvents.earnings (not flat on calendarEvents — the audit
    // text says `calendarEvents.earningsDate`; the
    // yahoo-finance2@4.0.6 CalendarEvents type is the truth).
    const calendarEvents = result.calendarEvents;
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
      // G5/G6 dividends + earnings calendar.
      earningsDate: isoDates(calendarEvents?.earnings?.earningsDate),
      earningsDateIsEstimate:
        calendarEvents?.earnings?.isEarningsDateEstimate ?? false,
      exDividendDate: isoDate(calendarEvents?.exDividendDate),
      dividendDate: isoDate(calendarEvents?.dividendDate),
      lastDividendDate: isoDate(keyStatistics?.lastDividendDate),
      lastDividendValue: finite(keyStatistics?.lastDividendValue),
      dividendRate: finite(summaryDetail?.dividendRate),
      // Dividend history is NOT mapped: the provider's chart call
      // returns no dividend events unless `events=div` is passed, and
      // profile() never fetches history — a second Yahoo call just
      // for this field is out of scope (verified live 4 Dec 2026:
      // RELIANCE.NS 5y chart carries no `events` key by default, but
      // `events=div` returns 5 dividends). The frontend renders
      // last-dividend-only from lastDividendDate/lastDividendValue.
      dividendHistory: null,
      // G7 day stats. Field-name check against
      // yahoo-finance2@4.0.6 quoteSummary-iface.d.ts: summaryDetail
      // itself carries open/dayHigh/dayLow/previousClose/bid/ask/
      // averageVolume (the audit's price.regularMarketDayHigh/Low
      // exist too but duplicate them), and price carries
      // averageDailyVolume10Day/3Month.
      dayOpen: finite(summaryDetail?.open),
      dayHigh: finite(summaryDetail?.dayHigh),
      dayLow: finite(summaryDetail?.dayLow),
      prevClose: finite(summaryDetail?.previousClose),
      bid: finite(summaryDetail?.bid),
      ask: finite(summaryDetail?.ask),
      averageVolume: finite(summaryDetail?.averageVolume),
      averageVolume10Day: finite(price?.averageDailyVolume10Day),
      averageVolume3Month: finite(price?.averageDailyVolume3Month),
      // G23/G16 insider feed + shareholding (US SEC-based aggregates).
      insiderFeed: insiderFeed(result.insiderTransactions),
      insiderSentiment: insiderSentiment(result.netSharePurchaseActivity),
      shareholding: shareholding(keyStatistics, result.majorHoldersBreakdown),
    };
  }

  /**
   * One fundamentalsTimeSeries call, fail-open: a failed or empty
   * series returns [] and the caller omits that series — a thin Yahoo
   * series never fails the whole financials response. `module: 'all'`
   * is NOT used: it builds a URL too long for Yahoo (verified live
   * 4 Dec 2026 — "Request Header Fields Too Large"), so each statement
   * is fetched separately.
   */
  private async fundamentalsSeries(
    symbol: string,
    type: 'quarterly' | 'annual',
    module: 'financials' | 'balance-sheet' | 'cash-flow',
  ): Promise<Record<string, unknown>[]> {
    try {
      const rows = await withYahooRetry(() =>
        this.client.fundamentalsTimeSeries(
          symbol,
          {
            period1: new Date(Date.now() - 6 * 365 * 24 * 60 * 60 * 1000),
            type,
            module,
          },
          timeoutOptions(),
        ),
      );
      return (rows as unknown[]).filter(
        (row): row is Record<string, unknown> =>
          !!row &&
          typeof row === 'object' &&
          (row as Record<string, unknown>).date instanceof Date,
      );
    } catch {
      return [];
    }
  }

  /**
   * Quarterly/annual results for a symbol (G2/G14). Primary source is
   * the quoteSummary `earnings` module — `financialsChart` for
   * revenue/profit/margins, `earningsChart` for EPS actual vs estimate
   * and surprise %. The degraded statement-history modules are never
   * used. Operating margin and annual EPS come from
   * fundamentalsTimeSeries financials where that series actually
   * carries them; balance-sheet / cash-flow series are included only
   * when their coverage is adequate (hasAdequateSeries).
   *
   * Live reality (verified 4 Dec 2026 against HDFCBANK.NS and NVDA):
   * Yahoo returns only the last 4 quarters and 4 fiscal years, so the
   * quarterly array holds 4 entries, not 8, and YoY figures are
   * undefined until Yahoo returns 5+ quarters. Nothing is synthesised
   * to fill the gap.
   */
  async financials(symbol: string): Promise<MarketFinancialsData> {
    const result = await withYahooRetry(() =>
      this.client.quoteSummary(
        symbol,
        { modules: ['earnings', 'price'] },
        timeoutOptions(),
      ),
    );
    const earnings = result.earnings;
    const currency =
      text(result.price?.currency) ??
      text(earnings?.financialCurrency) ??
      (isIndianListing(symbol) ? 'INR' : undefined);

    // Quarterly P&L: financialsChart (revenue/profit) joined with
    // earningsChart (EPS actual/estimate/surprise) on Yahoo's own
    // date string ("3Q2026") — NOT on period-end dates. A fiscal
    // quarter's real end date routinely falls in the NEXT calendar
    // quarter (verified live 4 Dec 2026: NVDA's "3Q2026" ends
    // 2026-10-31, calendar Q4), so joining on periodEndDate splits
    // one quarter into two entries and misaligns EPS with revenue.
    // Ascending, oldest first.
    const quarterlyByKey = new Map<string, FinancialsPeriod>();
    for (const row of earnings?.financialsChart?.quarterly ?? []) {
      const periodEnd = quarterEndDate(row.date);
      const endDate = periodEnd ? new Date(`${periodEnd}T00:00:00Z`) : null;
      quarterlyByKey.set(row.date, {
        period: periodFromDateString(row.date) ?? row.date,
        label: endDate ? fiscalLabel(row.fiscalQuarter, endDate) : row.date,
        periodEnd,
        revenue: finite(row.revenue),
        netProfit: finite(row.earnings),
        netMargin: finite(row.profitMargin),
      });
    }
    for (const row of earnings?.earningsChart?.quarterly ?? []) {
      const periodEnd =
        row.periodEndDate instanceof Date
          ? row.periodEndDate.toISOString().slice(0, 10)
          : quarterEndDate(row.date);
      const endDate = periodEnd ? new Date(`${periodEnd}T00:00:00Z`) : null;
      const existing = quarterlyByKey.get(row.date) ?? {
        period: periodFromDateString(row.date) ?? row.date,
        label: endDate ? fiscalLabel(row.fiscalQuarter, endDate) : row.date,
        periodEnd,
      };
      const actual = finite(row.actual);
      const estimate = finite(row.estimate);
      quarterlyByKey.set(row.date, {
        ...existing,
        // The earningsChart period end is the real fiscal quarter
        // end; it wins over the calendar quarter-end assumption.
        periodEnd: periodEnd ?? existing.periodEnd,
        eps: actual ?? existing.eps,
        epsActual: actual,
        epsEstimate: estimate,
        surprisePct: numeric(row.surprisePct),
      });
    }
    const quarterly = [...quarterlyByKey.values()]
      .sort((a, b) =>
        (a.periodEnd ?? a.period).localeCompare(b.periodEnd ?? b.period),
      )
      .slice(-8);

    // Annual P&L: financialsChart yearly. The yearly `date` is the
    // fiscal-year-end year (HDFC FY26 ends Mar 2026, NVDA FY26 ends
    // Jan 2026), so the period is FY<yy>.
    const annual: FinancialsPeriod[] = (earnings?.financialsChart?.yearly ?? [])
      .map((row) => ({
        period: `FY${String(row.date).slice(2)}`,
        label: `FY${String(row.date).slice(2)}`,
        periodEnd: undefined,
        revenue: finite(row.revenue),
        netProfit: finite(row.earnings),
        netMargin: finite(row.profitMargin),
      }))
      .sort((a, b) => a.period.localeCompare(b.period))
      .slice(-5);

    // YoY: same quarter / same year a year earlier, when the series
    // actually contains it (it does not today — Yahoo returns 4
    // quarters — but the computation is general).
    const pctChange = (now: number | undefined, ago: number | undefined) => {
      if (now === undefined || ago === undefined || ago === 0) return undefined;
      return Math.round(((now - ago) / Math.abs(ago)) * 10000) / 100;
    };
    for (const entry of quarterly) {
      const [year, quarter] = entry.period.split('-Q');
      if (!year || !quarter) continue;
      const ago = quarterly.find(
        (other) => other.period === `${Number(year) - 1}-Q${quarter}`,
      );
      if (!ago) continue;
      entry.yoyRevenuePct = pctChange(entry.revenue, ago.revenue);
      entry.yoyProfitPct = pctChange(entry.netProfit, ago.netProfit);
    }
    for (const entry of annual) {
      const year = Number(entry.period.slice(2));
      const ago = annual.find((other) => other.period === `FY${year - 1}`);
      if (!ago) continue;
      entry.yoyRevenuePct = pctChange(entry.revenue, ago.revenue);
      entry.yoyProfitPct = pctChange(entry.netProfit, ago.netProfit);
    }

    // Statement series (fail-open each): operating margin + annual EPS
    // from financials, BS/CF series gated on coverage.
    const [
      finQuarterly,
      finAnnual,
      bsQuarterly,
      bsAnnual,
      cfQuarterly,
      cfAnnual,
    ] = await Promise.all([
      this.fundamentalsSeries(symbol, 'quarterly', 'financials'),
      this.fundamentalsSeries(symbol, 'annual', 'financials'),
      this.fundamentalsSeries(symbol, 'quarterly', 'balance-sheet'),
      this.fundamentalsSeries(symbol, 'annual', 'balance-sheet'),
      this.fundamentalsSeries(symbol, 'quarterly', 'cash-flow'),
      this.fundamentalsSeries(symbol, 'annual', 'cash-flow'),
    ]);
    const operatingMargin = (row: Record<string, unknown>) => {
      const income =
        numeric(row.operatingIncome) ??
        numeric(row.totalOperatingIncomeAsReported);
      const revenue = numeric(row.totalRevenue);
      if (income === undefined || revenue === undefined || revenue === 0) {
        return undefined;
      }
      return income / revenue;
    };
    // FTS rows carry real fiscal period-end dates, which routinely
    // fall in the next calendar quarter (NVDA Q3 FY27 ends
    // 2026-10-31). Join on the entry's real periodEnd, not on the
    // calendar quarter of the FTS row date.
    for (const row of finQuarterly) {
      const rowDate = (row.date as Date).toISOString().slice(0, 10);
      const entry = quarterly.find((q) => q.periodEnd === rowDate);
      if (!entry) continue;
      entry.operatingMargin = entry.operatingMargin ?? operatingMargin(row);
      const dilutedEps = numeric(row.dilutedEPS);
      if (entry.eps === undefined && dilutedEps !== undefined) {
        entry.eps = dilutedEps;
      }
    }
    for (const row of finAnnual) {
      const entry = annual.find(
        (a) =>
          Number(a.period.slice(2)) ===
          (row.date as Date).getUTCFullYear() % 100,
      );
      if (!entry) continue;
      entry.operatingMargin = entry.operatingMargin ?? operatingMargin(row);
      entry.eps = entry.eps ?? numeric(row.dilutedEPS);
      entry.periodEnd =
        entry.periodEnd ?? (row.date as Date).toISOString().slice(0, 10);
    }

    const toBalanceSheet = (
      rows: Record<string, unknown>[],
      take: number,
    ): BalanceSheetPeriod[] =>
      rows
        .slice()
        .sort((a, b) => (a.date as Date).getTime() - (b.date as Date).getTime())
        .slice(-take)
        .map((row) => {
          const date = row.date as Date;
          return {
            period: periodKey(date),
            label: calendarLabel(date),
            periodEnd: date.toISOString().slice(0, 10),
            totalAssets: numeric(row.totalAssets),
            totalLiabilities: numeric(row.totalLiabilitiesNetMinorityInterest),
            totalDebt: numeric(row.totalDebt),
            cashAndEquivalents: numeric(row.cashAndCashEquivalents),
            stockholdersEquity: numeric(row.stockholdersEquity),
          };
        });
    const toCashFlow = (
      rows: Record<string, unknown>[],
      take: number,
    ): CashFlowPeriod[] =>
      rows
        .slice()
        .sort((a, b) => (a.date as Date).getTime() - (b.date as Date).getTime())
        .slice(-take)
        .map((row) => {
          const date = row.date as Date;
          return {
            period: periodKey(date),
            label: calendarLabel(date),
            periodEnd: date.toISOString().slice(0, 10),
            operatingCashFlow: numeric(row.operatingCashFlow),
            freeCashFlow: numeric(row.freeCashFlow),
            capitalExpenditure: numeric(row.capitalExpenditure),
          };
        });

    const data: MarketFinancialsData = { symbol, currency, quarterly, annual };
    const bsQuarterlyOk = hasAdequateSeries(bsQuarterly, [
      'totalAssets',
      'stockholdersEquity',
    ]);
    const bsAnnualOk = hasAdequateSeries(bsAnnual, [
      'totalAssets',
      'stockholdersEquity',
    ]);
    if (bsQuarterlyOk || bsAnnualOk) {
      data.balanceSheet = {
        quarterly: bsQuarterlyOk ? toBalanceSheet(bsQuarterly, 8) : [],
        annual: bsAnnualOk ? toBalanceSheet(bsAnnual, 5) : [],
      };
    }
    const cfQuarterlyOk = hasAdequateSeries(cfQuarterly, ['operatingCashFlow']);
    const cfAnnualOk = hasAdequateSeries(cfAnnual, ['operatingCashFlow']);
    if (cfQuarterlyOk || cfAnnualOk) {
      data.cashFlow = {
        quarterly: cfQuarterlyOk ? toCashFlow(cfQuarterly, 8) : [],
        annual: cfAnnualOk ? toCashFlow(cfAnnual, 5) : [],
      };
    }
    return data;
  }

  /**
   * Valuation history (G22). fundamentalsTimeSeries carries NO
   * trailing-P/E series — the points are derived from real Yahoo data
   * instead: the close on (or nearest trading day before) each fiscal
   * quarter end, divided by the trailing-twelve-month diluted EPS
   * (this quarter + the previous three, all four required, TTM EPS
   * must be positive). `currentPe` is the latest close over the
   * latest TTM EPS. A symbol with no usable EPS series (or no price
   * history) comes back with empty points and null medians — the
   * service maps that to `unavailable: true`, never a fabricated
   * series. At most the last 20 quarters (5 years) are returned.
   */
  async valuation(symbol: string): Promise<MarketValuationData> {
    const sixYearsAgo = new Date(Date.now() - 6 * 365 * 24 * 60 * 60 * 1000);
    const [finQuarterly, bars] = await Promise.all([
      this.fundamentalsSeries(symbol, 'quarterly', 'financials'),
      this.history(symbol, sixYearsAgo, new Date()).catch(
        () => [] as MarketHistoryBar[],
      ),
    ]);
    const rows = finQuarterly
      .slice()
      .sort((a, b) => (a.date as Date).getTime() - (b.date as Date).getTime());
    const points: ValuationPoint[] = [];
    let latestTtmEps: number | null = null;
    for (let i = 3; i < rows.length; i++) {
      const window = rows.slice(i - 3, i + 1);
      let ttmEps = 0;
      let complete = true;
      for (const row of window) {
        const eps = numeric(row.dilutedEPS);
        if (eps === undefined) {
          complete = false;
          break;
        }
        ttmEps += eps;
      }
      if (!complete || ttmEps <= 0) continue;
      const quarterEnd = rows[i]!.date as Date;
      // The close on or nearest trading day before the quarter end.
      let price: number | undefined;
      for (let j = bars.length - 1; j >= 0; j--) {
        if (bars[j]!.date.getTime() <= quarterEnd.getTime()) {
          price = bars[j]!.close;
          break;
        }
      }
      if (price === undefined) continue;
      points.push({
        date: quarterEnd.toISOString().slice(0, 10),
        pe: price / ttmEps,
      });
      latestTtmEps = ttmEps;
    }
    const trimmed = points.slice(-20);
    const pes = trimmed.map((point) => point.pe).sort((a, b) => a - b);
    const medianPe =
      pes.length === 0
        ? null
        : pes.length % 2 === 1
          ? pes[(pes.length - 1) / 2]!
          : (pes[pes.length / 2 - 1]! + pes[pes.length / 2]!) / 2;
    const lastBar = bars.length ? bars[bars.length - 1]! : null;
    return {
      symbol,
      points: trimmed,
      medianPe,
      currentPe:
        lastBar && latestTtmEps !== null ? lastBar.close / latestTtmEps : null,
      currentPeAsOf: lastBar ? lastBar.date.toISOString().slice(0, 10) : null,
    };
  }

  /**
   * Day movers (G25). `dailyGainers` / `dailyLosers` in the installed
   * yahoo-finance2@4.0.6 are deprecated stubs that always throw, so
   * the library-supported replacement is used instead: the predefined
   * screener (`day_gainers` / `day_losers` / `most_actives`, region
   * IN). Each list fails open to [] individually; the service tops up
   * from the NIFTY 50 universe quotes. `trendingSymbols('IN')`
   * returns symbols only — no prices — so it is carried as a symbol
   * list, never priced up with extra quote calls.
   */
  async movers(): Promise<MarketMoversData> {
    const [gainers, losers, mostActive, trending] = await Promise.all([
      this.predefinedScreener('day_gainers', 25).catch(
        () => [] as MarketScreenerQuote[],
      ),
      this.predefinedScreener('day_losers', 25).catch(
        () => [] as MarketScreenerQuote[],
      ),
      this.predefinedScreener('most_actives', 25).catch(
        () => [] as MarketScreenerQuote[],
      ),
      this.trendingSymbols().catch(() => [] as string[]),
    ]);
    return { gainers, losers, mostActive, trending };
  }

  /**
   * One predefined-screener list, mapped to the screener-quote shape.
   * The predefined screener's quote type carries no trailingPE, so
   * that field stays undefined (never zero). Throws on any failure —
   * the caller fails open.
   */
  private async predefinedScreener(
    scrId: 'day_gainers' | 'day_losers' | 'most_actives',
    count: number,
  ): Promise<MarketScreenerQuote[]> {
    const result = await withYahooRetry(() =>
      this.client.screener(
        { scrIds: scrId, region: 'IN', count },
        undefined,
        timeoutOptions(),
      ),
    );
    const out: MarketScreenerQuote[] = [];
    for (const quote of result.quotes) {
      const symbol = text(quote.symbol)?.toUpperCase();
      const price = finite(quote.regularMarketPrice);
      if (
        !symbol ||
        !/^[A-Z0-9&.-]{1,17}\.(NS|BO)$/.test(symbol) ||
        price === undefined ||
        price <= 0
      ) {
        continue;
      }
      out.push({
        symbol,
        name: text(quote.shortName),
        price,
        previousClose: finite(quote.regularMarketPreviousClose),
        changePercent: finite(quote.regularMarketChangePercent),
        currency: text(quote.currency) ?? 'INR',
        volume: finite(quote.regularMarketVolume),
        marketCap: finite(quote.marketCap),
        trailingPE: undefined,
        dividendYield: finite(quote.trailingAnnualDividendYield),
        fiftyTwoWeekHigh: finite(quote.fiftyTwoWeekHigh),
        fiftyTwoWeekLow: finite(quote.fiftyTwoWeekLow),
      });
    }
    return out;
  }

  /** Trending symbols for India — symbols only, newest first. */
  private async trendingSymbols(): Promise<string[]> {
    const result = await withYahooRetry(() =>
      this.client.trendingSymbols('IN', { count: 10 }, timeoutOptions()),
    );
    return result.quotes.flatMap((item) => {
      const symbol = text(item.symbol)?.toUpperCase();
      return symbol && /^[A-Z0-9&.-]{1,17}\.(NS|BO)$/.test(symbol)
        ? [symbol]
        : [];
    });
  }

  /**
   * The Yahoo crumb + cookie the custom screener POST needs. The
   * client's own `screener` method cannot serve this: it only accepts
   * predefined screens, and those are US-centric (verified live
   * 4 Dec 2026 — `most_actives` with region IN still returned US
   * symbols). The custom screener endpoint is the same free Yahoo
   * host the predefined endpoint uses; the crumb flow mirrors what
   * the client does internally for its crumb-guarded modules.
   */
  private screenerAuth: { cookie: string; crumb: string } | null = null;

  private async refreshScreenerAuth(): Promise<void> {
    const cookieResponse = await yahooFetch('https://fc.yahoo.com', {
      headers: { 'User-Agent': YAHOO_USER_AGENT },
      signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
    });
    const cookie =
      cookieResponse.headers.get('set-cookie')?.split(';')[0] ?? '';
    const crumbResponse = await yahooFetch(
      'https://query1.finance.yahoo.com/v1/test/getcrumb',
      {
        headers: { 'User-Agent': YAHOO_USER_AGENT, Cookie: cookie },
        signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
      },
    );
    if (!crumbResponse.ok) {
      throw new Error(
        `Yahoo crumb request returned HTTP ${crumbResponse.status}.`,
      );
    }
    const crumb = (await crumbResponse.text()).trim();
    if (!crumb) throw new Error('Yahoo returned an empty crumb.');
    this.screenerAuth = { cookie, crumb };
  }

  /**
   * Top Indian equities by market cap (G3 'all' universe), via the
   * Yahoo custom screener: NSE equities, sorted by intraday market
   * cap descending, hard-capped at `count`. Throws on any failure —
   * the service fails open to the NIFTY 50 universe. One crumb
   * refresh + retry is allowed on a 401; anything else fails fast
   * instead of hammering Yahoo.
   */
  async topIndianByMarketCap(count: number): Promise<MarketScreenerQuote[]> {
    const body = {
      size: count,
      offset: 0,
      sortField: 'intradaymarketcap',
      sortType: 'DESC',
      quoteType: 'EQUITY',
      query: {
        operator: 'AND',
        operands: [
          { operator: 'eq', operands: ['region', 'in'] },
          { operator: 'eq', operands: ['exchange', 'NSI'] },
        ],
      },
    };
    const attempt = async () => {
      if (!this.screenerAuth) await this.refreshScreenerAuth();
      const { cookie, crumb } = this.screenerAuth!;
      return yahooFetch(
        `https://query1.finance.yahoo.com/v1/finance/screener?crumb=${encodeURIComponent(crumb)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': YAHOO_USER_AGENT,
            Cookie: cookie,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
        },
      );
    };
    let response = await attempt();
    if (response.status === 401) {
      this.screenerAuth = null;
      response = await attempt();
    }
    if (!response.ok) {
      throw new Error(`Yahoo screener returned HTTP ${response.status}.`);
    }
    const data = (await response.json()) as {
      finance?: { result?: { quotes?: unknown[] }[] };
    };
    const quotes = data.finance?.result?.[0]?.quotes;
    if (!Array.isArray(quotes)) {
      throw new Error('Unexpected Yahoo screener response.');
    }
    const out: MarketScreenerQuote[] = [];
    for (const raw of quotes) {
      if (!raw || typeof raw !== 'object') continue;
      const quote = raw as Record<string, unknown>;
      const symbol = text(quote.symbol)?.toUpperCase();
      const price = finite(quote.regularMarketPrice);
      if (
        !symbol ||
        !/^[A-Z0-9&.-]{1,17}\.NS$/.test(symbol) ||
        price === undefined ||
        price <= 0
      ) {
        continue;
      }
      out.push({
        symbol,
        price,
        previousClose: finite(quote.regularMarketPreviousClose),
        changePercent: finite(quote.regularMarketChangePercent),
        currency: text(quote.currency) ?? 'INR',
        volume: finite(quote.regularMarketVolume),
        marketCap: finite(quote.marketCap),
        trailingPE: finite(quote.trailingPE),
        dividendYield:
          finite(quote.trailingAnnualDividendYield) ??
          finite(quote.dividendYield),
        fiftyTwoWeekHigh: finite(quote.fiftyTwoWeekHigh),
        fiftyTwoWeekLow: finite(quote.fiftyTwoWeekLow),
      });
    }
    // Yahoo's server-side sort is by intraday market cap, but its
    // `marketCap` field is flaky per row (verified live 4 Dec 2026:
    // RELIANCE.NS came back without one in one call and missing from
    // the top 5 in the next). Re-sort by marketCap only where both
    // sides have one; otherwise keep Yahoo's order (stable sort), so
    // a missing marketCap never sinks a symbol to the bottom.
    out.sort((a, b) => {
      if (a.marketCap === undefined || b.marketCap === undefined) return 0;
      return b.marketCap - a.marketCap;
    });
    return out.slice(0, count);
  }
}
