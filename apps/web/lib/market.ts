/**
 * Shared market types and formatting for the Module 2 UI. These mirror the
 * backend market responses exactly (apps/backend/src/market/) — a price is
 * only ever shown with its source timestamp, and a null price means the
 * market is unavailable, never zero.
 */

export type MarketQuote = {
  symbol: string;
  name: string | null;
  price: number | null;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  currency: string;
  sector: string | null;
  /** Day volume, when Yahoo reported one (revamp item 38). */
  volume?: number | null;
  /** Market cap, when Yahoo reported one (Groww G10). */
  marketCap?: number | null;
  fetchedAt: string | null;
  stale: boolean;
};

export type HistoryBar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

/** One MACD row, as served by the backend indicators module. */
export type MacdPoint = {
  macd: number;
  signal: number;
  histogram: number;
};

/**
 * Technical indicators for the history bars, computed server-side by
 * apps/backend/src/ai/indicators.ts and served with the bars. Every
 * series is aligned with `bars`: entries before the indicator can be
 * computed are `null`, so index `i` always describes the same bar.
 */
export type HistoryIndicators = {
  sma20: (number | null)[];
  sma50: (number | null)[];
  ema12: (number | null)[];
  ema26: (number | null)[];
  rsi14: (number | null)[];
  macd: (MacdPoint | null)[];
  /** Bollinger Bands (20, 2) — Groww Phase 4 G21. Optional so the guest
   *  fixture in lib/guest.ts keeps compiling untouched; the backend
   *  always serves it with history. `percentB` is 0 at the lower band,
   *  1 at the upper band, 0.5 when the window is flat. */
  bollinger20?: {
    upper: (number | null)[];
    middle: (number | null)[];
    lower: (number | null)[];
    percentB: (number | null)[];
  };
  /** Stochastic oscillator (14, 3, 3) — Groww Phase 4 G21. Same
   *  optional convention as bollinger20; `k` is the smoothed %K,
   *  `d` its 3-period average. Both read 0–100. */
  stochastic1433?: {
    k: (number | null)[];
    d: (number | null)[];
  };
};

export type HistoryResponse = {
  symbol: string;
  range: string;
  bars: HistoryBar[];
  indicators: HistoryIndicators;
  fetchedAt: string | null;
  stale: boolean;
};

/** One analyst-recommendation distribution entry (Yahoo recommendationTrend). */
export type RecommendationTrendEntry = {
  period: string;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
};

/** One insider trade from Yahoo's insiderTransactions module (Groww
 *  Phase 4 G23). US SEC-based; `transactionType` is only ever "buy"
 *  (Purchase) or "sell" (Sale) — any other Yahoo text is skipped by the
 *  backend, never guessed. `value` is the trade value in the listing
 *  currency, null when Yahoo omits it. */
export type InsiderTransaction = {
  date: string;
  insider: string;
  relation: string;
  transactionType: "buy" | "sell";
  shares: number;
  value: number | null;
};

/** Net insider buying over the module's window (Groww G23). Null when
 *  Yahoo reports no netSharePurchaseActivity module. */
export type InsiderSentiment = {
  buys: number;
  sells: number;
  net: number;
};

/**
 * Yahoo aggregate holders (Groww Phase 4 G16). Percentages are
 * fractions (0.02 = 2%); `publicPct` is the residual 1 − insiders −
 * institutions, null when it cannot be derived. These are Yahoo
 * aggregates — NEVER promoter / FII / DII. `source` is
 * "yahoo-aggregates".
 */
export type Shareholding = {
  insidersPct: number | null;
  institutionsPct: number | null;
  publicPct: number | null;
  source: string;
};

/** One quarterly P/E point (Groww Phase 4 G22). `date` is the fiscal
 *  quarter-end date; `pe` is the close on (or nearest trading day
 *  before) that date divided by trailing-twelve-month diluted EPS. */
export type ValuationPoint = {
  date: string;
  pe: number;
};

/**
 * Valuation history (Groww Phase 4 G22), as served by
 * GET /api/market/valuation/:symbol. The points are DERIVED, not
 * reported — Yahoo carries no trailing-P/E series, so each point is
 * price ÷ TTM EPS; the page must label the chart as derived.
 * `unavailable` is true (with `points: []` and null medians) when
 * Yahoo returns no usable EPS series; `stale` means the document came
 * from an expired cache.
 */
export type ValuationResponse = {
  symbol: string;
  points: ValuationPoint[];
  medianPe: number | null;
  currentPe: number | null;
  currentPeAsOf: string | null;
  unavailable: boolean;
  stale: boolean;
  source: string;
  derived: boolean;
  method: string;
};

export type MarketProfile = MarketQuote & {
  fundamentals: {
    sector: string | null;
    industry: string | null;
    marketCap: number | null;
    trailingPE: number | null;
    forwardPE: number | null;
    dividendYield: number | null;
    fiftyTwoWeekHigh: number | null;
    fiftyTwoWeekLow: number | null;
    description: string | null;
    // Deeper fundamentals (Yahoo financialData / defaultKeyStatistics).
    // Ratios arrive as fractions (0.168 = 16.8%); the stock page formats
    // them. Null means Yahoo did not report the field, never zero.
    bookValue: number | null;
    priceToBook: number | null;
    returnOnEquity: number | null;
    debtToEquity: number | null;
    revenueGrowth: number | null;
    earningsGrowth: number | null;
    payoutRatio: number | null;
    beta: number | null;
    sharesOutstanding: number | null;
    // Groww Phase 1 (G1 analyst view, G4 fundamentals, G26 company
    // facts). All optional + nullable so the guest fixtures in
    // lib/guest.ts keep compiling untouched — absent means Yahoo did
    // not report the field, never zero.
    targetMeanPrice?: number | null;
    targetMedianPrice?: number | null;
    targetHighPrice?: number | null;
    targetLowPrice?: number | null;
    recommendationMean?: number | null;
    recommendationKey?: string | null;
    numberOfAnalystOpinions?: number | null;
    recommendationTrend?: RecommendationTrendEntry[] | null;
    trailingEps?: number | null;
    forwardEps?: number | null;
    pegRatio?: number | null;
    fiftyDayAverage?: number | null;
    twoHundredDayAverage?: number | null;
    priceToSalesTrailing12Months?: number | null;
    ceoName?: string | null;
    fullTimeEmployees?: number | null;
    // Groww Phase 3 (G5/G6 dividends + earnings calendar, G7 day
    // stats). Dates are ISO YYYY-MM-DD strings; null means Yahoo did
    // not report the field, never zero. `dividendHistory` is null —
    // the backend does not fetch it (profile never calls chart), so
    // the page renders last-dividend-only.
    earningsDate?: string[] | null;
    earningsDateIsEstimate?: boolean;
    exDividendDate?: string | null;
    dividendDate?: string | null;
    lastDividendDate?: string | null;
    lastDividendValue?: number | null;
    dividendRate?: number | null;
    dividendHistory?: { date: string; value: number }[] | null;
    dayOpen?: number | null;
    dayHigh?: number | null;
    dayLow?: number | null;
    prevClose?: number | null;
    bid?: number | null;
    ask?: number | null;
    averageVolume?: number | null;
    averageVolume10Day?: number | null;
    averageVolume3Month?: number | null;
    // Groww Phase 4 (G23 insider feed, G16 shareholding). All optional
    // + nullable so the guest fixtures keep compiling untouched. The
    // insider feed is [] when Yahoo reports no module (the normal .NS
    // case); sentiment and shareholding are null then. Shareholding is
    // Yahoo aggregates only — never promoter / FII / DII.
    insiderFeed?: InsiderTransaction[];
    insiderSentiment?: InsiderSentiment | null;
    shareholding?: Shareholding | null;
  } | null;
  fundamentalsAvailable: boolean;
};

export type SearchResult = {
  symbol: string;
  name?: string;
  exchange?: string;
  type?: string;
};

/**
 * One quarterly or annual results period (Groww G2), as served by
 * GET /api/market/financials/:symbol. `label` is the display period
 * (e.g. "Q2 FY26"); `date` is the period-end date. Margins arrive as
 * fractions (0.168 = 16.8%), the repo's convention for Yahoo ratios;
 * `revenueYoY` / `profitYoY` arrive as percent points (-2.82 =
 * −2.82%), matching Yahoo's own surprisePercent units. Null means
 * Yahoo did not report the field, never zero.
 */
export type FinancialPeriod = {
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

/** One quarter of EPS actual vs estimate (Groww G14). `surprisePct` is
 *  percent points (4.5 = a 4.5% beat); null when Yahoo has no estimate. */
export type EarningsSurpriseEntry = {
  label: string;
  date: string;
  epsActual: number | null;
  epsEstimate: number | null;
  surprisePct: number | null;
};

/** Beat/miss count over the surprise quarters, as reported by the
 *  endpoint (beats = surprisePct > 0, misses = surprisePct < 0;
 *  `last4` is how many quarters carried a surprise value). */
export type FinancialBeatMiss = {
  beats: number;
  misses: number;
  last4: number;
};

/** One balance-sheet period, as served when the endpoint includes the
 *  balanceSheet series (only when Yahoo's coverage is adequate).
 *  Every figure is `number | null` — FTS data is flaky call-to-call,
 *  so any field may be absent; the page renders a dash, never a zero. */
export type FinancialBalanceSheetPeriod = {
  period: string;
  label: string;
  date: string;
  totalAssets: number | null;
  totalLiabilities: number | null;
  totalDebt: number | null;
  cashAndEquivalents: number | null;
  stockholdersEquity: number | null;
};

/** One cash-flow period, as served when the endpoint includes the
 *  cashFlow series. Same null convention as the balance sheet. */
export type FinancialCashFlowPeriod = {
  period: string;
  label: string;
  date: string;
  operatingCashFlow: number | null;
  freeCashFlow: number | null;
  capitalExpenditure: number | null;
};

/** Quarterly/annual results + earnings surprise for one symbol, as
 *  served by GET /api/market/financials/:symbol. The backend serves
 *  the last 4 quarters (oldest → newest) — Yahoo caps the quarterly
 *  series at 4 — the last 4 fiscal years, and the last 4 quarters of
 *  surprise. `balanceSheet` / `cashFlow` are present only when Yahoo's
 *  coverage is adequate (a series may still be empty for one view:
 *  cash-flow quarterly is empty for some .NS names while annual is
 *  present). `unavailable` is true when Yahoo returned no results at
 *  all; `stale` means the document came from an expired cache. */
export type FinancialsResponse = {
  symbol: string;
  currency: string | null;
  asOf: string | null;
  quarterly: FinancialPeriod[];
  annual: FinancialPeriod[];
  /** The latest quarterly entry, or null when there is none. */
  latestQuarter: FinancialPeriod | null;
  surprise: EarningsSurpriseEntry[];
  beatMiss: FinancialBeatMiss;
  /** Only present when coverage is adequate; absent means unavailable. */
  balanceSheet?: {
    quarterly: FinancialBalanceSheetPeriod[];
    annual: FinancialBalanceSheetPeriod[];
  } | null;
  cashFlow?: {
    quarterly: FinancialCashFlowPeriod[];
    annual: FinancialCashFlowPeriod[];
  } | null;
  /** False when Yahoo reports no statement series for this symbol —
   *  the stock page then says so instead of rendering empty tables. */
  statementsAvailable: boolean;
  unavailable: boolean;
  stale: boolean;
  source: string;
};

/** An alert that fired on THIS overview load — the in-app notification. */
export type PriceAlert = {
  id: string;
  symbol: string;
  name: string | null;
  alertDirection: "above" | "below";
  alertPrice: number;
  /** The fresh price that crossed the target. */
  price: number;
  currency: string;
  firedAt: string;
};

/** An alert currently fired, as returned by GET /api/market/alerts. */
export type FiredAlert = {
  id: string;
  symbol: string;
  name: string | null;
  alertDirection: "above" | "below" | null;
  alertPrice: number | null;
  // Null when the currency is unknown (B26) — never a guessed ₹.
  currency: string | null;
  firedAt: string | null;
};

export type SectorAggregate = {
  sector: string;
  count: number;
  advancing: number;
  declining: number;
  unchanged: number;
  avgChangePercent: number | null;
};

/**
 * Groww Phase 4 (G17): the sector slug, mirroring the backend's
 * `sectorSlug()` in `apps/backend/src/market/nifty50.ts` exactly
 * (lowercase, every non-alphanumeric run becomes one dash, edge
 * dashes trimmed) — so the frontend's "View sector" links hit the
 * slugs `GET /api/market/sector/:slug` actually serves. "Oil, Gas &
 * Consumable Fuels" becomes "oil-gas-consumable-fuels", not
 * "oil-gas-and-consumable-fuels".
 */
export function sectorSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Groww Phase 4 (G17) — one constituent of `SectorDetailResponse`. */
export type SectorConstituent = {
  symbol: string;
  name: string;
  price: number | null;
  /** Day change in percent. */
  dayChange: number | null;
  pe: number | null;
  marketCap: number | null;
};

/** Groww Phase 4 (G17) — `GET /api/market/sector/:slug`. */
export type SectorDetailResponse = {
  slug: string;
  name: string;
  stockCount: number;
  /** Mean day change (%) over priced constituents; null when none priced. */
  avgDayChange: number | null;
  /** Mean trailing P/E over constituents that report one; null when none. */
  avgPe: number | null;
  advancing: number;
  declining: number;
  unchanged: number;
  constituents: SectorConstituent[];
  /** Equal-weighted mean constituent close per day (₹), last 30 days. */
  trend: { date: string; value: number }[];
  /** True when no cached history covers the sector at all. */
  trendUnavailable: boolean;
  source: string;
  fetchedAt: string;
};

/** Groww Phase 4 (G25) — one row of `MoversResponse`. */
export type MoversItem = {
  symbol: string;
  name: string | null;
  price: number | null;
  /** Day change in percent. */
  changePercent: number | null;
  volume: number | null;
  marketCap: number | null;
  currency: string;
};

/** Groww Phase 4 (G25) — `GET /api/market/movers`, top 10 per list. */
export type MoversResponse = {
  gainers: MoversItem[];
  losers: MoversItem[];
  mostActive: MoversItem[];
  /** Trending symbols only — Yahoo returns no prices for these. */
  trending: string[];
  source: string;
  /** True when Yahoo returned nothing and the lists are the NIFTY 50
   * universe top 10 (last known). */
  failedOpen: boolean;
  fetchedAt: string;
};

/** Groww Phase 4 (G24) — the news hub's deterministic categories. */
export type NewsHubCategory = "Markets" | "Earnings" | "Economy";

/** Groww Phase 4 (G24) — one item of `NewsHubResponse`. */
export type NewsHubItem = {
  title: string;
  publisher: string;
  link: string;
  publishedAt: string;
  symbol: string | null;
  category: NewsHubCategory;
  sentiment: {
    score: number;
    label: "positive" | "neutral" | "negative";
    matchedPositive: string[];
    matchedNegative: string[];
  };
};

/** Groww Phase 4 (G24) — `GET /api/market/news`, capped at 60 items. */
export type NewsHubResponse = {
  items: NewsHubItem[];
  counts: Record<NewsHubCategory | "All", number>;
  tickers: string[];
  fetchedAt: string;
  /** True when the hub served its 6h cache after a failed rebuild. */
  stale: boolean;
  source: string;
};

export type MarketBreadth = {
  advancing: number;
  declining: number;
  unchanged: number;
  priced: number;
  total: number;
  advanceDeclineRatio: number | null;
};

export type MarketStatusInfo = {
  state: "open" | "closed";
  label: string;
  nextOpen: string | null;
  nextClose: string | null;
  holidayToday: string | null;
  holidaysNote: string;
};

export type CalendarEvent = {
  date: string;
  endDate?: string;
  title: string;
  detail: string;
  source: string;
  expected: boolean;
};

export type PortfolioAnalytics = {
  return1mo: number | null;
  return3mo: number | null;
  return1y: number | null;
  volatilityPercent: number | null;
  maxDrawdownPercent: number | null;
  bestHolding: string | null;
  bestHoldingReturnPercent: number | null;
  worstHolding: string | null;
  worstHoldingReturnPercent: number | null;
  winRatePercent: number | null;
  pricedHoldings: number;
};

export type OverviewResponse = {
  indices: MarketQuote[];
  watchlist: {
    id: string;
    symbol: string;
    name: string | null;
    note: string | null;
    alertDirection: "above" | "below" | null;
    alertPrice: number | null;
    /** When the alert last fired; null when never fired or re-armed. */
    alertFiredAt: string | null;
    /** Named watchlist group (item 50); null = the default list. */
    groupName?: string | null;
    quote: MarketQuote | null;
  }[];
  /** Alerts that fired on this load (empty when nothing crossed). */
  alerts: PriceAlert[];
  unavailable: string[];
  /** NIFTY 50 universe quotes (items 36/37/38), when the backend serves them. */
  universe?: MarketQuote[];
  universeLabel?: string;
  universeSize?: number;
  sectors?: SectorAggregate[];
  breadth?: MarketBreadth;
  /** Live USD-INR quote (item 40); null when the rate is unavailable. */
  fx?: MarketQuote | null;
  marketStatus?: MarketStatusInfo;
};

export type Holding = {
  id: string;
  symbol: string;
  name: string | null;
  sector: string | null;
  quantity: number;
  buyPrice: number;
  buyDate: string;
  /** The currency the buy price is entered in (INR by default). */
  currency: string;
};

export type ValuedHolding = Holding & {
  currentPrice: number | null;
  currentValue: number | null;
  investedValue: number;
  gainLoss: number | null;
  gainLossPercent: number | null;
  /** Day P&L in money (null when no previous close was reported). */
  dayGainLoss?: number | null;
  /** Dividend yield as a fraction (0.019 = 1.9%); null when unknown. */
  dividendYield?: number | null;
  fetchedAt: string | null;
  stale: boolean;
  priced: boolean;
};

export type WatchlistItem = {
  id: string;
  symbol: string;
  name: string | null;
  /** Named watchlist group (item 50); null = the default list. */
  groupName?: string | null;
};

export type CurrencyTotals = {
  currency: string;
  totalValue: number;
  totalInvested: number;
  totalGainLoss: number;
  totalGainLossPercent: number;
};

/**
 * FX conversion of the per-currency totals to ₹ (item 17), as served
 * by the portfolio summary. `available` is false — and `totalsInr`
 * null — when a needed Yahoo FX rate could not be fetched: the page
 * then keeps the per-currency breakdown with an explicit note instead
 * of mixing currencies into one number. `rates` maps each converted
 * currency to its ₹ rate (e.g. { USD: 85 }); INR-only portfolios
 * carry no rates and no FX fetch.
 */
export type FxConversion = {
  available: boolean;
  rates: Record<string, number>;
  totalsInr: {
    totalValue: number;
    totalInvested: number;
    totalGainLoss: number;
    totalGainLossPercent: number;
    investedPriced: number;
    investedUnpriced: number;
  } | null;
};

/**
 * One component of the AI Portfolio Health Score (item 15): points
 * earned out of `max`, a one-line explanation, and `neutral` when the
 * component was scored at half-marks for missing data (no goals, no
 * volatility/beta, uncomparable currencies) rather than measured.
 */
export type PortfolioHealthComponent = {
  key: "diversification" | "concentration" | "volatility" | "goals";
  label: string;
  score: number;
  max: number;
  explanation: string;
  neutral: boolean;
};

/** The health score (item 15), as served by GET /api/portfolio/health.
 * `score` is null with `message` set when the portfolio has no priced
 * holdings — the honest empty state, never a guessed grade. */
export type PortfolioHealth = {
  score: number | null;
  components: PortfolioHealthComponent[];
  holdingsCount: number;
  pricedHoldings: number;
  goalsCount: number;
  asOf: string | null;
  message: string | null;
};

export type PortfolioSummary = {
  holdings: ValuedHolding[];
  totals: {
    totalValue: number;
    totalInvested: number;
    totalGainLoss: number;
    totalGainLossPercent: number;
    /**
     * Groww Phase 3 (G13): estimated annual dividend income (money,
     * same currency caveat as the totals above) and its yield on
     * current value (fraction, 0.0126 = 1.26%). Null when no priced
     * holding reports a dividend yield. Optional so the guest fixture
     * in lib/guest.ts keeps compiling untouched.
     */
    estimatedAnnualDividends?: number | null;
    estimatedDividendYield?: number | null;
  };
  /**
   * Per-currency totals, one entry per currency with priced holdings.
   * `totals` is the aggregate across currencies and is only meaningful
   * when every priced holding shares one currency — read this instead
   * whenever holdings span currencies.
   */
  totalsByCurrency?: CurrencyTotals[];
  sectors: { sector: string; value: number; weight: number }[];
  unavailable: string[];
  asOf: string | null;
  stale: boolean;
  /** Performance analytics (item 47); null when nothing is priced. */
  analytics?: PortfolioAnalytics | null;
  /**
   * FX conversion of the totals to ₹ (item 17). Optional so the guest
   * fixture in lib/guest.ts keeps compiling untouched — a missing
   * conversion reads as "no converted total", never as ₹0.
   */
  fxConversion?: FxConversion | null;
};

export const historyRanges = [
  { value: "1mo", label: "1M" },
  { value: "3mo", label: "3M" },
  { value: "6mo", label: "6M" },
  { value: "1y", label: "1Y" },
  // Groww Phase 3 (G8): 3Y is daily bars through the same history
  // path and 24h cache. 1D/1W intraday is deferred — it needs a new
  // intraday cache shape on the backend, not a range entry.
  { value: "3y", label: "3Y" },
  // "All" is the 5-year range — the longest history the chart draws.
  { value: "5y", label: "All" },
] as const;

export type HistoryRange = (typeof historyRanges)[number]["value"];

/**
 * Readiness concentration deduction for a largest-holding weight
 * (item 44): the same deterministic formula as
 * apps/backend/src/readiness/readiness.formula.ts — 15 points, full
 * marks at 20% or less, zero at 100%. The portfolio warning and the
 * readiness factor must agree, so both read this one function.
 */
export function concentrationDeduction(largestWeightPercent: number): {
  points: number;
  deduction: number;
} {
  const weight = Math.max(0, Math.min(1, largestWeightPercent / 100));
  const points =
    Math.round(15 * Math.max(0, Math.min(1, (1 - weight) / (1 - 0.2))) * 10) /
    10;
  return { points, deduction: Math.round((15 - points) * 10) / 10 };
}

/**
 * Freshness label for a fetched price (items 41/96): "2 min ago",
 * "Stale — 15+ min old" once the 15-minute Yahoo cache age passes.
 */
export function freshnessLabel(fetchedAt: string | null, now = Date.now()) {
  if (!fetchedAt) return "Freshness unknown";
  const ms = now - new Date(fetchedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "Just now";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 15) return `${minutes} min ago`;
  return `Stale — ${minutes} min old`;
}

/** "What changed" digest entries for the watchlist (item 57). */
export type DigestItem = {
  id: string;
  symbol: string;
  kind: "moved" | "high" | "low" | "alert";
  text: string;
};

const LAST_SEEN_KEY = "finverse-market-last-seen";

export function readLastSeen(): Record<string, { price: number | null }> {
  try {
    const raw = localStorage.getItem(LAST_SEEN_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, { price: number | null }>)
      : {};
  } catch {
    return {};
  }
}

export function writeLastSeen(
  quotes: { symbol: string; price: number | null }[],
) {
  try {
    const next: Record<string, { price: number | null }> = {};
    for (const q of quotes) next[q.symbol] = { price: q.price };
    localStorage.setItem(LAST_SEEN_KEY, JSON.stringify(next));
  } catch {
    // localStorage unavailable (private mode) — the digest just
    // recomputes from this visit; nothing else breaks.
  }
}

/** Digest: price moved >2% since last visit, or an alert fired. */
export function buildDigest(
  quotes: {
    symbol: string;
    price: number | null;
    changePercent: number | null;
  }[],
  lastSeen: Record<string, { price: number | null }>,
  firedSymbols: Set<string>,
): DigestItem[] {
  const items: DigestItem[] = [];
  for (const q of quotes) {
    if (firedSymbols.has(q.symbol)) {
      items.push({
        id: `alert-${q.symbol}`,
        symbol: q.symbol,
        kind: "alert",
        text: `${q.symbol} hit its price alert target.`,
      });
      continue;
    }
    const prev = lastSeen[q.symbol]?.price;
    if (q.price !== null && prev != null && prev > 0) {
      const move = ((q.price - prev) / prev) * 100;
      if (Math.abs(move) >= 2) {
        items.push({
          id: `move-${q.symbol}`,
          symbol: q.symbol,
          kind: "moved",
          text: `${q.symbol} moved ${move > 0 ? "+" : ""}${move.toFixed(1)}% since your last visit.`,
        });
      }
    }
  }
  return items;
}
export function todayIst(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const moneyFormats = new Map<string, Intl.NumberFormat>();
/**
 * The canonical money formatter. Recorded amounts and totals render
 * with 0 decimals by default; pass `decimals = 2` for per-unit prices
 * (see `formatPrice`). All other formatters delegate here so the same
 * figure never renders with different decimals on different surfaces.
 */
export function formatMoney(
  value: number,
  currency: string | null = "INR",
  decimals = 0,
) {
  // B26: an unknown currency renders as a plain number — never a
  // guessed ₹. Callers that know the currency pass it explicitly.
  if (currency == null) {
    return new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  }
  const key = `${currency}:${decimals}`;
  let formatter = moneyFormats.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    moneyFormats.set(key, formatter);
  }
  return formatter.format(value);
}

/** Per-unit prices always render with two decimals, in their currency. */
export function formatPrice(value: number, currency: string | null = "INR") {
  return formatMoney(value, currency, 2);
}

const compactFormats = new Map<string, Intl.NumberFormat>();
export function formatCompact(value: number, currency = "INR") {
  let formatter = compactFormats.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 2,
    });
    compactFormats.set(currency, formatter);
  }
  return formatter.format(value);
}

export function formatPercent(value: number, signed = true) {
  const sign = signed && value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

/**
 * Beat/miss count for an earnings-surprise series (Groww G14): how many
 * quarters beat the EPS estimate, out of how many quarters actually
 * carried a surprise value. Quarters without an estimate are skipped,
 * never counted as a miss.
 */
export function countSurpriseBeats(
  surprise: { surprisePct: number | null }[],
): { beats: number; defined: number } {
  let beats = 0;
  let defined = 0;
  for (const entry of surprise) {
    if (entry.surprisePct === null || entry.surprisePct === undefined) continue;
    defined += 1;
    if (entry.surprisePct > 0) beats += 1;
  }
  return { beats, defined };
}

const fetchedAtFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

export function formatFetchedAt(iso: string | null) {
  if (!iso) return "Unknown";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "Unknown"
    : `${fetchedAtFormat.format(date)} IST`;
}

/**
 * Dated cash flows for the portfolio's XIRR: every priced holding's buy
 * is an outflow on its buy date, and the holding's current value is an
 * inflow today. Unpriced holdings are excluded — their value is unknown,
 * and guessing would corrupt the rate.
 */
export function portfolioCashFlows(
  holdings: ValuedHolding[],
  today = todayIst(),
) {
  const flows: { amount: number; date: string }[] = [];
  for (const holding of holdings) {
    if (!holding.priced || holding.currentValue === null) continue;
    flows.push({ amount: -holding.investedValue, date: holding.buyDate });
    flows.push({ amount: holding.currentValue, date: today });
  }
  return flows;
}

/** The earliest buy date across priced holdings, for the portfolio CAGR. */
export function earliestBuyDate(holdings: ValuedHolding[]) {
  let earliest: string | null = null;
  for (const holding of holdings) {
    if (!holding.priced) continue;
    if (earliest === null || holding.buyDate < earliest) {
      earliest = holding.buyDate;
    }
  }
  return earliest;
}

/**
 * Per-currency totals from priced holdings, computed from the holdings
 * themselves so mixed-currency portfolios never silently add USD and INR
 * together. One entry per currency with priced holdings, sorted by
 * currency code; empty when nothing is priced.
 */
export function totalsByCurrency(holdings: ValuedHolding[]): CurrencyTotals[] {
  const byCurrency = new Map<string, CurrencyTotals>();
  for (const holding of holdings) {
    if (!holding.priced || holding.currentValue === null) continue;
    const currency = holding.currency ?? "INR";
    const entry = byCurrency.get(currency) ?? {
      currency,
      totalValue: 0,
      totalInvested: 0,
      totalGainLoss: 0,
      totalGainLossPercent: 0,
    };
    entry.totalValue =
      Math.round((entry.totalValue + holding.currentValue) * 100) / 100;
    entry.totalInvested =
      Math.round((entry.totalInvested + holding.investedValue) * 100) / 100;
    entry.totalGainLoss =
      Math.round((entry.totalGainLoss + (holding.gainLoss ?? 0)) * 100) / 100;
    byCurrency.set(currency, entry);
  }
  for (const entry of byCurrency.values()) {
    entry.totalGainLossPercent =
      entry.totalInvested === 0
        ? 0
        : Math.round((entry.totalGainLoss / entry.totalInvested) * 100 * 100) /
          100;
  }
  return [...byCurrency.values()].sort((a, b) =>
    a.currency.localeCompare(b.currency),
  );
}
