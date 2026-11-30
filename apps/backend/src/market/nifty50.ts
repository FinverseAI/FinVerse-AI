/**
 * The NIFTY 50 universe, NSE market-hours logic and a curated economic
 * calendar (revamp items 36/37/41/42/53/61).
 *
 * The constituent list and sector map are curated static data as listed
 * in November 2026 — the index is reconstituted periodically, so the UI
 * labels the universe honestly ("NIFTY 50 universe, Nov 2026 list") and
 * the overview reports the actual number of symbols priced. The holiday
 * list is likewise a small curated static list, labelled as such in the
 * API response; the authoritative calendar is nseindia.com.
 */

export const NIFTY_50_SYMBOLS = [
  'ADANIENT.NS',
  'ADANIPORTS.NS',
  'APOLLOHOSP.NS',
  'ASIANPAINT.NS',
  'AXISBANK.NS',
  'BAJAJ-AUTO.NS',
  'BAJFINANCE.NS',
  'BAJFINSV.NS',
  'BEL.NS',
  'BPCL.NS',
  'BHARTIARTL.NS',
  'CIPLA.NS',
  'COALINDIA.NS',
  'DRREDDY.NS',
  'EICHERMOT.NS',
  'GRASIM.NS',
  'HCLTECH.NS',
  'HDFCBANK.NS',
  'HDFCLIFE.NS',
  'HEROMOTOCO.NS',
  'HINDALCO.NS',
  'HINDUNILVR.NS',
  'ICICIBANK.NS',
  'INDIGO.NS',
  'INFY.NS',
  'ITC.NS',
  'JIOFIN.NS',
  'JSWSTEEL.NS',
  'KOTAKBANK.NS',
  'LT.NS',
  'M&M.NS',
  'MARUTI.NS',
  'NESTLEIND.NS',
  'NTPC.NS',
  'ONGC.NS',
  'POWERGRID.NS',
  'RELIANCE.NS',
  'SBILIFE.NS',
  'SBIN.NS',
  'SHRIRAMFIN.NS',
  'SUNPHARMA.NS',
  'TATACONSUM.NS',
  'TATAMOTORS.NS',
  'TATASTEEL.NS',
  'TCS.NS',
  'TECHM.NS',
  'TITAN.NS',
  'TRENT.NS',
  'ULTRACEMCO.NS',
  'WIPRO.NS',
] as const;

export const NIFTY_50_UNIVERSE_LABEL =
  'NIFTY 50 universe (50 constituents, Nov 2026 list)';

/** NSE sector per constituent, curated from NSE sector classification. */
export const NIFTY_50_SECTORS: Record<string, string> = {
  'ADANIENT.NS': 'Energy',
  'ADANIPORTS.NS': 'Services',
  'APOLLOHOSP.NS': 'Healthcare',
  'ASIANPAINT.NS': 'Consumer Durables',
  'AXISBANK.NS': 'Financial Services',
  'BAJAJ-AUTO.NS': 'Automobile and Auto Components',
  'BAJFINANCE.NS': 'Financial Services',
  'BAJFINSV.NS': 'Financial Services',
  'BEL.NS': 'Capital Goods',
  'BPCL.NS': 'Oil, Gas & Consumable Fuels',
  'BHARTIARTL.NS': 'Telecommunication',
  'CIPLA.NS': 'Healthcare',
  'COALINDIA.NS': 'Oil, Gas & Consumable Fuels',
  'DRREDDY.NS': 'Healthcare',
  'EICHERMOT.NS': 'Automobile and Auto Components',
  'GRASIM.NS': 'Construction Materials',
  'HCLTECH.NS': 'Information Technology',
  'HDFCBANK.NS': 'Financial Services',
  'HDFCLIFE.NS': 'Financial Services',
  'HEROMOTOCO.NS': 'Automobile and Auto Components',
  'HINDALCO.NS': 'Metals & Mining',
  'HINDUNILVR.NS': 'Fast Moving Consumer Goods',
  'ICICIBANK.NS': 'Financial Services',
  'INDIGO.NS': 'Services',
  'INFY.NS': 'Information Technology',
  'ITC.NS': 'Fast Moving Consumer Goods',
  'JIOFIN.NS': 'Financial Services',
  'JSWSTEEL.NS': 'Metals & Mining',
  'KOTAKBANK.NS': 'Financial Services',
  'LT.NS': 'Construction',
  'M&M.NS': 'Automobile and Auto Components',
  'MARUTI.NS': 'Automobile and Auto Components',
  'NESTLEIND.NS': 'Fast Moving Consumer Goods',
  'NTPC.NS': 'Power',
  'ONGC.NS': 'Oil, Gas & Consumable Fuels',
  'POWERGRID.NS': 'Power',
  'RELIANCE.NS': 'Oil, Gas & Consumable Fuels',
  'SBILIFE.NS': 'Financial Services',
  'SBIN.NS': 'Financial Services',
  'SHRIRAMFIN.NS': 'Financial Services',
  'SUNPHARMA.NS': 'Healthcare',
  'TATACONSUM.NS': 'Fast Moving Consumer Goods',
  'TATAMOTORS.NS': 'Automobile and Auto Components',
  'TATASTEEL.NS': 'Metals & Mining',
  'TCS.NS': 'Information Technology',
  'TECHM.NS': 'Information Technology',
  'TITAN.NS': 'Consumer Durables',
  'TRENT.NS': 'Consumer Services',
  'ULTRACEMCO.NS': 'Construction Materials',
  'WIPRO.NS': 'Information Technology',
};

/**
 * NSE trading holidays, curated static list for 2026–27. Only the
 * most firmly dated holidays are listed; the authoritative calendar is
 * nseindia.com. The API labels this list as curated.
 */
export const NSE_HOLIDAYS: { date: string; name: string }[] = [
  { date: '2026-01-26', name: 'Republic Day' },
  { date: '2026-04-03', name: 'Good Friday' },
  { date: '2026-05-01', name: 'Maharashtra Day' },
  { date: '2026-10-02', name: 'Mahatma Gandhi Jayanti' },
  { date: '2026-11-08', name: 'Diwali (Laxmi Pujan)' },
  { date: '2026-11-09', name: 'Diwali (Balipratipada)' },
  { date: '2026-12-25', name: 'Christmas' },
  { date: '2027-01-26', name: 'Republic Day' },
  { date: '2027-03-26', name: 'Good Friday' },
  { date: '2027-05-01', name: 'Maharashtra Day' },
  { date: '2027-10-02', name: 'Mahatma Gandhi Jayanti' },
  { date: '2027-12-25', name: 'Christmas' },
];

export type CalendarEvent = {
  date: string;
  endDate?: string;
  title: string;
  detail: string;
  source: string;
  /** True when the date is a conventional schedule, not a confirmed announcement. */
  expected: boolean;
};

/**
 * Curated economic calendar. Every event carries its source and an
 * `expected` flag; nothing here is presented as a confirmed announcement
 * when it is only a conventional schedule.
 */
export const ECONOMIC_CALENDAR: CalendarEvent[] = [
  {
    date: '2027-01-12',
    endDate: '2027-02-14',
    title: 'Q3 FY27 earnings season',
    detail:
      'NIFTY 50 companies report October–December results across January and early February.',
    source: 'Company results calendars (NSE/BSE)',
    expected: true,
  },
  {
    date: '2027-01-27',
    endDate: '2027-01-28',
    title: 'US Federal Reserve (FOMC) meeting',
    detail:
      'Rate decision from the US Federal Open Market Committee; moves USD/INR and FII flows.',
    source: 'Federal Reserve meeting calendar',
    expected: true,
  },
  {
    date: '2027-02-01',
    title: 'Union Budget 2027–28',
    detail:
      'The Union Budget is presented in Parliament, conventionally on 1 February each year.',
    source: 'Ministry of Finance (annual convention)',
    expected: true,
  },
  {
    date: '2027-02-12',
    title: 'India CPI inflation release (January)',
    detail:
      'Consumer Price Index for January, released monthly around the 12th by MoSPI.',
    source: 'Ministry of Statistics and Programme Implementation',
    expected: true,
  },
  {
    date: '2027-03-26',
    title: 'NSE closed — Good Friday',
    detail: 'Trading holiday on the NSE holiday calendar.',
    source: 'NSE trading holiday calendar (curated list)',
    expected: false,
  },
];

export type MarketStatus = {
  state: 'open' | 'closed';
  /** Human-readable status line, e.g. "Open · closes 3:30 PM IST". */
  label: string;
  /** Next open (IST) as an ISO timestamp, or null when it cannot be computed. */
  nextOpen: string | null;
  /** Next close (IST) as an ISO timestamp when open, else null. */
  nextClose: string | null;
  holidayToday: string | null;
  /** The holiday list is curated, not the live NSE calendar. */
  holidaysNote: string;
};

const OPEN_MINUTES = 9 * 60 + 15;
const CLOSE_MINUTES = 15 * 60 + 30;

/** IST date/time parts for a moment, via Intl (never UTC math). */
function istParts(now: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
  };
}

function istDateKey(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** An IST wall-clock instant rendered as an ISO string with +05:30. */
function istIso(year: number, month: number, day: number, minutes: number) {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${istDateKey(year, month, day)}T${hh}:${mm}:00+05:30`;
}

function nextTradingDay(
  year: number,
  month: number,
  day: number,
): { year: number; month: number; day: number } {
  // Step forward one calendar day at a time (UTC date math is safe
  // here: it only walks days, and IST parts are re-derived per step).
  let cursor = Date.UTC(year, month - 1, day);
  for (let i = 0; i < 10; i++) {
    cursor += 24 * 60 * 60 * 1000;
    const d = new Date(cursor);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const dd = d.getUTCDate();
    const weekday = d.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    if (NSE_HOLIDAYS.some((h) => h.date === istDateKey(y, m, dd))) continue;
    return { year: y, month: m, day: dd };
  }
  return { year, month, day };
}

function weekdayName(year: number, month: number, day: number) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  }).format(new Date(Date.UTC(year, month - 1, day, 6, 30)));
}

/**
 * NSE market status for a moment: regular session 9:15 AM–3:30 PM IST,
 * Monday–Friday, excluding the curated holiday list.
 */
export function marketStatus(now = new Date()): MarketStatus {
  const { year, month, day, hour, minute } = istParts(now);
  const minutes = hour * 60 + minute;
  const todayKey = istDateKey(year, month, day);
  const holiday = NSE_HOLIDAYS.find((h) => h.date === todayKey);
  const weekday = new Date(Date.UTC(year, month - 1, day, 6, 30)).getUTCDay();
  const isWeekend = weekday === 0 || weekday === 6;
  const holidaysNote =
    'Holiday list is a curated static list for 2026–27; verify against nseindia.com.';
  if (
    !isWeekend &&
    !holiday &&
    minutes >= OPEN_MINUTES &&
    minutes < CLOSE_MINUTES
  ) {
    return {
      state: 'open',
      label: 'Open · closes 3:30 PM IST',
      nextOpen: null,
      nextClose: istIso(year, month, day, CLOSE_MINUTES),
      holidayToday: null,
      holidaysNote,
    };
  }
  const next =
    !isWeekend && !holiday && minutes < OPEN_MINUTES
      ? { year, month, day }
      : nextTradingDay(year, month, day);
  return {
    state: 'closed',
    label: `Closed · opens ${weekdayName(next.year, next.month, next.day)} 9:15 AM IST`,
    nextOpen: istIso(next.year, next.month, next.day, OPEN_MINUTES),
    nextClose: null,
    holidayToday: holiday ? holiday.name : null,
    holidaysNote,
  };
}
