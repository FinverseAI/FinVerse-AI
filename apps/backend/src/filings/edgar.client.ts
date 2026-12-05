import { Injectable, Logger, Optional } from '@nestjs/common';
import type { FilingEntry } from './filings.types';

/**
 * SEC EDGAR client (audit item 18): real filings for US stocks from
 * the SEC's free public JSON APIs — no key, no scraping.
 *
 * - Ticker to CIK: https://www.sec.gov/files/company_tickers.json
 * - Submissions: https://data.sec.gov/submissions/CIK##########.json
 *
 * The SEC requires a proper User-Agent identifying the operator, so
 * every request carries `FinVerse/1.0 (vivekbartwal76@gmail.com)`.
 * Responses are cached in memory with a TTL (ticker map 24h,
 * submissions 1h; failures 5 min so a transient SEC outage does not
 * read as "no filings" for an hour). The client fails open — any
 * failed fetch, bad shape, or unknown ticker comes back as
 * `available: false` with empty lists, logged, never thrown — and
 * the service falls back to the links-only view.
 *
 * US tickers only: the caller gates on isUsTicker() (no .NS/.BO
 * suffix, no ^ index, no = pair). Indian stocks never reach this
 * client; their categories stay links-only.
 *
 * `fetch` is injectable so the client is unit-testable without the
 * network — tests must never hit the live SEC API.
 */

export const EDGAR_USER_AGENT = 'FinVerse/1.0 (vivekbartwal76@gmail.com)';
export const EDGAR_TICKERS_URL =
  'https://www.sec.gov/files/company_tickers.json';
export const EDGAR_TICKERS_TTL_MS = 24 * 60 * 60 * 1000;
export const EDGAR_SUBMISSIONS_TTL_MS = 60 * 60 * 1000;
/** Failures are cached only briefly: a transient SEC outage must not
 * read as "no filings" for an hour. */
export const EDGAR_FAILURE_TTL_MS = 5 * 60 * 1000;
/** Bound on cached tickers (LRU by insertion order): keys are
 * arbitrary user-supplied symbols, so an unbounded map grows for the
 * life of the server. */
export const EDGAR_CACHE_MAX_ENTRIES = 200;
const FETCH_TIMEOUT_MS = 8000;
/** Most filings ever returned per bucket (10-K / 10-Q / 8-K). */
export const EDGAR_MAX_ENTRIES = 25;

type FetchFn = typeof fetch;

/** A US ticker: 1-5 letters, optionally a share class (BRK.B). */
export function isUsTicker(symbol: string): boolean {
  const upper = symbol.trim().toUpperCase();
  if (
    upper.includes('.NS') ||
    upper.includes('.BO') ||
    upper.startsWith('^') ||
    upper.includes('=')
  ) {
    return false;
  }
  return /^[A-Z]{1,5}(\.[A-Z])?$/.test(upper);
}

export type EdgarFilingsResult = {
  available: boolean;
  /** 10-digit zero-padded CIK, or null when the ticker is unknown. */
  cik: string | null;
  companyName: string | null;
  /** 10-K filings, newest first. */
  annual: FilingEntry[];
  /** 10-Q filings, newest first. */
  quarterly: FilingEntry[];
  /** 8-K filings, newest first. */
  current: FilingEntry[];
  fetchedAt: string;
};

function unavailable(cik: string | null = null): EdgarFilingsResult {
  return {
    available: false,
    cik,
    companyName: null,
    annual: [],
    quarterly: [],
    current: [],
    fetchedAt: new Date().toISOString(),
  };
}

function padCik(cik: number | string): string {
  return String(cik).padStart(10, '0');
}

/** The SEC archive path uses the CIK without leading zeros. */
export function edgarDocumentUrl(
  cik: number | string,
  accessionNumber: string,
  primaryDocument: string,
): string {
  const bareCik = String(Number(cik));
  const bareAccession = accessionNumber.replace(/-/g, '');
  return `https://www.sec.gov/Archives/edgar/data/${bareCik}/${bareAccession}/${primaryDocument}`;
}

/** SEC company page for a CIK (browse link, used when filings load). */
export function edgarCompanyUrl(cik: number | string): string {
  return `https://www.sec.gov/edgar/browse/?CIK=${padCik(cik)}`;
}

/** SEC full-text search for a ticker (fallback link when EDGAR fails). */
export function edgarSearchUrl(ticker: string): string {
  return `https://www.sec.gov/edgar/search/#/q=%2522${encodeURIComponent(ticker.toUpperCase())}%2522`;
}

function validIsoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  if (
    date.getUTCFullYear() !== Number(match[1]) ||
    date.getUTCMonth() !== Number(match[2]) - 1 ||
    date.getUTCDate() !== Number(match[3])
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

const FORM_TITLES: Record<string, string> = {
  '10-K': 'Annual report',
  '10-Q': 'Quarterly report',
  '8-K': 'Current report',
};

/**
 * Parses a submissions payload (`filings.recent` parallel arrays)
 * into the three buckets. Forms outside 10-K/10-Q/8-K (and their /A
 * amendments) are skipped; rows without a filing date keep
 * `date: null` rather than a guessed date. The recent arrays arrive
 * newest first, so bucket order is preserved.
 */
export function parseEdgarSubmissions(
  payload: unknown,
  cik: number | string,
): {
  annual: FilingEntry[];
  quarterly: FilingEntry[];
  current: FilingEntry[];
} {
  const annual: FilingEntry[] = [];
  const quarterly: FilingEntry[] = [];
  const current: FilingEntry[] = [];
  const recent = (payload as { filings?: { recent?: unknown } } | null)?.filings
    ?.recent;
  if (!recent || typeof recent !== 'object') {
    return { annual, quarterly, current };
  }
  const rows = recent as Record<string, unknown>;
  const forms = Array.isArray(rows.form) ? rows.form : [];
  const dates = Array.isArray(rows.filingDate) ? rows.filingDate : [];
  const accessions = Array.isArray(rows.accessionNumber)
    ? rows.accessionNumber
    : [];
  const documents = Array.isArray(rows.primaryDocument)
    ? rows.primaryDocument
    : [];
  for (let i = 0; i < forms.length; i++) {
    const rawForm = typeof forms[i] === 'string' ? (forms[i] as string) : '';
    const amended = rawForm.endsWith('/A');
    const form = amended ? rawForm.slice(0, -2) : rawForm;
    const title = FORM_TITLES[form];
    if (!title) continue;
    const accession =
      typeof accessions[i] === 'string' ? (accessions[i] as string) : '';
    const document =
      typeof documents[i] === 'string' ? (documents[i] as string) : '';
    if (!accession || !document) continue;
    const entry: FilingEntry = {
      title: `${form} — ${title}${amended ? ' (amended)' : ''}`,
      date: validIsoDate(dates[i]),
      source: 'SEC EDGAR',
      url: edgarDocumentUrl(cik, accession, document),
      documentType: form.toLowerCase().replace('-', ''),
    };
    const bucket =
      form === '10-K' ? annual : form === '10-Q' ? quarterly : current;
    if (bucket.length < EDGAR_MAX_ENTRIES) bucket.push(entry);
  }
  return { annual, quarterly, current };
}

@Injectable()
export class EdgarClient {
  private readonly logger = new Logger(EdgarClient.name);
  private tickersCache: {
    at: number;
    byTicker: Map<string, { cik: number; name: string }>;
  } | null = null;
  private readonly submissionsCache = new Map<
    string,
    { at: number; ttlMs: number; result: EdgarFilingsResult }
  >();

  // @Optional: Nest injects nothing for the fetch function, so the
  // default (global fetch) applies; tests pass a mock directly.
  constructor(@Optional() private readonly fetchFn: FetchFn = fetch) {}

  /**
   * Real EDGAR filings for one US ticker. Non-US symbols return
   * unavailable without any network call.
   */
  async fetchFilings(tickerInput: string): Promise<EdgarFilingsResult> {
    const ticker = tickerInput.trim().toUpperCase();
    if (!isUsTicker(ticker)) return unavailable();
    const cached = this.submissionsCache.get(ticker);
    if (cached && Date.now() - cached.at < cached.ttlMs) {
      return cached.result;
    }
    const result = await this.fetchFresh(ticker);
    const ttlMs =
      result.available && result.cik !== null
        ? EDGAR_SUBMISSIONS_TTL_MS
        : EDGAR_FAILURE_TTL_MS;
    this.submissionsCache.delete(ticker);
    this.submissionsCache.set(ticker, { at: Date.now(), ttlMs, result });
    if (this.submissionsCache.size > EDGAR_CACHE_MAX_ENTRIES) {
      const oldest = this.submissionsCache.keys().next().value;
      if (oldest !== undefined) this.submissionsCache.delete(oldest);
    }
    return result;
  }

  private async fetchFresh(ticker: string): Promise<EdgarFilingsResult> {
    try {
      const company = await this.lookupTicker(ticker);
      if (!company) return unavailable();
      const cik10 = padCik(company.cik);
      const response = await this.fetchFn(
        `https://data.sec.gov/submissions/CIK${cik10}.json`,
        {
          headers: {
            'User-Agent': EDGAR_USER_AGENT,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        },
      );
      if (!response.ok) {
        this.logger.warn(
          `EDGAR submissions for ${ticker} returned HTTP ${response.status}.`,
        );
        return unavailable(cik10);
      }
      const payload: unknown = await response.json();
      const { annual, quarterly, current } = parseEdgarSubmissions(
        payload,
        company.cik,
      );
      return {
        available: true,
        cik: cik10,
        companyName: company.name,
        annual,
        quarterly,
        current,
        fetchedAt: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.warn(
        `EDGAR filings for ${ticker} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return unavailable();
    }
  }

  private async lookupTicker(
    ticker: string,
  ): Promise<{ cik: number; name: string } | null> {
    if (
      this.tickersCache &&
      Date.now() - this.tickersCache.at < EDGAR_TICKERS_TTL_MS
    ) {
      return this.tickersCache.byTicker.get(ticker) ?? null;
    }
    const response = await this.fetchFn(EDGAR_TICKERS_URL, {
      headers: {
        'User-Agent': EDGAR_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      this.logger.warn(`EDGAR ticker map returned HTTP ${response.status}.`);
      throw new Error(`EDGAR ticker map HTTP ${response.status}`);
    }
    const payload: unknown = await response.json();
    const byTicker = new Map<string, { cik: number; name: string }>();
    if (payload && typeof payload === 'object') {
      for (const value of Object.values(payload)) {
        if (!value || typeof value !== 'object') continue;
        const row = value as Record<string, unknown>;
        if (
          typeof row.ticker !== 'string' ||
          typeof row.cik_str !== 'number' ||
          typeof row.title !== 'string'
        ) {
          continue;
        }
        byTicker.set(row.ticker.toUpperCase(), {
          cik: row.cik_str,
          name: row.title,
        });
      }
    }
    this.tickersCache = { at: Date.now(), byTicker };
    return byTicker.get(ticker) ?? null;
  }
}
