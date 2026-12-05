import { BseClient } from './bse.client';
import {
  EdgarClient,
  edgarCompanyUrl,
  edgarDocumentUrl,
  edgarSearchUrl,
  isUsTicker,
  parseEdgarSubmissions,
} from './edgar.client';
import { FilingsService } from './filings.service';
import { NseClient } from './nse.client';

/**
 * EDGAR tests use a mocked fetch throughout — the live SEC API is
 * never hit. The mock answers the ticker map and the submissions
 * endpoint from fixed payloads shaped like the real ones.
 */

const TICKERS_PAYLOAD = {
  '0': { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' },
  '1': { cik_str: 789019, ticker: 'MSFT', title: 'MICROSOFT CORP' },
};

const AAPL_SUBMISSIONS = {
  cik: '320193',
  name: 'Apple Inc.',
  filings: {
    recent: {
      accessionNumber: [
        '0000320193-25-000108',
        '0000320193-25-000073',
        '0000320193-25-000098',
        '0000320193-24-000123',
        '0001193125-25-000001',
      ],
      filingDate: [
        '2025-10-31',
        '2025-07-31',
        '2025-05-02',
        '2024-11-01',
        '2025-01-15',
      ],
      form: ['10-K', '10-Q', '8-K', '10-K', 'S-1'],
      primaryDocument: [
        'aapl-20250927.htm',
        'aapl-20250628.htm',
        'aapl-20250502.htm',
        'aapl-20240928.htm',
        's1.htm',
      ],
      reportDate: ['2025-09-27', '2025-06-28', '', '2024-09-28', ''],
    },
  },
};

function mockResponse(payload: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => payload,
  };
}

function mockFetch(calls: string[]) {
  return jest.fn(async (url: string) => {
    calls.push(url);
    if (url === 'https://www.sec.gov/files/company_tickers.json') {
      return mockResponse(TICKERS_PAYLOAD);
    }
    if (url === 'https://data.sec.gov/submissions/CIK0000320193.json') {
      return mockResponse(AAPL_SUBMISSIONS);
    }
    return mockResponse({}, false, 404);
  });
}

describe('isUsTicker', () => {
  it('accepts plain US tickers and share classes', () => {
    expect(isUsTicker('AAPL')).toBe(true);
    expect(isUsTicker('msft')).toBe(true);
    expect(isUsTicker('BRK.B')).toBe(true);
  });

  it('rejects Indian suffixes, indices and currency pairs', () => {
    expect(isUsTicker('RELIANCE.NS')).toBe(false);
    expect(isUsTicker('500180.BO')).toBe(false);
    expect(isUsTicker('^NSEI')).toBe(false);
    expect(isUsTicker('USDINR=X')).toBe(false);
    expect(isUsTicker('TOOLONGTICKER')).toBe(false);
  });
});

describe('parseEdgarSubmissions', () => {
  it('buckets 10-K / 10-Q / 8-K and skips other forms', () => {
    const { annual, quarterly, current } = parseEdgarSubmissions(
      AAPL_SUBMISSIONS,
      320193,
    );
    expect(annual).toHaveLength(2);
    expect(annual[0]).toMatchObject({
      title: '10-K — Annual report',
      date: '2025-10-31',
      source: 'SEC EDGAR',
      documentType: '10k',
    });
    expect(annual[0]!.url).toBe(
      'https://www.sec.gov/Archives/edgar/data/320193/000032019325000108/aapl-20250927.htm',
    );
    expect(quarterly).toHaveLength(1);
    expect(quarterly[0]).toMatchObject({
      title: '10-Q — Quarterly report',
      date: '2025-07-31',
    });
    expect(current).toHaveLength(1);
    expect(current[0]).toMatchObject({
      title: '8-K — Current report',
      date: '2025-05-02',
    });
    // The S-1 is not a 10-K/10-Q/8-K: no bucket carries it.
    expect(
      [...annual, ...quarterly, ...current].some((entry) =>
        entry.title.startsWith('S-1'),
      ),
    ).toBe(false);
  });

  it('marks amendments and keeps unparseable dates null, never guessed', () => {
    const payload = {
      filings: {
        recent: {
          accessionNumber: ['0000320193-25-000001'],
          filingDate: ['not-a-date'],
          form: ['10-K/A'],
          primaryDocument: ['aapl-20250927.htm'],
          reportDate: [''],
        },
      },
    };
    const { annual } = parseEdgarSubmissions(payload, 320193);
    expect(annual).toHaveLength(1);
    expect(annual[0]).toMatchObject({
      title: '10-K — Annual report (amended)',
      date: null,
    });
  });

  it('returns empty buckets for a missing recent block', () => {
    expect(parseEdgarSubmissions({}, 320193)).toEqual({
      annual: [],
      quarterly: [],
      current: [],
    });
  });
});

describe('edgar URL builders', () => {
  it('builds the archive URL with the unpadded CIK and dashes stripped', () => {
    expect(
      edgarDocumentUrl(320193, '0000320193-25-000108', 'aapl-20250927.htm'),
    ).toBe(
      'https://www.sec.gov/Archives/edgar/data/320193/000032019325000108/aapl-20250927.htm',
    );
  });

  it('builds the company browse and search URLs', () => {
    expect(edgarCompanyUrl(320193)).toBe(
      'https://www.sec.gov/edgar/browse/?CIK=0000320193',
    );
    expect(edgarSearchUrl('AAPL')).toContain('sec.gov/edgar/search');
    expect(edgarSearchUrl('AAPL')).toContain('AAPL');
  });
});

describe('EdgarClient', () => {
  it('resolves a ticker to its CIK and returns bucketed filings', async () => {
    const calls: string[] = [];
    const client = new EdgarClient(mockFetch(calls) as unknown as typeof fetch);
    const result = await client.fetchFilings('aapl');
    expect(result.available).toBe(true);
    expect(result.cik).toBe('0000320193');
    expect(result.companyName).toBe('Apple Inc.');
    expect(result.annual).toHaveLength(2);
    expect(result.quarterly).toHaveLength(1);
    expect(result.current).toHaveLength(1);
    // The SEC User-Agent is required: both calls carry it.
    expect(calls).toEqual([
      'https://www.sec.gov/files/company_tickers.json',
      'https://data.sec.gov/submissions/CIK0000320193.json',
    ]);
  });

  it('sends the required FinVerse User-Agent header', async () => {
    const seen: Record<string, string>[] = [];
    const fetchFn = jest.fn(async (url: string) => {
      seen.push({ url });
      if (url.includes('company_tickers.json')) {
        return mockResponse(TICKERS_PAYLOAD);
      }
      return mockResponse(AAPL_SUBMISSIONS);
    });
    // Capture the options argument too.
    const capturing = jest.fn(
      async (url: string, options: { headers?: Record<string, string> }) => {
        seen.push({ userAgent: options.headers?.['User-Agent'] ?? '' });
        return fetchFn(url);
      },
    );
    const client = new EdgarClient(capturing as unknown as typeof fetch);
    await client.fetchFilings('AAPL');
    expect(
      seen.some(
        (entry) =>
          entry.userAgent === 'FinVerse/1.0 (vivekbartwal76@gmail.com)',
      ),
    ).toBe(true);
  });

  it('returns unavailable for an unknown ticker without a submissions call', async () => {
    const calls: string[] = [];
    const client = new EdgarClient(mockFetch(calls) as unknown as typeof fetch);
    const result = await client.fetchFilings('ZZZZZ');
    expect(result.available).toBe(false);
    expect(result.cik).toBeNull();
    expect(result.annual).toEqual([]);
    expect(calls).toEqual(['https://www.sec.gov/files/company_tickers.json']);
  });

  it('returns unavailable for a non-US symbol without any network call', async () => {
    const fetchFn = jest.fn(async () => mockResponse({}));
    const client = new EdgarClient(fetchFn as unknown as typeof fetch);
    expect((await client.fetchFilings('RELIANCE.NS')).available).toBe(false);
    expect((await client.fetchFilings('^NSEI')).available).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fails open when the SEC is unreachable', async () => {
    const failing = jest.fn(async () => {
      throw new Error('network down');
    });
    const client = new EdgarClient(failing as unknown as typeof fetch);
    const result = await client.fetchFilings('AAPL');
    expect(result.available).toBe(false);
    expect(result.annual).toEqual([]);
  });

  it('caches submissions: a second call makes no new fetch', async () => {
    const calls: string[] = [];
    const fetchFn = mockFetch(calls);
    const client = new EdgarClient(fetchFn as unknown as typeof fetch);
    await client.fetchFilings('AAPL');
    await client.fetchFilings('AAPL');
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(calls).toHaveLength(2);
  });
});

describe('FilingsService with EDGAR', () => {
  const mockClients = () => ({
    nse: { fetchAnnouncements: jest.fn() },
    bse: { fetchAnnouncements: jest.fn() },
  });

  function edgarMock() {
    const calls: string[] = [];
    return {
      client: new EdgarClient(mockFetch(calls) as unknown as typeof fetch),
      calls,
    };
  }

  it('shows live 10-K / 10-Q / 8-K for a US ticker', async () => {
    const { nse, bse } = mockClients();
    const { client } = edgarMock();
    const service = new FilingsService(
      nse as unknown as NseClient,
      bse as unknown as BseClient,
      client,
    );
    const result = await service.getFilings('AAPL');
    expect(result.categories['annual-reports'].status).toBe('live');
    expect(result.categories['annual-reports'].entries).toHaveLength(2);
    expect(result.categories['quarterly-results'].status).toBe('live');
    expect(result.categories['quarterly-results'].entries).toHaveLength(1);
    expect(result.categories.announcements.status).toBe('live');
    expect(result.categories.announcements.entries).toHaveLength(1);
    expect(result.categories.announcements.entries[0]!.source).toBe(
      'SEC EDGAR',
    );
    // No NSE/BSE fetch was attempted for a US ticker with live EDGAR.
    expect(nse.fetchAnnouncements).not.toHaveBeenCalled();
    expect(bse.fetchAnnouncements).not.toHaveBeenCalled();
  });

  it('falls back to links-only with a SEC search link when EDGAR is down', async () => {
    const { nse, bse } = mockClients();
    nse.fetchAnnouncements.mockResolvedValue({
      available: false,
      entries: [],
      fetchedAt: '2026-12-05T10:00:00.000Z',
    });
    const failing = new EdgarClient(
      jest.fn(async () => {
        throw new Error('network down');
      }) as unknown as typeof fetch,
    );
    const service = new FilingsService(
      nse as unknown as NseClient,
      bse as unknown as BseClient,
      failing,
    );
    const result = await service.getFilings('AAPL');
    expect(result.categories['annual-reports'].status).toBe('links-only');
    expect(result.categories['annual-reports'].entries).toEqual([]);
    expect(
      result.categories['annual-reports'].links.some(
        (link) => link.source === 'SEC EDGAR',
      ),
    ).toBe(true);
    expect(
      result.categories['annual-reports'].links.some(
        (link) => link.source === 'NSE',
      ),
    ).toBe(false);
  });

  it('keeps an Indian ticker on the exchange feeds, never EDGAR', async () => {
    const { nse, bse } = mockClients();
    nse.fetchAnnouncements.mockResolvedValue({
      available: true,
      entries: [
        {
          title: 'Board meeting outcome',
          date: '2026-11-25',
          source: 'NSE',
          url: 'https://www.nseindia.com/x',
          documentType: 'announcement',
        },
      ],
      fetchedAt: '2026-11-25T10:00:00.000Z',
    });
    bse.fetchAnnouncements.mockResolvedValue({
      available: false,
      entries: [],
      fetchedAt: '2026-11-25T10:00:00.000Z',
    });
    const { client, calls } = edgarMock();
    const service = new FilingsService(
      nse as unknown as NseClient,
      bse as unknown as BseClient,
      client,
    );
    const result = await service.getFilings('HDFCBANK');
    expect(result.categories['annual-reports'].status).toBe('links-only');
    expect(result.categories.announcements.status).toBe('live');
    expect(result.categories.announcements.entries[0]!.source).toBe('NSE');
    expect(calls).toEqual([]);
  });
});
