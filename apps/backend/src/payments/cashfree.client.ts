import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolveCashfreeConfig, type CashfreeConfig } from './cashfree.config';

/**
 * Cashfree Payment Gateway client (Phase A — Foundation).
 *
 * Talks to the PG Orders API only: create an order (returns the
 * `payment_session_id` the checkout uses) and fetch an order's live
 * status. No SDK is used — the calls are plain fetch with the three
 * Cashfree headers (`x-client-id`, `x-client-secret`,
 * `x-api-version`), which keeps the integration auditable and avoids a
 * dependency the VM cannot install.
 *
 * Amounts are passed in minor units (paise) and converted to rupees
 * with exactly two decimals at the boundary, so no float ever leaks
 * into a Cashfree request.
 */
export interface CashfreeOrderRequest {
  orderId: string;
  /** Amount in minor units (paise). Must be >= 100 (₹1, Cashfree's minimum). */
  amountMinor: number;
  currency: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
}

export interface CashfreeOrderResponse {
  cfOrderId: string;
  orderId: string;
  orderStatus: string;
  paymentSessionId: string;
  orderAmount: number;
  orderCurrency: string;
  orderExpiryTime?: string;
}

export interface CashfreeOrderStatus {
  orderId: string;
  cfOrderId: string;
  orderStatus: string;
  orderAmount: number;
  orderCurrency: string;
}

const FETCH_TIMEOUT_MS = 10_000;

/**
 * Verify a Cashfree webhook signature.
 *
 * Cashfree docs (Payloads and Signatures,
 * https://www.cashfree.com/docs/api-reference/webhooks/payloads-and-signatures):
 * the signature is in the `x-webhook-signature` header, the timestamp
 * in `x-webhook-timestamp`, and
 *   signedPayload     = x-webhook-timestamp + rawBody   (no separator)
 *   expectedSignature = Base64Encode(HMAC-SHA256(signedPayload, clientSecret))
 * Always computed over the RAW request body — parsing and re-serialising
 * JSON can change whitespace or field order and will break verification.
 * Comparison is constant-time; a missing header or secret fails closed.
 */
export function verifyCashfreeWebhookSignature(
  signature: string | undefined,
  timestamp: string | undefined,
  rawBody: Buffer | string,
  secretKey: string | undefined,
): boolean {
  if (!signature || !timestamp || !secretKey) return false;
  const body =
    typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
  const expected = createHmac('sha256', Buffer.from(secretKey, 'utf8'))
    .update(Buffer.concat([Buffer.from(timestamp, 'utf8'), body]))
    .digest('base64');
  const expectedBuffer = Buffer.from(expected, 'latin1');
  const signatureBuffer = Buffer.from(signature, 'latin1');
  return (
    expectedBuffer.length === signatureBuffer.length &&
    timingSafeEqual(expectedBuffer, signatureBuffer)
  );
}

function errorMessage(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const message = (data as { message?: unknown }).message;
  return typeof message === 'string' && message.trim() ? message : null;
}

@Injectable()
export class CashfreeClient {
  private readonly config: CashfreeConfig;

  constructor(configService: ConfigService) {
    this.config = resolveCashfreeConfig((key) =>
      configService.get<string>(key),
    );
  }

  get configured(): boolean {
    return this.config.configured;
  }

  verifyWebhookSignature(
    signature: string | undefined,
    timestamp: string | undefined,
    rawBody: Buffer | string,
  ): boolean {
    return verifyCashfreeWebhookSignature(
      signature,
      timestamp,
      rawBody,
      this.config.secretKey,
    );
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const { appId, secretKey } = this.config;
    if (!this.config.configured || !appId || !secretKey) {
      throw new ServiceUnavailableException(
        'Cashfree payments are not configured. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY.',
      );
    }
    let response: Response;
    try {
      response = await fetch(`${this.config.baseUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-api-version': this.config.apiVersion,
          'x-client-id': appId,
          'x-client-secret': secretKey,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Cashfree is unreachable. Please try again.',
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
          ? `Cashfree rejected the request: ${detail.slice(0, 200)}`
          : `Cashfree rejected the request (${response.status}).`,
      );
    }
    return data as T;
  }

  async createOrder(
    input: CashfreeOrderRequest,
  ): Promise<CashfreeOrderResponse> {
    const data = await this.request<Record<string, unknown>>(
      'POST',
      '/orders',
      {
        order_id: input.orderId,
        // Exactly two decimals: (amountMinor / 100) can produce binary
        // float artefacts, so round through a fixed-point string first.
        order_amount: Number((input.amountMinor / 100).toFixed(2)),
        order_currency: input.currency,
        customer_details: {
          customer_id: input.customerId,
          ...(input.customerName ? { customer_name: input.customerName } : {}),
          ...(input.customerEmail
            ? { customer_email: input.customerEmail }
            : {}),
        },
      },
    );
    const cfOrderId = data.cf_order_id;
    const paymentSessionId = data.payment_session_id;
    const orderStatus = data.order_status;
    const orderAmount = data.order_amount;
    if (
      (typeof cfOrderId !== 'string' && typeof cfOrderId !== 'number') ||
      typeof paymentSessionId !== 'string' ||
      typeof orderStatus !== 'string' ||
      typeof orderAmount !== 'number'
    ) {
      throw new BadGatewayException(
        'Cashfree returned an order without the expected fields.',
      );
    }
    return {
      cfOrderId: String(cfOrderId),
      orderId: input.orderId,
      orderStatus,
      paymentSessionId,
      orderAmount,
      orderCurrency:
        typeof data.order_currency === 'string'
          ? data.order_currency
          : input.currency,
      orderExpiryTime:
        typeof data.order_expiry_time === 'string'
          ? data.order_expiry_time
          : undefined,
    };
  }

  async fetchOrder(orderId: string): Promise<CashfreeOrderStatus> {
    const data = await this.request<Record<string, unknown>>(
      'GET',
      `/orders/${encodeURIComponent(orderId)}`,
    );
    const cfOrderId = data.cf_order_id;
    const orderStatus = data.order_status;
    const orderAmount = data.order_amount;
    if (
      (typeof cfOrderId !== 'string' && typeof cfOrderId !== 'number') ||
      typeof orderStatus !== 'string' ||
      typeof orderAmount !== 'number'
    ) {
      throw new BadGatewayException(
        'Cashfree returned an order without the expected fields.',
      );
    }
    return {
      orderId,
      cfOrderId: String(cfOrderId),
      orderStatus,
      orderAmount,
      orderCurrency:
        typeof data.order_currency === 'string' ? data.order_currency : 'INR',
    };
  }
}
