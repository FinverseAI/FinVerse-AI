import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolveCashfreeConfig, type CashfreeConfig } from './cashfree.config';

/**
 * Cashfree Payment Gateway client (Phase A — Foundation, extended in
 * Phases B/E).
 *
 * Talks to the PG Orders API (create an order, fetch its live status),
 * the Subscriptions API (create/fetch/manage a mandate subscription,
 * list its charges) and the Refunds API (create/fetch a refund) — all
 * on the same PG base URL with the same three headers. No SDK is
 * used — the calls are plain fetch, which keeps the integration
 * auditable and avoids a dependency the VM cannot install.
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
  /** Where Cashfree sends the user after checkout (Phase C). */
  returnUrl?: string;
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

export interface CashfreeSubscriptionRequest {
  subscriptionId: string;
  /** The dashboard-created Cashfree Plan id (holds the price). */
  planId: string;
  customerId: string;
  customerName?: string;
  customerEmail: string;
  /** Where Cashfree sends the user after authorisation. */
  returnUrl?: string;
}

export interface CashfreeSubscriptionResponse {
  subscriptionId: string;
  cfSubscriptionId: string | null;
  subscriptionSessionId: string;
  status: string;
}

export interface CashfreeSubscriptionStatus {
  subscriptionId: string;
  status: string;
  planId: string | null;
  /** Plan recurring amount in rupees, when Cashfree reports it. */
  planAmount: number | null;
}

export interface CashfreeSubscriptionPayment {
  cfPaymentId: string | null;
  amount: number | null;
  status: string;
  chargedAt: string | null;
}

/**
 * A Cashfree Plan, as returned by GET /pg/plans/{plan_id}
 * (Fetch Plan — https://www.cashfree.com/docs/api-reference/payments/latest/subscription/fetch-plan).
 * Amounts are normalised to minor units (paise) at the boundary, the
 * same convention as the rest of this client. The plan is the single
 * source of the Pro price: FinVerse Pro is ₹99/month (decided by
 * Vivek, 5 Dec 2026), and the Cashfree Plan created in the dashboard
 * holds that ₹99 — this code never hard-codes it.
 */
export interface CashfreePlan {
  planId: string;
  planName: string | null;
  planType: string | null;
  currency: string;
  /** Recurring charge per cycle, in minor units (₹99 → 9900). */
  recurringAmountMinor: number | null;
  /** Billing interval, e.g. MONTH with intervals 1 = every month. */
  intervalType: string | null;
  intervals: number | null;
  status: string | null;
}

export interface CashfreeRefundRequest {
  refundId: string;
  /** Amount in minor units (paise). */
  amountMinor: number;
  note?: string;
}

export interface CashfreeRefundResponse {
  cfRefundId: string;
  refundId: string;
  status: string;
  amount: number | null;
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

  /** The resolved environment (production | sandbox). */
  get environment(): string {
    return this.config.environment;
  }

  /** The dashboard-created Pro plan id, if configured (Phase B). */
  get proPlanId(): string | undefined {
    return this.config.proPlanId;
  }

  get proConfigured(): boolean {
    return this.config.proConfigured;
  }

  get subscriptionCronSecret(): string | undefined {
    return this.config.subscriptionCronSecret;
  }

  get payoutsConfigured(): boolean {
    return this.config.payoutsConfigured;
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
        ...(input.returnUrl
          ? { order_meta: { return_url: input.returnUrl } }
          : {}),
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

  /**
   * Subscriptions (Phase B).
   *
   * Endpoints verified against Cashfree's Subscriptions API
   * (UPI AutoPay integration guide + API reference, 2026-12-05):
   *   POST /subscriptions            → subscription_session_id
   *   GET  /subscriptions/{id}       → status + plan details
   *   POST /subscriptions/{id}/manage → {action: PAUSE|ACTIVATE|CANCEL}
   *   GET  /subscriptions/{id}/payments → charge history
   * All on the same PG base URL with the same three headers. The
   * plan is referenced by id — its price lives in the Cashfree
   * dashboard, never in this code.
   */
  async createSubscription(
    input: CashfreeSubscriptionRequest,
  ): Promise<CashfreeSubscriptionResponse> {
    const data = await this.request<Record<string, unknown>>(
      'POST',
      '/subscriptions',
      {
        subscription_id: input.subscriptionId,
        customer_details: {
          customer_id: input.customerId,
          customer_email: input.customerEmail,
          ...(input.customerName ? { customer_name: input.customerName } : {}),
        },
        plan_details: { plan_id: input.planId },
        ...(input.returnUrl
          ? { subscription_meta: { return_url: input.returnUrl } }
          : {}),
      },
    );
    const subscriptionSessionId = data.subscription_session_id;
    const subscriptionId = data.subscription_id;
    if (
      typeof subscriptionSessionId !== 'string' ||
      typeof subscriptionId !== 'string'
    ) {
      throw new BadGatewayException(
        'Cashfree returned a subscription without the expected fields.',
      );
    }
    const status = data.subscription_status;
    return {
      subscriptionId,
      cfSubscriptionId:
        typeof data.cf_subscription_id === 'string'
          ? data.cf_subscription_id
          : null,
      subscriptionSessionId,
      status: typeof status === 'string' ? status : 'INITIALIZED',
    };
  }

  async fetchSubscription(
    subscriptionId: string,
  ): Promise<CashfreeSubscriptionStatus> {
    const data = await this.request<Record<string, unknown>>(
      'GET',
      `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    );
    const status = data.subscription_status;
    if (typeof status !== 'string') {
      throw new BadGatewayException(
        'Cashfree returned a subscription without the expected fields.',
      );
    }
    const planDetails =
      typeof data.plan_details === 'object' && data.plan_details !== null
        ? (data.plan_details as Record<string, unknown>)
        : {};
    const planAmount = planDetails.plan_recurring_amount;
    return {
      subscriptionId,
      status,
      planId:
        typeof planDetails.plan_id === 'string'
          ? planDetails.plan_id
          : typeof data.plan_id === 'string'
            ? data.plan_id
            : null,
      planAmount: typeof planAmount === 'number' ? planAmount : null,
    };
  }

  /**
   * Fetch a Cashfree Plan by id (GET /pg/plans/{plan_id}).
   *
   * This is how the Pro price reaches the UI: the plan holds the
   * price, the server reads it live, the frontend displays exactly
   * what Cashfree returns. No price is hard-coded anywhere in the
   * app — FinVerse Pro is ₹99/month because the dashboard plan says
   * so (decided by Vivek, 5 Dec 2026).
   */
  async fetchPlan(planId: string): Promise<CashfreePlan> {
    const data = await this.request<Record<string, unknown>>(
      'GET',
      `/plans/${encodeURIComponent(planId)}`,
    );
    const id = data.plan_id;
    if (typeof id !== 'string') {
      throw new BadGatewayException(
        'Cashfree returned a plan without the expected fields.',
      );
    }
    const recurring = data.plan_recurring_amount;
    const intervals = data.plan_intervals;
    return {
      planId: id,
      planName: typeof data.plan_name === 'string' ? data.plan_name : null,
      planType: typeof data.plan_type === 'string' ? data.plan_type : null,
      currency:
        typeof data.plan_currency === 'string' ? data.plan_currency : 'INR',
      recurringAmountMinor:
        typeof recurring === 'number' ? Math.round(recurring * 100) : null,
      intervalType:
        typeof data.plan_interval_type === 'string'
          ? data.plan_interval_type
          : null,
      intervals: typeof intervals === 'number' ? intervals : null,
      status: typeof data.plan_status === 'string' ? data.plan_status : null,
    };
  }

  async manageSubscription(
    subscriptionId: string,
    action: 'PAUSE' | 'ACTIVATE' | 'CANCEL',
  ): Promise<CashfreeSubscriptionStatus> {
    const data = await this.request<Record<string, unknown>>(
      'POST',
      `/subscriptions/${encodeURIComponent(subscriptionId)}/manage`,
      { action },
    );
    const status = data.subscription_status;
    if (typeof status !== 'string') {
      throw new BadGatewayException(
        'Cashfree returned a subscription without the expected fields.',
      );
    }
    return {
      subscriptionId,
      status,
      planId: null,
      planAmount: null,
    };
  }

  async fetchSubscriptionPayments(
    subscriptionId: string,
  ): Promise<CashfreeSubscriptionPayment[]> {
    const data = await this.request<unknown>(
      'GET',
      `/subscriptions/${encodeURIComponent(subscriptionId)}/payments`,
    );
    const list = Array.isArray(data)
      ? data
      : typeof data === 'object' && data !== null
        ? ((data as Record<string, unknown>).payments ??
          (data as Record<string, unknown>).data)
        : null;
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (item): item is Record<string, unknown> =>
          typeof item === 'object' && item !== null,
      )
      .map((item) => {
        const status = item.subscription_payment_status ?? item.status;
        const amount = item.subscription_payment_amount ?? item.amount ?? null;
        const chargedAt =
          item.subscription_payment_time ?? item.charged_at ?? null;
        const cfPaymentId =
          item.cf_payment_id ?? item.subscription_payment_id ?? null;
        return {
          cfPaymentId:
            typeof cfPaymentId === 'string' || typeof cfPaymentId === 'number'
              ? String(cfPaymentId)
              : null,
          amount: typeof amount === 'number' ? amount : null,
          status: typeof status === 'string' ? status : 'UNKNOWN',
          chargedAt: typeof chargedAt === 'string' ? chargedAt : null,
        };
      });
  }

  /**
   * Refunds (Phase E).
   *
   * Endpoints verified against Cashfree's Refunds API reference
   * (2026-12-05):
   *   POST /orders/{order_id}/refunds → {cf_refund_id, refund_status}
   *   GET  /orders/{order_id}/refunds/{refund_id}
   * refund_amount is in rupees (decimals allowed); refund_id is the
   * merchant-generated idempotency key for the refund.
   */
  async createRefund(
    orderId: string,
    input: CashfreeRefundRequest,
  ): Promise<CashfreeRefundResponse> {
    const data = await this.request<Record<string, unknown>>(
      'POST',
      `/orders/${encodeURIComponent(orderId)}/refunds`,
      {
        refund_amount: Number((input.amountMinor / 100).toFixed(2)),
        refund_id: input.refundId,
        ...(input.note ? { refund_note: input.note } : {}),
      },
    );
    const cfRefundId = data.cf_refund_id;
    const status = data.refund_status;
    if (
      (typeof cfRefundId !== 'string' && typeof cfRefundId !== 'number') ||
      typeof status !== 'string'
    ) {
      throw new BadGatewayException(
        'Cashfree returned a refund without the expected fields.',
      );
    }
    const amount = data.refund_amount;
    return {
      cfRefundId: String(cfRefundId),
      refundId: input.refundId,
      status,
      amount: typeof amount === 'number' ? amount : null,
    };
  }

  async fetchRefund(
    orderId: string,
    refundId: string,
  ): Promise<CashfreeRefundResponse> {
    const data = await this.request<Record<string, unknown>>(
      'GET',
      `/orders/${encodeURIComponent(orderId)}/refunds/${encodeURIComponent(refundId)}`,
    );
    const cfRefundId = data.cf_refund_id;
    const status = data.refund_status;
    if (
      (typeof cfRefundId !== 'string' && typeof cfRefundId !== 'number') ||
      typeof status !== 'string'
    ) {
      throw new BadGatewayException(
        'Cashfree returned a refund without the expected fields.',
      );
    }
    const amount = data.refund_amount;
    return {
      cfRefundId: String(cfRefundId),
      refundId,
      status,
      amount: typeof amount === 'number' ? amount : null,
    };
  }
}
