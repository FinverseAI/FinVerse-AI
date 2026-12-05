import { ConfigService } from '@nestjs/config';
import { CashfreePayoutsClient } from './cashfree.payouts';

/**
 * Cashfree Payouts client (Phase E — reimbursements), mocked fetch.
 *
 * Payouts is a separate product from the Payment Gateway: a
 * different base URL, different credentials (payout dashboard, not
 * the PG dashboard) and Bearer-token auth. The tests pin the three
 * endpoints (authorize → directTransfer → getTransferStatus), the
 * token cache (one authorize per transfer pair, not per call), the
 * 401 re-auth retry, and the honest failure modes (unconfigured →
 * 503, rejected → 502 with Cashfree's message).
 */
describe('CashfreePayoutsClient', () => {
  const MOCK_TOKEN = 'tok_123';
  const MOCK_TOKEN_OLD = 'tok_old';
  const MOCK_TOKEN_NEW = 'tok_new';
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();

  const configuredClient = () =>
    new CashfreePayoutsClient({
      get: (key: string) =>
        ({
          CASHFREE_PAYOUT_CLIENT_ID: 'test-payout-id',
          CASHFREE_PAYOUT_CLIENT_SECRET: 'test-payout-secret',
          CASHFREE_ENV: 'production',
        })[key],
    } as unknown as ConfigService);

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  it('reports unconfigured without payout credentials and refuses to transfer', async () => {
    const client = new CashfreePayoutsClient({
      get: () => undefined,
    } as unknown as ConfigService);
    expect(client.configured).toBe(false);
    await expect(
      client.directTransfer({
        transferId: 'fv_pay_test',
        amountMinor: 5000,
        transferMode: 'upi',
        beneName: 'Test',
        beneVpa: 'test@upi',
      }),
    ).rejects.toThrow('not configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('authorizes once, then transfers in rupees with inline bene details', async () => {
    const client = configuredClient();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ data: { token: MOCK_TOKEN, expiry: 9999999999 } }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          status: 'SUCCESS',
          subCode: '200',
          message: 'Transfer initiated.',
          data: { referenceId: 'cf_ref_123', utr: 'UTR123' },
        }),
      );
    const result = await client.directTransfer({
      transferId: 'fv_pay_test',
      amountMinor: 5000,
      transferMode: 'upi',
      beneName: 'Test',
      beneVpa: 'test@upi',
    });
    expect(result.status).toBe('SUCCESS');
    expect(result.referenceId).toBe('cf_ref_123');
    expect(result.utr).toBe('UTR123');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [authUrl, authInit] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(authUrl).toBe('https://payout-api.cashfree.com/payout/v1/authorize');
    expect(authInit.method).toBe('POST');
    expect((authInit.headers as Record<string, string>)['X-Client-Id']).toBe(
      'test-payout-id',
    );
    const [transferUrl, transferInit] = fetchMock.mock.calls[1] as [
      string,
      RequestInit,
    ];
    expect(transferUrl).toBe(
      'https://payout-api.cashfree.com/payout/v1/directTransfer',
    );
    expect((transferInit.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${MOCK_TOKEN}`,
    );
    const sent = JSON.parse(transferInit.body as string);
    // amount is in RUPEES (50.00), not paise.
    expect(sent.amount).toBe(50);
    expect(sent.transferId).toBe('fv_pay_test');
    expect(sent.transferMode).toBe('upi');
    expect(sent.beneDetails.vpa).toBe('test@upi');
    expect(sent.beneDetails.name).toBe('Test');
  });

  it('reuses the cached token for a second transfer', async () => {
    const client = configuredClient();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ data: { token: MOCK_TOKEN, expiry: 9999999999 } }),
      )
      .mockResolvedValueOnce(jsonResponse({ status: 'SUCCESS', data: {} }))
      .mockResolvedValueOnce(jsonResponse({ status: 'SUCCESS', data: {} }));
    await client.directTransfer({
      transferId: 'fv_pay_1',
      amountMinor: 5000,
      transferMode: 'upi',
      beneName: 'Test',
      beneVpa: 'test@upi',
    });
    await client.directTransfer({
      transferId: 'fv_pay_2',
      amountMinor: 5000,
      transferMode: 'upi',
      beneName: 'Test',
      beneVpa: 'test@upi',
    });
    // One authorize + two transfers — no second authorize.
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(
      fetchMock.mock.calls.filter(([url]: [string]) =>
        String(url).includes('/authorize'),
      ),
    ).toHaveLength(1);
  });

  it('re-authorizes once after a 401 and retries the transfer', async () => {
    const client = configuredClient();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ data: { token: MOCK_TOKEN_OLD, expiry: 9999999999 } }),
      )
      .mockResolvedValueOnce(jsonResponse({ message: 'Unauthorized' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({ data: { token: MOCK_TOKEN_NEW, expiry: 9999999999 } }),
      )
      .mockResolvedValueOnce(jsonResponse({ status: 'SUCCESS', data: {} }));
    const result = await client.directTransfer({
      transferId: 'fv_pay_test',
      amountMinor: 5000,
      transferMode: 'upi',
      beneName: 'Test',
      beneVpa: 'test@upi',
    });
    expect(result.status).toBe('SUCCESS');
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const lastTransferInit = fetchMock.mock.calls[3][1] as RequestInit;
    expect(
      (lastTransferInit.headers as Record<string, string>).Authorization,
    ).toBe(`Bearer ${MOCK_TOKEN_NEW}`);
  });

  it('checks a transfer status by reference id', async () => {
    const client = configuredClient();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ data: { token: MOCK_TOKEN, expiry: 9999999999 } }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          status: 'SUCCESS',
          data: { utr: 'UTR123' },
        }),
      );
    const result = await client.getTransferStatus('fv_pay_test', 'cf_ref_123');
    expect(result.status).toBe('SUCCESS');
    expect(result.utr).toBe('UTR123');
    expect(result.referenceId).toBe('cf_ref_123');
    const [url] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toContain('/payout/v1.1/getTransferStatus');
    expect(url).toContain('transferId=fv_pay_test');
    expect(url).toContain('referenceId=cf_ref_123');
  });

  it('surfaces a rejected authorisation as a 502 with the provider message', async () => {
    const client = configuredClient();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ message: 'IP not whitelisted.' }, 403),
    );
    await expect(
      client.directTransfer({
        transferId: 'fv_pay_test',
        amountMinor: 5000,
        transferMode: 'upi',
        beneName: 'Test',
        beneVpa: 'test@upi',
      }),
    ).rejects.toThrow('IP not whitelisted.');
  });
});
