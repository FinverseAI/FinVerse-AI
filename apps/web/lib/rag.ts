/**
 * Shared types and pure helpers for the Phase 2 RAG features — News &
 * Sentiment and the Smart Stock Screener. The backend answers in these
 * shapes (apps/backend/src/rag/rag.service.ts); the client validates with
 * isNewsResponse / isScreenResponse before rendering, so a backend drift
 * fails loudly instead of rendering half a response.
 */

import { formatPrice } from "./market.ts";

export type SentimentLabel = "positive" | "negative" | "neutral";

export interface SentimentResult {
  score: number;
  label: SentimentLabel;
  matchedPositive: string[];
  matchedNegative: string[];
}

export interface SentimentAggregate {
  score: number;
  label: SentimentLabel;
  positive: number;
  negative: number;
  neutral: number;
}

export interface NewsArticle {
  title: string;
  publisher: string;
  publishedAt: string;
  url: string;
  sentiment: SentimentResult;
  /** Source symbol of the headline, when the feed that served it is
   * known (Groww Phase 3, G15: the overview rail needs it for the
   * headline-summary call). Absent on per-stock feeds, where the
   * symbol is the page's own. */
  symbol?: string;
}

export interface NewsResponse {
  symbol: string;
  articles: NewsArticle[];
  overall: SentimentAggregate;
  available: boolean;
  reason: string | null;
  fetchedAt: string;
}

export type ScreenerTrend =
  | "above-sma20"
  | "below-sma20"
  | "above-sma50"
  | "below-sma50"
  | "golden-cross"
  | "death-cross";

export const TREND_OPTIONS: Array<{ value: ScreenerTrend; label: string }> = [
  { value: "above-sma20", label: "Price above 20-day average" },
  { value: "below-sma20", label: "Price below 20-day average" },
  { value: "above-sma50", label: "Price above 50-day average" },
  { value: "below-sma50", label: "Price below 50-day average" },
  { value: "golden-cross", label: "Golden cross (20-day above 50-day)" },
  { value: "death-cross", label: "Death cross (20-day below 50-day)" },
];

/**
 * Groww Phase 2 (G3) — screener universes. The backend screen() takes
 * `universe` verbatim; `mine` is holdings + watchlist, `all` is the
 * all-listed universe hard-capped at the top 500 by market cap.
 */
export type ScreenerUniverse = "nifty50" | "nifty100" | "all" | "mine";

export const SCREENER_UNIVERSES: Array<{
  value: ScreenerUniverse;
  label: string;
}> = [
  { value: "nifty50", label: "NIFTY 50" },
  { value: "nifty100", label: "NIFTY 100" },
  { value: "all", label: "All listed" },
  { value: "mine", label: "My holdings+watchlist" },
];

export function isScreenerUniverse(value: string): value is ScreenerUniverse {
  return SCREENER_UNIVERSES.some((option) => option.value === value);
}

/**
 * Index filter (G3) — the wire codes the backend screen() validates.
 * The value sent is the code ("NIFTY50"); the label shown is the
 * human-readable name ("NIFTY 50").
 */
export type ScreenerIndex = "NIFTY50" | "NIFTY100" | "SENSEX" | "NIFTYBANK";

export const SCREENER_INDEXES: Array<{
  value: ScreenerIndex;
  label: string;
}> = [
  { value: "NIFTY50", label: "NIFTY 50" },
  { value: "NIFTY100", label: "NIFTY 100" },
  { value: "SENSEX", label: "SENSEX" },
  { value: "NIFTYBANK", label: "NIFTY Bank" },
];

export function isScreenerIndex(value: string): value is ScreenerIndex {
  return SCREENER_INDEXES.some((option) => option.value === value);
}

export interface ScreenFilters {
  universe?: ScreenerUniverse;
  index?: ScreenerIndex;
  symbols?: string[];
  minPrice?: number;
  maxPrice?: number;
  minMarketCapCr?: number;
  maxMarketCapCr?: number;
  minRsi?: number;
  maxRsi?: number;
  minPe?: number;
  maxPe?: number;
  minDividendYield?: number;
  maxDividendYield?: number;
  minChange1mo?: number;
  maxChange1mo?: number;
  /**
   * G3 wire names — exactly the input contract the backend screen()
   * validates: roeMin, debtEquityMax, volumeMin, week52PositionMin,
   * week52PositionMax, pegMax. Do not rename these without the backend.
   */
  /** Minimum return on equity (%, G3). */
  roeMin?: number;
  /** Maximum debt / equity (G3). */
  debtEquityMax?: number;
  /** Minimum day volume in shares (G3). */
  volumeMin?: number;
  /** Minimum position in the 52-week range, 0–100% (G3). */
  week52PositionMin?: number;
  /** Maximum position in the 52-week range, 0–100% (G3). */
  week52PositionMax?: number;
  /** Maximum PEG ratio (G3). */
  pegMax?: number;
  trend?: ScreenerTrend;
  sector?: string;
  sectors?: string[];
  limit?: number;
}

export interface ScreenedStock {
  symbol: string;
  name: string | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  currency?: string;
  fetchedAt?: string | null;
  price: number | null;
  changePercent: number | null;
  marketCap: number | null;
  trailingPE: number | null;
  sector: string | null;
  rsi14: number | null;
  sma20: number | null;
  sma50: number | null;
  change1moPercent: number | null;
  stale: boolean;
  /** Day volume, when the backend reported it. */
  volume?: number | null;
  /** Dividend yield as a fraction (0.019 = 1.9%). */
  dividendYield?: number | null;
  /** Return on equity (%, G3) — only when the backend reported it. */
  returnOnEquity?: number | null;
  /** Debt / equity (G3) — only when the backend reported it. */
  debtEquity?: number | null;
  /** PEG ratio (G3) — only when the backend reported it. */
  pegRatio?: number | null;
}

export interface ScreenResponse {
  filters: ScreenFilters;
  universe: string[];
  matches: ScreenedStock[];
  unavailable: string[];
  evaluatedAt: string;
  universeLabel?: string;
  universeDegraded?: boolean;
  /** Universe size as reported by the backend (G3); falls back to universe.length. */
  universeSize?: number;
  /** True when Yahoo failed and the backend fell back to NIFTY 50 (G3). */
  failedOpen?: boolean;
}

/**
 * Position of the price inside its 52-week range, 0–100. Null when the
 * price or either end of the range is missing, or the range is flat —
 * so a stock with no range data can never pass a 52-week filter.
 */
export function fiftyTwoWeekPosition(stock: ScreenedStock): number | null {
  const { price, fiftyTwoWeekHigh, fiftyTwoWeekLow } = stock;
  if (
    price === null ||
    fiftyTwoWeekHigh === null ||
    fiftyTwoWeekHigh === undefined ||
    fiftyTwoWeekLow === null ||
    fiftyTwoWeekLow === undefined ||
    fiftyTwoWeekHigh <= fiftyTwoWeekLow
  )
    return null;
  return (
    ((price - fiftyTwoWeekLow) / (fiftyTwoWeekHigh - fiftyTwoWeekLow)) * 100
  );
}

/**
 * Match explanations (item 54): why a row matched — the passing filters
 * with their actual values. A filter the stock has no value for never
 * appears as a pass.
 */
export function explainMatch(
  stock: ScreenedStock,
  filters: ScreenFilters,
): string[] {
  const reasons: string[] = [];
  const within = (value: number | null, min?: number, max?: number) =>
    value !== null &&
    (min === undefined || value >= min) &&
    (max === undefined || value <= max);
  if (
    (filters.minPrice !== undefined || filters.maxPrice !== undefined) &&
    within(stock.price, filters.minPrice, filters.maxPrice)
  )
    reasons.push(`Price ${formatPrice(stock.price!, stock.currency)} in range`);
  if (
    (filters.minMarketCapCr !== undefined ||
      filters.maxMarketCapCr !== undefined) &&
    stock.marketCap !== null &&
    within(
      stock.marketCap / 1e7,
      filters.minMarketCapCr,
      filters.maxMarketCapCr,
    )
  )
    reasons.push(
      `Market cap ${formatMarketCapCrore(stock.marketCap)} in range`,
    );
  if (
    (filters.minPe !== undefined || filters.maxPe !== undefined) &&
    within(stock.trailingPE, filters.minPe, filters.maxPe)
  )
    reasons.push(`P/E ${stock.trailingPE!.toFixed(1)} in range`);
  if (
    (filters.minDividendYield !== undefined ||
      filters.maxDividendYield !== undefined) &&
    stock.dividendYield !== null &&
    stock.dividendYield !== undefined &&
    within(
      stock.dividendYield * 100,
      filters.minDividendYield,
      filters.maxDividendYield,
    )
  )
    reasons.push(
      `Dividend yield ${(stock.dividendYield * 100).toFixed(1)}% in range`,
    );
  if (
    (filters.minRsi !== undefined || filters.maxRsi !== undefined) &&
    within(stock.rsi14, filters.minRsi, filters.maxRsi)
  )
    reasons.push(`RSI ${stock.rsi14!.toFixed(0)} in range`);
  if (
    (filters.minChange1mo !== undefined ||
      filters.maxChange1mo !== undefined) &&
    within(stock.change1moPercent, filters.minChange1mo, filters.maxChange1mo)
  )
    reasons.push(
      `1-month change ${stock.change1moPercent!.toFixed(1)}% in range`,
    );
  if (
    filters.roeMin !== undefined &&
    stock.returnOnEquity !== null &&
    stock.returnOnEquity !== undefined &&
    stock.returnOnEquity >= filters.roeMin
  )
    reasons.push(`ROE ${stock.returnOnEquity.toFixed(1)}% at or above minimum`);
  if (
    filters.debtEquityMax !== undefined &&
    stock.debtEquity !== null &&
    stock.debtEquity !== undefined &&
    stock.debtEquity <= filters.debtEquityMax
  )
    reasons.push(
      `Debt/equity ${stock.debtEquity.toFixed(2)} at or below maximum`,
    );
  if (
    filters.volumeMin !== undefined &&
    stock.volume !== null &&
    stock.volume !== undefined &&
    stock.volume >= filters.volumeMin
  )
    reasons.push(
      `Volume ${stock.volume.toLocaleString("en-IN")} at or above minimum`,
    );
  if (
    filters.pegMax !== undefined &&
    stock.pegRatio !== null &&
    stock.pegRatio !== undefined &&
    stock.pegRatio <= filters.pegMax
  )
    reasons.push(`PEG ${stock.pegRatio.toFixed(2)} at or below maximum`);
  const position52w = fiftyTwoWeekPosition(stock);
  if (
    (filters.week52PositionMin !== undefined ||
      filters.week52PositionMax !== undefined) &&
    within(position52w, filters.week52PositionMin, filters.week52PositionMax)
  )
    reasons.push(`52-week position ${position52w!.toFixed(0)}% in range`);
  if (filters.sector && stock.sector === filters.sector)
    reasons.push(`Sector: ${stock.sector}`);
  if (filters.sectors && stock.sector && filters.sectors.includes(stock.sector))
    reasons.push(`Sector: ${stock.sector}`);
  if (filters.trend) {
    const label =
      TREND_OPTIONS.find((o) => o.value === filters.trend)?.label ??
      filters.trend;
    reasons.push(label);
  }
  return reasons;
}

/** Preset screens (item 53) as filter sets over the backend universe. */
export const SCREENER_PRESETS: { name: string; filters: ScreenFilters }[] = [
  { name: "Value", filters: { maxPe: 25, minDividendYield: 1 } },
  { name: "Growth", filters: { minChange1mo: 5 } },
  { name: "Dividend", filters: { minDividendYield: 2 } },
  { name: "Momentum", filters: { minRsi: 55, maxRsi: 75, minChange1mo: 3 } },
  { name: "52-week highs", filters: { minChange1mo: 8 } },
  { name: "52-week lows", filters: { maxChange1mo: -8 } },
];

/** The screener form keeps every field as a string; this builds the payload. */
export interface ScreenerFormState {
  universe: string;
  index: string;
  minPrice: string;
  maxPrice: string;
  minMarketCapCr: string;
  maxMarketCapCr: string;
  minRsi: string;
  maxRsi: string;
  minPe: string;
  maxPe: string;
  minDividendYield: string;
  maxDividendYield: string;
  minChange1mo: string;
  maxChange1mo: string;
  roeMin: string;
  debtEquityMax: string;
  volumeMin: string;
  week52PositionMin: string;
  week52PositionMax: string;
  pegMax: string;
  trend: string;
  sector: string;
  limit: string;
}

export const EMPTY_SCREENER_FORM: ScreenerFormState = {
  // NIFTY 50 is today's default universe — the standard snapshot path.
  universe: "nifty50",
  index: "",
  minPrice: "",
  maxPrice: "",
  minMarketCapCr: "",
  maxMarketCapCr: "",
  minRsi: "",
  maxRsi: "",
  minPe: "",
  maxPe: "",
  minDividendYield: "",
  maxDividendYield: "",
  minChange1mo: "",
  maxChange1mo: "",
  roeMin: "",
  debtEquityMax: "",
  volumeMin: "",
  week52PositionMin: "",
  week52PositionMax: "",
  pegMax: "",
  trend: "",
  sector: "",
  limit: "",
};

/** Blank or non-numeric input is omitted from the filters, never sent as 0. */
export function parseOptionalNumber(value: string): number | undefined {
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function buildScreenFilters(form: ScreenerFormState): ScreenFilters {
  const filters: ScreenFilters = {};
  // Only the numeric filter keys: symbols/trend/sector are handled below.
  type NumericFilterKey =
    | "minPrice"
    | "maxPrice"
    | "minMarketCapCr"
    | "maxMarketCapCr"
    | "minRsi"
    | "maxRsi"
    | "minPe"
    | "maxPe"
    | "minDividendYield"
    | "maxDividendYield"
    | "minChange1mo"
    | "maxChange1mo"
    | "roeMin"
    | "debtEquityMax"
    | "volumeMin"
    | "week52PositionMin"
    | "week52PositionMax"
    | "pegMax"
    | "limit";
  const numeric: Array<[NumericFilterKey, string]> = [
    ["minPrice", form.minPrice],
    ["maxPrice", form.maxPrice],
    ["minMarketCapCr", form.minMarketCapCr],
    ["maxMarketCapCr", form.maxMarketCapCr],
    ["minRsi", form.minRsi],
    ["maxRsi", form.maxRsi],
    ["minPe", form.minPe],
    ["maxPe", form.maxPe],
    ["minDividendYield", form.minDividendYield],
    ["maxDividendYield", form.maxDividendYield],
    ["minChange1mo", form.minChange1mo],
    ["maxChange1mo", form.maxChange1mo],
    ["roeMin", form.roeMin],
    ["debtEquityMax", form.debtEquityMax],
    ["volumeMin", form.volumeMin],
    ["week52PositionMin", form.week52PositionMin],
    ["week52PositionMax", form.week52PositionMax],
    ["pegMax", form.pegMax],
    ["limit", form.limit],
  ];
  for (const [key, raw] of numeric) {
    const value = parseOptionalNumber(raw);
    if (value !== undefined) filters[key] = value;
  }
  if (isScreenerUniverse(form.universe)) filters.universe = form.universe;
  if (isScreenerIndex(form.index)) filters.index = form.index;
  const trend = TREND_OPTIONS.find((option) => option.value === form.trend);
  if (trend) filters.trend = trend.value;
  const sector = form.sector.trim();
  if (sector !== "") filters.sector = sector;
  return filters;
}

const FORM_KEYS = Object.keys(
  EMPTY_SCREENER_FORM,
) as (keyof ScreenerFormState)[];

/**
 * Shareable-URL round-trip for the screener form (item 53): every form
 * key — universe, index and the G3 bounds included — lives in the URL,
 * so copying the address bar shares the screen and the back button
 * restores it. A shared URL with a junk universe/index falls back to
 * the default instead of rendering with no chip selected.
 */
export function screenerFormFromParams(
  params: URLSearchParams,
): ScreenerFormState {
  const form = { ...EMPTY_SCREENER_FORM };
  for (const key of FORM_KEYS) {
    const value = params.get(key);
    if (value !== null) form[key] = value;
  }
  if (!isScreenerUniverse(form.universe)) form.universe = "nifty50";
  if (form.index !== "" && !isScreenerIndex(form.index)) form.index = "";
  return form;
}

export function screenerFormToParams(
  form: ScreenerFormState,
  sectors: string[],
): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of FORM_KEYS) {
    const value = form[key].trim();
    if (value !== "") params.set(key, value);
  }
  if (sectors.length > 0) params.set("sectors", sectors.join(","));
  return params;
}

const newsDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "2026-11-18T10:00:00Z" → "18 Nov 2026"; an unparseable value passes through. */
export function formatNewsDate(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : newsDate.format(parsed);
}

const croreFormat = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

/** A market cap in rupees, shown in crore (₹17,60,000 crore). */
export function formatMarketCapCrore(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "";
  return `₹${croreFormat.format(value / 10_000_000)} crore`;
}

/** The text colour for a sentiment label. */
export function sentimentTextClass(label: SentimentLabel): string {
  if (label === "positive") return "text-dash-accent";
  if (label === "negative") return "text-dash-red";
  return "text-dash-muted";
}

/** "Positive · 2 of 5 articles" — the one-line overall-sentiment summary. */
export function formatSentimentSummary(overall: SentimentAggregate): string {
  const total = overall.positive + overall.negative + overall.neutral;
  const label = overall.label.charAt(0).toUpperCase() + overall.label.slice(1);
  if (total === 0) return "No articles to score yet.";
  const share =
    overall.label === "positive"
      ? overall.positive
      : overall.label === "negative"
        ? overall.negative
        : overall.neutral;
  return `${label} · ${share} of ${total} article${total === 1 ? "" : "s"}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSentimentLabel(value: unknown): value is SentimentLabel {
  return value === "positive" || value === "negative" || value === "neutral";
}

function isSentimentResult(value: unknown): value is SentimentResult {
  if (!isRecord(value)) return false;
  if (typeof value.score !== "number") return false;
  if (!isSentimentLabel(value.label)) return false;
  if (!Array.isArray(value.matchedPositive)) return false;
  if (!Array.isArray(value.matchedNegative)) return false;
  return true;
}

export function isNewsResponse(value: unknown): value is NewsResponse {
  if (!isRecord(value)) return false;
  if (typeof value.symbol !== "string") return false;
  if (!Array.isArray(value.articles)) return false;
  if (!isRecord(value.overall)) return false;
  if (typeof value.overall.score !== "number") return false;
  if (!isSentimentLabel(value.overall.label)) return false;
  if (typeof value.overall.positive !== "number") return false;
  if (typeof value.overall.negative !== "number") return false;
  if (typeof value.overall.neutral !== "number") return false;
  if (typeof value.available !== "boolean") return false;
  if (typeof value.reason !== "string" && value.reason !== null) return false;
  if (typeof value.fetchedAt !== "string") return false;
  for (const article of value.articles) {
    if (!isRecord(article)) return false;
    if (typeof article.title !== "string") return false;
    if (typeof article.publisher !== "string") return false;
    if (typeof article.publishedAt !== "string") return false;
    if (typeof article.url !== "string") return false;
    if (!isSentimentResult(article.sentiment)) return false;
  }
  return true;
}

export function isScreenResponse(value: unknown): value is ScreenResponse {
  if (!isRecord(value)) return false;
  if (!isRecord(value.filters)) return false;
  if (!Array.isArray(value.universe)) return false;
  if (!Array.isArray(value.matches)) return false;
  if (!Array.isArray(value.unavailable)) return false;
  if (typeof value.evaluatedAt !== "string") return false;
  if (
    value.universeLabel !== undefined &&
    typeof value.universeLabel !== "string"
  )
    return false;
  if (
    value.universeDegraded !== undefined &&
    typeof value.universeDegraded !== "boolean"
  )
    return false;
  if (
    value.universeSize !== undefined &&
    typeof value.universeSize !== "number"
  )
    return false;
  if (value.failedOpen !== undefined && typeof value.failedOpen !== "boolean")
    return false;
  for (const match of value.matches) {
    if (!isRecord(match)) return false;
    if (typeof match.symbol !== "string") return false;
    if (match.name !== null && typeof match.name !== "string") return false;
    if (match.price !== null && typeof match.price !== "number") return false;
    if (match.changePercent !== null && typeof match.changePercent !== "number")
      return false;
    if (match.marketCap !== null && typeof match.marketCap !== "number")
      return false;
    if (match.trailingPE !== null && typeof match.trailingPE !== "number")
      return false;
    if (match.sector !== null && typeof match.sector !== "string") return false;
    if (match.rsi14 !== null && typeof match.rsi14 !== "number") return false;
    if (match.sma20 !== null && typeof match.sma20 !== "number") return false;
    if (match.sma50 !== null && typeof match.sma50 !== "number") return false;
    if (
      match.change1moPercent !== null &&
      typeof match.change1moPercent !== "number"
    )
      return false;
    if (typeof match.stale !== "boolean") return false;
  }
  return true;
}

export function filterSnapshot(
  snapshot: ScreenResponse,
  filters: ScreenFilters,
) {
  function inRange(value: number | null, min?: number, max?: number) {
    if (min === undefined && max === undefined) return true;
    return (
      value !== null &&
      value >= (min ?? -Infinity) &&
      value <= (max ?? Infinity)
    );
  }
  const matches = snapshot.matches.filter((stock) => {
    const inRupees = !stock.currency || stock.currency === "INR";
    const crore =
      inRupees && stock.marketCap !== null
        ? stock.marketCap / 10_000_000
        : null;
    if (
      !inRange(
        inRupees ? stock.price : null,
        filters.minPrice,
        filters.maxPrice,
      ) ||
      !inRange(crore, filters.minMarketCapCr, filters.maxMarketCapCr) ||
      !inRange(stock.rsi14, filters.minRsi, filters.maxRsi) ||
      !inRange(stock.trailingPE, filters.minPe, filters.maxPe) ||
      !inRange(
        stock.change1moPercent,
        filters.minChange1mo,
        filters.maxChange1mo,
      ) ||
      !inRange(
        stock.dividendYield !== null && stock.dividendYield !== undefined
          ? stock.dividendYield * 100
          : null,
        filters.minDividendYield,
        filters.maxDividendYield,
      ) ||
      // G3 filters: a stock with no value for a constraining filter
      // cannot pass it — the same rule as every filter above.
      !inRange(stock.returnOnEquity ?? null, filters.roeMin, undefined) ||
      !inRange(stock.debtEquity ?? null, undefined, filters.debtEquityMax) ||
      !inRange(stock.volume ?? null, filters.volumeMin, undefined) ||
      !inRange(
        fiftyTwoWeekPosition(stock),
        filters.week52PositionMin,
        filters.week52PositionMax,
      ) ||
      !inRange(stock.pegRatio ?? null, undefined, filters.pegMax) ||
      (filters.sectors !== undefined &&
        filters.sectors.length > 0 &&
        !filters.sectors.some(
          (sector) => sector.toLowerCase() === stock.sector?.toLowerCase(),
        )) ||
      (filters.sector &&
        filters.sector.toLowerCase() !== stock.sector?.toLowerCase())
    )
      return false;
    const { price, sma20, sma50 } = stock;
    switch (filters.trend) {
      case "above-sma20":
        return price !== null && sma20 !== null && price > sma20;
      case "below-sma20":
        return price !== null && sma20 !== null && price < sma20;
      case "above-sma50":
        return price !== null && sma50 !== null && price > sma50;
      case "below-sma50":
        return price !== null && sma50 !== null && price < sma50;
      case "golden-cross":
        return sma20 !== null && sma50 !== null && sma20 > sma50;
      case "death-cross":
        return sma20 !== null && sma50 !== null && sma20 < sma50;
      default:
        return true;
    }
  });
  return { ...snapshot, filters, matches: matches.slice(0, filters.limit) };
}
