import { BadRequestException } from '@nestjs/common';

/**
 * A tradable symbol: letters, digits and the punctuation Yahoo uses for
 * indices (^NSEI), exchanges (RELIANCE.NS), share classes (BRK-B),
 * currency pairs (USDINR=X) and ampersands in company names (M&M.NS —
 * a NIFTY 50 constituent, so the overview universe needs it). Normalised
 * to upper case.
 */
const symbolPattern = /^[A-Z0-9.^=&-]{1,20}$/;

export const historyRanges = ['1mo', '3mo', '6mo', '1y', '3y', '5y'] as const;
export type HistoryRange = (typeof historyRanges)[number];

export const rangeDays: Record<HistoryRange, number> = {
  '1mo': 30,
  '3mo': 90,
  '6mo': 180,
  '1y': 365,
  // G8 (Groww gap audit, Phase 3): 3Y is daily bars from the same
  // chart call and the same 24h cache — only a new range entry, no
  // new data path. Intraday 1D/1W is deferred (see market.service.ts
  // history()): Prisma MarketHistory is keyed by daily bars, so
  // intraday needs a new cache shape, not a param change.
  '3y': 1095,
  '5y': 1825,
};

function record(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('Send a valid record.');
  }
  return input as Record<string, unknown>;
}

function optionalText(value: unknown, max: number, label: string) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.trim().length > max) {
    throw new BadRequestException(
      `Keep the ${label} to ${max} characters or fewer.`,
    );
  }
  const trimmed = value.trim();
  return trimmed || null;
}

function price(value: unknown) {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    !/^-?\d+(\.\d{1,2})?$/.test(String(value)) ||
    !Number.isFinite(Number(value)) ||
    Math.abs(Number(value)) > 100000000 ||
    Number(value) <= 0
  ) {
    throw new BadRequestException(
      'Enter a valid price with at most two decimal places.',
    );
  }
  return Number(value).toFixed(2);
}

function quantity(value: unknown) {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    !/^\d+(\.\d{1,4})?$/.test(String(value)) ||
    !Number.isFinite(Number(value)) ||
    Number(value) <= 0 ||
    Number(value) > 1000000000
  ) {
    throw new BadRequestException(
      'Enter a quantity greater than zero with at most four decimal places.',
    );
  }
  return Number(value).toFixed(4);
}

function date(value: unknown, allowFuture: boolean) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException('Enter a valid date.');
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value ||
    value < '1900-01-01' ||
    value > '9999-12-31'
  ) {
    throw new BadRequestException('Enter a valid date.');
  }
  if (!allowFuture) {
    // IST-pinned "today": the UTC date runs a day behind IST between
    // 00:00 and 05:30, so a UTC today would reject a legitimate
    // IST-today purchase late at night.
    if (value > todayIst()) {
      throw new BadRequestException('The date cannot be in the future.');
    }
  }
  return parsed;
}

/** Today's date in IST (Asia/Kolkata), as YYYY-MM-DD. */
function todayIst(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * The currency a holding's buy price is entered in. Defaults to INR for
 * holdings saved before the field existed; any three-letter code is
 * accepted so a holding can match its quote's currency.
 */
function currency(value: unknown) {
  if (value === undefined || value === null) return 'INR';
  if (typeof value !== 'string' || !/^[A-Za-z]{3}$/.test(value.trim())) {
    throw new BadRequestException(
      'Choose a three-letter currency code, for example INR or USD.',
    );
  }
  return value.trim().toUpperCase();
}

export function normalizeSymbol(value: unknown) {
  if (typeof value !== 'string') {
    throw new BadRequestException('Enter a valid symbol.');
  }
  const symbol = value.trim().toUpperCase();
  if (!symbolPattern.test(symbol)) {
    throw new BadRequestException('Enter a valid symbol.');
  }
  return symbol;
}

export function validateRange(value: unknown): HistoryRange {
  if (
    typeof value === 'string' &&
    (historyRanges as readonly string[]).includes(value)
  ) {
    return value as HistoryRange;
  }
  return '1y';
}

export function validateSearchQuery(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) {
    throw new BadRequestException('Enter a search query up to 100 characters.');
  }
  return value.trim();
}

export function validateHolding(input: unknown) {
  const body = record(input);
  return {
    symbol: normalizeSymbol(body.symbol),
    name: optionalText(body.name, 120, 'company name'),
    sector: optionalText(body.sector, 80, 'sector'),
    quantity: quantity(body.quantity),
    buy_price: price(body.buyPrice),
    buy_date: date(body.buyDate, false),
    currency: currency(body.currency),
  };
}

export function validateWatchlistItem(input: unknown) {
  const body = record(input);
  return {
    symbol: normalizeSymbol(body.symbol),
    name: optionalText(body.name, 120, 'company name'),
    // Named watchlist group (item 50): a short list name, or null for
    // the default list. Stored on the item; groups are derived by
    // grouping items, so no separate group table is needed.
    group_name: optionalText(body.group ?? body.groupName, 40, 'list name'),
  };
}

export function validateWatchSettings(input: unknown) {
  const body = record(input);
  const note = optionalText(body.note, 500, 'watchlist note');
  const group_name = optionalText(
    body.group ?? body.groupName,
    40,
    'list name',
  );
  if (body.alertDirection == null && body.alertPrice == null) {
    return { note, group_name, alert_direction: null, alert_price: null };
  }
  if (body.alertDirection !== 'above' && body.alertDirection !== 'below') {
    throw new BadRequestException('Choose an above or below price alert.');
  }
  return {
    note,
    group_name,
    alert_direction: body.alertDirection,
    alert_price: price(body.alertPrice),
  };
}

export type ScreenUniverse = 'nifty50' | 'nifty100' | 'all' | 'mine';
export type ScreenIndex = 'NIFTY 50' | 'NIFTY 100' | 'SENSEX' | 'NIFTY Bank';

export type ScreenFilters = {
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
  trend?:
    | 'above-sma20'
    | 'below-sma20'
    | 'above-sma50'
    | 'below-sma50'
    | 'golden-cross'
    | 'death-cross';
  sectors?: string[];
  limit?: number;
  // G3 screener universes: 'mine' is holdings + watchlist, 'all' is the
  // top 500 NSE stocks by market cap. 'nifty100' is the curated
  // NIFTY 50 + NIFTY Next 50 union (98 unique symbols, nifty50.ts).
  universe?: ScreenUniverse;
  // Index filter: NIFTY 50 / NIFTY 100 / SENSEX / NIFTY Bank, all
  // curated in nifty50.ts.
  index?: ScreenIndex;
  // G3 filters from already-wired profile fields: ROE and debt/equity
  // from financialData, PEG from defaultKeyStatistics; volume from the
  // quote. ROE is percent (15 = 15%); 52-week position arrives as
  // percent 0–100 and is stored as a 0–1 fraction of the 52-week
  // range (converted at the end of validateScreenFilters).
  roeMin?: number;
  debtEquityMax?: number;
  volumeMin?: number;
  week52PositionMin?: number;
  week52PositionMax?: number;
  pegMax?: number;
};

const TRENDS = new Set([
  'above-sma20',
  'below-sma20',
  'above-sma50',
  'below-sma50',
  'golden-cross',
  'death-cross',
]);

function screenNumber(value: unknown, label: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num))
    throw new BadRequestException(`${label} must be a number.`);
  return num;
}

/** Backend screener filters (item 53 + Groww G3): every bound is optional. */
export function validateScreenFilters(input: unknown): ScreenFilters {
  const body = record(input ?? {});
  const filters: ScreenFilters = {
    minPrice: screenNumber(body.minPrice, 'Min price'),
    maxPrice: screenNumber(body.maxPrice, 'Max price'),
    minMarketCapCr: screenNumber(body.minMarketCapCr, 'Min market cap'),
    maxMarketCapCr: screenNumber(body.maxMarketCapCr, 'Max market cap'),
    minRsi: screenNumber(body.minRsi, 'Min RSI'),
    maxRsi: screenNumber(body.maxRsi, 'Max RSI'),
    minPe: screenNumber(body.minPe, 'Min P/E'),
    maxPe: screenNumber(body.maxPe, 'Max P/E'),
    minDividendYield: screenNumber(body.minDividendYield, 'Min dividend yield'),
    maxDividendYield: screenNumber(body.maxDividendYield, 'Max dividend yield'),
    minChange1mo: screenNumber(body.minChange1mo, 'Min 1-month change'),
    maxChange1mo: screenNumber(body.maxChange1mo, 'Max 1-month change'),
    // G3: ROE (percent) / debt-equity / volume / 52-week position
    // (percent) / PEG.
    roeMin: screenNumber(body.roeMin, 'Min ROE'),
    debtEquityMax: screenNumber(body.debtEquityMax, 'Max debt/equity'),
    volumeMin: screenNumber(body.volumeMin, 'Min volume'),
    week52PositionMin: screenNumber(
      body.week52PositionMin,
      'Min 52-week position',
    ),
    week52PositionMax: screenNumber(
      body.week52PositionMax,
      'Max 52-week position',
    ),
    pegMax: screenNumber(body.pegMax, 'Max PEG'),
  };
  // G3 universe: an unknown value is ignored (today's default).
  if (typeof body.universe === 'string') {
    const universe = body.universe.trim().toLowerCase();
    if (
      universe === 'nifty50' ||
      universe === 'nifty100' ||
      universe === 'all' ||
      universe === 'mine'
    ) {
      filters.universe = universe;
    }
  }
  // G3 index filter: NIFTY 50 / NIFTY 100 / SENSEX / NIFTY Bank, all
  // curated in nifty50.ts. The frontend sends the wire codes
  // (NIFTY50, NIFTY100, SENSEX, NIFTYBANK); the spaced labels are
  // accepted too.
  if (typeof body.index === 'string' && body.index.trim()) {
    const labels: Record<string, ScreenIndex> = {
      'nifty 50': 'NIFTY 50',
      nifty50: 'NIFTY 50',
      'nifty 100': 'NIFTY 100',
      nifty100: 'NIFTY 100',
      sensex: 'SENSEX',
      'nifty bank': 'NIFTY Bank',
      niftybank: 'NIFTY Bank',
    };
    const label = labels[body.index.trim().toLowerCase()];
    if (label) filters.index = label;
  }
  if (typeof body.trend === 'string' && TRENDS.has(body.trend)) {
    filters.trend = body.trend as ScreenFilters['trend'];
  }
  if (Array.isArray(body.sectors)) {
    const sectors = body.sectors.filter(
      (s): s is string => typeof s === 'string' && s.trim().length > 0,
    );
    if (sectors.length) filters.sectors = sectors;
  } else if (typeof body.sector === 'string' && body.sector.trim()) {
    filters.sectors = [body.sector.trim()];
  }
  const limit = screenNumber(body.limit, 'Limit');
  if (limit !== undefined) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50)
      throw new BadRequestException(
        'Limit must be a whole number from 1 to 50.',
      );
    filters.limit = limit;
  }
  for (const [minKey, maxKey, label] of [
    ['minPrice', 'maxPrice', 'price'],
    ['minMarketCapCr', 'maxMarketCapCr', 'market cap'],
    ['minRsi', 'maxRsi', 'RSI'],
    ['minPe', 'maxPe', 'P/E'],
    ['minDividendYield', 'maxDividendYield', 'dividend yield'],
    ['minChange1mo', 'maxChange1mo', '1-month change'],
    ['week52PositionMin', 'week52PositionMax', '52-week position'],
  ] as const) {
    const min = filters[minKey];
    const max = filters[maxKey];
    if (min !== undefined && max !== undefined && min > max)
      throw new BadRequestException(
        `The minimum ${label} must be at or below the maximum.`,
      );
  }
  if (
    (filters.minRsi !== undefined &&
      (filters.minRsi < 0 || filters.minRsi > 100)) ||
    (filters.maxRsi !== undefined &&
      (filters.maxRsi < 0 || filters.maxRsi > 100))
  ) {
    throw new BadRequestException('RSI ranges from 0 to 100.');
  }
  // G3: volume is a share count (never negative); 52-week position
  // arrives as percent 0–100 and is stored as a 0–1 fraction.
  if (filters.volumeMin !== undefined && filters.volumeMin < 0) {
    throw new BadRequestException('Min volume cannot be negative.');
  }
  if (
    (filters.week52PositionMin !== undefined &&
      (filters.week52PositionMin < 0 || filters.week52PositionMin > 100)) ||
    (filters.week52PositionMax !== undefined &&
      (filters.week52PositionMax < 0 || filters.week52PositionMax > 100))
  ) {
    throw new BadRequestException(
      '52-week position ranges from 0 (at the low) to 100 (at the high).',
    );
  }
  if (filters.week52PositionMin !== undefined) filters.week52PositionMin /= 100;
  if (filters.week52PositionMax !== undefined) filters.week52PositionMax /= 100;
  return filters;
}
