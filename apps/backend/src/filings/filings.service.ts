import { Injectable, Optional } from '@nestjs/common';
import { normalizeSymbol } from '../market/market.validation';
import { BseClient } from './bse.client';
import {
  EdgarClient,
  edgarCompanyUrl,
  edgarSearchUrl,
  isUsTicker,
  type EdgarFilingsResult,
} from './edgar.client';
import {
  bseAnnouncementLinks,
  bseStockPageUrl,
  drhpLinks,
  isExchangeFallbackUrl,
  nseAnnouncementLinks,
  NSE_ANNOUNCEMENTS_BOARD_URL,
  ratingLinks,
  reportLinks,
} from './deep-links';
import type {
  FilingCategoryBlock,
  FilingEntry,
  FilingsResponse,
} from './filings.types';
import { NseClient } from './nse.client';
import {
  findCompany,
  findCompanyByScripCode,
  nseSymbolOf,
  type CompanyRegistryEntry,
} from './registry';

const MAX_ANNOUNCEMENTS = 25;

/**
 * Filings & Reports index for one symbol.
 *
 * Live data comes from the exchange announcement feeds (Indian
 * equities) or SEC EDGAR (US tickers); everything else is a curated
 * deep link to the official source. The service never throws for a
 * failed feed — the clients fail open, and the response says so per
 * category. The only throw is the 400 for an invalid symbol.
 *
 * EDGAR (item 18) applies only when the symbol has no registry entry
 * and looks like a US ticker — a name shared by an Indian company and
 * a US listing (INFY) stays Indian, and Indian categories stay
 * links-only. When EDGAR is unreachable the US categories fall back
 * to the links-only view with a SEC search link.
 */
@Injectable()
export class FilingsService {
  constructor(
    private readonly nse: NseClient,
    private readonly bse: BseClient,
    // @Optional: existing callers (and tests) construct the service
    // with two clients; without an EDGAR client US tickers simply
    // fall back to the links-only view.
    @Optional() private readonly edgar?: EdgarClient,
  ) {}

  /** EDGAR filings for a US ticker, or null when not applicable. */
  private async edgarFilings(
    symbol: string,
    entry: CompanyRegistryEntry | null,
  ): Promise<EdgarFilingsResult | null> {
    if (entry !== null || !isUsTicker(symbol) || !this.edgar) return null;
    try {
      return await this.edgar.fetchFilings(symbol);
    } catch {
      return null;
    }
  }

  async getFilings(symbolInput: string): Promise<FilingsResponse> {
    const symbol = normalizeSymbol(symbolInput);
    // `.BO` by company name (`RELIANCE.BO`) resolves through the
    // registry by symbol after stripping the suffix; a bare 6-digit
    // scrip code (`500180`) is a scrip-code lookup (B24). The plain
    // scrip-code form (`500180.BO`) still resolves first.
    const entry = /^\d{6}$/.test(symbol)
      ? findCompanyByScripCode(symbol)
      : symbol.endsWith('.BO')
        ? (findCompanyByScripCode(symbol) ?? findCompany(symbol.slice(0, -3)))
        : findCompany(symbol);
    const nseSymbol = entry?.symbol ?? nseSymbolOf(symbol);
    const isEquity =
      nseSymbol !== null &&
      !nseSymbol.startsWith('^') &&
      !nseSymbol.includes('=');

    // EDGAR first: a live EDGAR result replaces the exchange
    // announcements (8-K) and the links-only report categories
    // (10-K / 10-Q) for a US ticker. When EDGAR is down or the
    // ticker is unknown, `liveEdgar` is null and the response falls
    // back to the links-only view below — with a SEC search link
    // instead of NSE links for a US ticker.
    const edgar = await this.edgarFilings(symbol, entry);
    const liveEdgar =
      edgar !== null && edgar.available && edgar.cik !== null ? edgar : null;
    const isUs = entry === null && isUsTicker(symbol);
    const edgarLinks: FilingCategoryBlock['links'] = liveEdgar
      ? [
          {
            label: `SEC EDGAR — ${liveEdgar.companyName ?? symbol} filings`,
            url: edgarCompanyUrl(liveEdgar.cik as string),
            source: 'SEC EDGAR' as const,
          },
          {
            label: `Search SEC EDGAR for ${symbol}`,
            url: edgarSearchUrl(symbol),
            source: 'SEC EDGAR' as const,
          },
        ]
      : [];
    const usFallbackLinks: FilingCategoryBlock['links'] = isUs
      ? [
          {
            label: `Search SEC EDGAR for ${symbol}`,
            url: edgarSearchUrl(symbol),
            source: 'SEC EDGAR' as const,
          },
        ]
      : [];

    const { block: announcementsBlock, fetchedAt } = liveEdgar
      ? {
          block: {
            status: 'live' as const,
            entries: liveEdgar.current,
            links: edgarLinks,
          },
          fetchedAt: liveEdgar.fetchedAt,
        }
      : await this.announcements(entry, nseSymbol, isEquity);
    const reportLinkList =
      liveEdgar || isUs
        ? liveEdgar
          ? edgarLinks
          : usFallbackLinks
        : entry || (nseSymbol !== null && isEquity)
          ? reportLinks(entry, nseSymbol as string)
          : [
              {
                label: 'NSE corporate announcements board',
                url: NSE_ANNOUNCEMENTS_BOARD_URL,
                source: 'NSE' as const,
              },
            ];
    const ratingName = entry?.companyName ?? (isEquity ? nseSymbol : null);

    const linksOnly = (
      links: FilingCategoryBlock['links'],
    ): FilingCategoryBlock => ({ status: 'links-only', entries: [], links });

    return {
      symbol,
      nseSymbol: nseSymbol ?? symbol,
      company: entry
        ? { name: entry.companyName, bseScripCode: entry.bseScripCode }
        : null,
      // The freshness of the feeds actually consulted, not "now": when
      // the announcements came from the 10-minute cache, `asOf` is the
      // cache timestamp (B27). With no feed consulted (an index, or any
      // links-only response) there is no cached data to date, so the
      // response time is honest.
      asOf: fetchedAt ?? new Date().toISOString(),
      categories: {
        'annual-reports': liveEdgar
          ? {
              status: 'live' as const,
              entries: liveEdgar.annual,
              links: edgarLinks,
            }
          : linksOnly(reportLinkList),
        'quarterly-results': liveEdgar
          ? {
              status: 'live' as const,
              entries: liveEdgar.quarterly,
              links: edgarLinks,
            }
          : linksOnly(reportLinkList),
        'investor-presentations': linksOnly(reportLinkList),
        announcements: announcementsBlock,
        drhp: linksOnly(drhpLinks()),
        ratings: linksOnly(ratingLinks(ratingName)),
      },
    };
  }

  /**
   * Events and filings timeline (item 62): results dates, dividends,
   * splits, bonuses and exchange announcements as one vertical feed —
   * the live announcement entries, normalised and dated, newest first,
   * plus the official source links as undated "find it here" rows so
   * the timeline never shows an empty state for a listed company.
   */
  async timeline(symbolInput: string) {
    const filings = await this.getFilings(symbolInput);
    const dated = filings.categories.announcements.entries
      .filter((entry) => entry.date !== null)
      .map((entry) => ({
        title: entry.title,
        date: entry.date as string,
        source: entry.source,
        url: entry.url,
        documentType: entry.documentType,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
    const undated = filings.categories.announcements.entries
      .filter((entry) => entry.date === null)
      .map((entry) => ({
        title: entry.title,
        date: null as string | null,
        source: entry.source,
        url: entry.url,
        documentType: entry.documentType,
      }));
    const links = Object.values(filings.categories)
      .flatMap((block) => block.links)
      .map((link) => ({
        label: link.label,
        url: link.url,
        source: link.source,
      }));
    return {
      symbol: filings.symbol,
      company: filings.company,
      asOf: filings.asOf,
      status: filings.categories.announcements.status,
      events: dated,
      undated,
      links,
    };
  }

  private async announcements(
    entry: CompanyRegistryEntry | null,
    nseSymbol: string | null,
    isEquity: boolean,
  ): Promise<{
    block: FilingCategoryBlock;
    /** Newest fetch time of the feeds consulted, or null when none were. */
    fetchedAt: string | null;
  }> {
    const links: FilingCategoryBlock['links'] = [];
    if (nseSymbol !== null && isEquity) {
      links.push(...nseAnnouncementLinks(nseSymbol));
    } else {
      links.push({
        label: 'NSE corporate announcements board',
        url: NSE_ANNOUNCEMENTS_BOARD_URL,
        source: 'NSE',
      });
    }
    if (entry) links.push(...bseAnnouncementLinks(entry));

    // Indices and currency pairs are not equities: no announcement feed
    // exists for them, so the category is links-only by definition.
    if (nseSymbol === null || !isEquity) {
      return {
        block: { status: 'links-only', entries: [], links },
        fetchedAt: null,
      };
    }

    const [nseResult, bseResult] = await Promise.all([
      this.nse.fetchAnnouncements(nseSymbol),
      entry
        ? this.bse.fetchAnnouncements(
            entry.bseScripCode,
            bseStockPageUrl(entry),
          )
        : Promise.resolve({
            available: false,
            entries: [],
            fetchedAt: new Date().toISOString(),
          }),
    ]);
    const live = nseResult.available || bseResult.available;
    // The newest fetch among the feeds consulted — a cached feed
    // contributes its original fetch time (B27). A feed that was not
    // consulted (no registry entry → no BSE call) must not move `asOf`.
    const fetchedAt = entry
      ? nseResult.fetchedAt >= bseResult.fetchedAt
        ? nseResult.fetchedAt
        : bseResult.fetchedAt
      : nseResult.fetchedAt;
    return {
      block: {
        status: live ? 'live' : 'unavailable',
        entries: mergeAnnouncements(nseResult.entries, bseResult.entries),
        links,
      },
      fetchedAt,
    };
  }
}

/**
 * Merges the two feeds, newest first. Entries with a real document URL
 * dedup by that URL (the same attachment on both feeds is one
 * announcement). Rows without an attachment share their exchange's
 * fallback page URL, so deduping on it would silently drop all but one
 * of them (B18) — those dedup on title + date instead, which is also
 * how the same text-only disclosure cross-posted on both exchanges
 * collapses to one row. Undated entries sort last — an unknown date is
 * never promoted above a known one.
 */
export function mergeAnnouncements(...feeds: FilingEntry[][]): FilingEntry[] {
  const seen = new Set<string>();
  const merged: FilingEntry[] = [];
  for (const feed of feeds) {
    for (const item of feed) {
      const key =
        item.url && !isExchangeFallbackUrl(item.url)
          ? `url:${item.url.toLowerCase().replace(/\/$/, '')}`
          : `title:${item.title.toLowerCase().trim()}|${item.date ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  merged.sort((a, b) => {
    if (a.date === null && b.date === null) return 0;
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return b.date.localeCompare(a.date);
  });
  return merged.slice(0, MAX_ANNOUNCEMENTS);
}
