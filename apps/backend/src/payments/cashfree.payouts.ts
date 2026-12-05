import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolveCashfreeConfig, type CashfreeConfig } from './cashfree.config';

/**
 * Cashfree Payouts client (Phase E — reimbursements).
 *
 * Payouts is a SEPARATE Cashfree product from the Payment Gateway:
 * different base URL (`https://payout-api.cashfree.com` in
 * production), different credentials (from the payout dashboard, NOT
 * the PG dashboard) and Bearer-token auth instead of header auth.
 * Endpoints verified against Cashfree's Payouts docs on 2026-12-05
 * (Standard Transfer + Direct Transfer v1 reference):
 *   POST /payout/v1/authorize        → Bearer token (X-Client-Id /
 *                                       X-Client-Secret headers)
 *   POST /payout/v1/directTransfer   → send money to a bank account
 *                                       or UPI with inline beneficiary
 *                                       details (no pre-registration)
 *   GET  /payout/v1.1/getTransferStatus?referenceId=…&transferId=…
 *
 * Two honest failure modes, both surfaced instead of faked:
 * - credentials unset → 503 "Payouts are not configured".
 * - authorize/transfer rejected (Payouts not activated on the
 *   account, or the server IP not whitelisted in the payout
 *   dashboard) → 502 with Cashfree's message. Render's free tier has
 *   no static egress IP, so IP whitelisting is a real deployment
 *   caveat — see the Phase B/C/E report.
 *
 * directTransfer requires amount > ₹1.00 — a ₹1 payout is rejected
 * by Cashfree itself, so the service validates a higher minimum.
 */

export type PayoutTransferMode =
  'banktransfer' | 'neft' | 'imps' | 'rtgs' | 'upi' | 'paytm' | 'amazonpay';

export interface PayoutTransferRequest {
  transferId: string;
  /** Amount in minor units (paise). Must be > 100 (₹1). */
  amountMinor: number;
  transferMode: PayoutTransferMode;
  beneName: string;
  beneVpa?: string;
  beneAccount?: string;
  beneIfsc?: string;
  benePhone?: string;
  beneEmail?: string;
}

export interface PayoutTransferResponse {
  status: string;
  subCode: string | null;
  message: string | null;
  referenceId: string | null;
  utr: string | null;
}

const FETCH_TIMEOUT_MS = 10_000;

function errorMessage(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const message = (data as { message?: unknown }).message;
  return typeof message === 'string' && message.trim() ? message : null;
}

@Injectable()
export class CashfreePayoutsClient {
  private readonly config: CashfreeConfig;
  private token: string | null = null;
  private tokenExpiresAt = 0;

  constructor(configService: ConfigService) {
    this.config = resolveCashfreeConfig((key) =>
      configService.get<string>(key),
    );
  }

  get configured(): boolean {
    return this.config.payoutsConfigured;
  }

  private async authorize(): Promise<string> {
    const { payoutClientId, payoutClientSecret } = this.config;
    if (
      !this.config.payoutsConfigured ||
      !payoutClientId ||
      !payoutClientSecret
    ) {
      throw new ServiceUnavailableException(
        'Cashfree Payouts are not configured on this account. Set CASHFREE_PAYOUT_CLIENT_ID and CASHFREE_PAYOUT_CLIENT_SECRET.',
      );
    }
    let response: Response;
    try {
      response = await fetch(
        `${this.config.payoutBaseUrl}/payout/v1/authorize`,
        {
          method: 'POST',
          headers: {
            'X-Client-Id': payoutClientId,
            'X-Client-Secret': payoutClientSecret,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        },
      );
    } catch {
      throw new ServiceUnavailableException(
        'Cashfree Payouts is unreachable. Please try again.',
      );
    }
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok) {
      const detail = errorMessage(data);
      throw new BadGatewayException(
        detail
          ? `Cashfree Payouts rejected the authorisation: ${detail.slice(0, 200)}`
          : `Cashfree Payouts rejected the authorisation (${response.status}). Payouts may not be activated on this account, or the server IP may not be whitelisted.`,
      );
    }
    const record =
      typeof data === 'object' && data !== null
        ? (data as Record<string, unknown>)
        : {};
    const inner =
      typeof record.data === 'object' && record.data !== null
        ? (record.data as Record<string, unknown>)
        : record;
    const token = inner.token;
    if (typeof token !== 'string' || !token) {
      throw new BadGatewayException(
        'Cashfree Payouts returned an authorisation without a token.',
      );
    }
    // Cashfree tokens live ~1h; cache for 50 minutes and refresh early.
    const expiry = inner.expiry;
    const expiresInMs =
      typeof expiry === 'number'
        ? Math.max(60_000, expiry * 1000 - Date.now())
        : 50 * 60 * 1000;
    this.token = token;
    this.tokenExpiresAt = Date.now() + Math.min(expiresInMs, 50 * 60 * 1000);
    return token;
  }

  private async bearerToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.token && Date.now() < this.tokenExpiresAt) {
      return this.token;
    }
    return this.authorize();
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    retryAuth = true,
  ): Promise<T> {
    const token = await this.bearerToken();
    let response: Response;
    try {
      response = await fetch(`${this.config.payoutBaseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Cashfree Payouts is unreachable. Please try again.',
      );
    }
    if (response.status === 401 && retryAuth) {
      this.token = null;
      return this.request<T>(method, path, body, false);
    }
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok) {
      const detail = errorMessage(data);
      throw new BadGatewayException(
        detail
          ? `Cashfree Payouts rejected the request: ${detail.slice(0, 200)}`
          : `Cashfree Payouts rejected the request (${response.status}).`,
      );
    }
    return data as T;
  }

  async directTransfer(
    input: PayoutTransferRequest,
  ): Promise<PayoutTransferResponse> {
    const data = await this.request<Record<string, unknown>>(
      'POST',
      '/payout/v1/directTransfer',
      {
        amount: Number((input.amountMinor / 100).toFixed(2)),
        transferId: input.transferId,
        transferMode: input.transferMode,
        beneDetails: {
          name: input.beneName,
          ...(input.benePhone ? { phone: input.benePhone } : {}),
          ...(input.beneEmail ? { email: input.beneEmail } : {}),
          ...(input.beneAccount ? { bankAccount: input.beneAccount } : {}),
          ...(input.beneIfsc ? { ifsc: input.beneIfsc } : {}),
          ...(input.beneVpa ? { vpa: input.beneVpa } : {}),
        },
      },
    );
    const status = data.status;
    if (typeof status !== 'string') {
      throw new BadGatewayException(
        'Cashfree Payouts returned a transfer without the expected fields.',
      );
    }
    const inner =
      typeof data.data === 'object' && data.data !== null
        ? (data.data as Record<string, unknown>)
        : {};
    const referenceId = inner.referenceId;
    const utr = inner.utr;
    const subCode = data.subCode;
    const message = errorMessage(data);
    return {
      status,
      subCode:
        typeof subCode === 'string' || typeof subCode === 'number'
          ? String(subCode)
          : null,
      message,
      referenceId:
        typeof referenceId === 'string' || typeof referenceId === 'number'
          ? String(referenceId)
          : null,
      utr: typeof utr === 'string' ? utr : null,
    };
  }

  async getTransferStatus(
    transferId: string,
    referenceId?: string | null,
  ): Promise<PayoutTransferResponse> {
    const params = new URLSearchParams({ transferId });
    if (referenceId) params.set('referenceId', referenceId);
    const data = await this.request<Record<string, unknown>>(
      'GET',
      `/payout/v1.1/getTransferStatus?${params.toString()}`,
    );
    const status = data.status;
    if (typeof status !== 'string') {
      throw new BadGatewayException(
        'Cashfree Payouts returned a transfer status without the expected fields.',
      );
    }
    const inner =
      typeof data.data === 'object' && data.data !== null
        ? (data.data as Record<string, unknown>)
        : {};
    const utr = inner.utr;
    const subCode = data.subCode;
    return {
      status,
      subCode:
        typeof subCode === 'string' || typeof subCode === 'number'
          ? String(subCode)
          : null,
      message: errorMessage(data),
      referenceId: referenceId ?? null,
      utr: typeof utr === 'string' ? utr : null,
    };
  }
}
