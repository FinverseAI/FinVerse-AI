import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { PaymentOrder } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CashfreeClient } from './cashfree.client';
import {
  validateCreateOrder,
  type CreateOrderInput,
} from './payments.validation';

/** A replayed request is rejected for 24 hours after the first one (B44). */
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

/** Cashfree order IDs are 3–45 chars, alphanumeric plus `_` and `-`. */
const ORDER_ID_PREFIX = 'fv_';

/** Cashfree webhook event types this service acts on. */
const HANDLED_WEBHOOK_TYPES = new Set([
  'PAYMENT_SUCCESS',
  'PAYMENT_FAILED',
  'PAYMENT_USER_DROPPED',
]);

function orderResponse(order: PaymentOrder) {
  return {
    orderId: order.order_id,
    cfOrderId: order.cf_order_id,
    amountMinor: order.amount_minor,
    currency: order.currency,
    purpose: order.purpose,
    status: order.status,
    paymentSessionId: order.payment_session_id,
    updatedAt: order.updated_at,
  };
}

function paymentMethodLabel(method: unknown): string | null {
  if (typeof method !== 'object' || method === null) return null;
  const keys = Object.keys(method as Record<string, unknown>);
  return keys.length > 0 ? keys[0] : null;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cashfree: CashfreeClient,
  ) {}

  /**
   * B44 — idempotency for POST creates. The client sends a unique
   * `X-Idempotency-Key` header per request (see the controller). A
   * replay of the same (user, key) within 24h is rejected with 409
   * `{ message: 'duplicate request', code: 'DUPLICATE_REQUEST' }`
   * instead of creating a duplicate order. Keys older than 24h are
   * expired and may be reused. The UNIQUE(user_id, key) constraint is
   * the backstop if two replays race this check. Note the key is
   * claimed before the Cashfree call: if that call then fails, the key
   * stays claimed and the client must retry with a fresh key.
   */
  private async claimIdempotencyKey(
    userId: string,
    key: string | undefined,
    endpoint: string,
  ) {
    if (!key) return;
    const existing = await this.prisma.idempotencyKey.findFirst({
      where: { user_id: userId, key },
    });
    if (existing) {
      const ageMs = Date.now() - new Date(existing.created_at).getTime();
      if (ageMs < IDEMPOTENCY_TTL_MS) {
        throw new ConflictException({
          message: 'duplicate request',
          code: 'DUPLICATE_REQUEST',
        });
      }
      await this.prisma.idempotencyKey.deleteMany({
        where: { user_id: userId, key },
      });
    }
    try {
      await this.prisma.idempotencyKey.create({
        data: { user_id: userId, key, endpoint },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          message: 'duplicate request',
          code: 'DUPLICATE_REQUEST',
        });
      }
      throw error;
    }
  }

  /**
   * Create a Cashfree order for a server-validated amount.
   *
   * The PaymentOrder row is created PENDING first, so a Cashfree
   * failure still leaves an audit trail; a successful create flips it
   * to ACTIVE with Cashfree's `cf_order_id` and `payment_session_id`.
   * The amount is decided server-side (see payments.validation.ts) —
   * the client never decides what was charged.
   */
  async createOrder(userId: string, input: unknown, idempotencyKey?: string) {
    const validated: CreateOrderInput = validateCreateOrder(input);
    await this.claimIdempotencyKey(
      userId,
      idempotencyKey,
      'POST /api/payments/order',
    );
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });
    if (!user) {
      throw new UnauthorizedException('Please log in to continue.');
    }
    const orderId = `${ORDER_ID_PREFIX}${randomUUID().replace(/-/g, '')}`;
    await this.prisma.paymentOrder.create({
      data: {
        user_id: userId,
        order_id: orderId,
        amount_minor: validated.amountMinor,
        currency: validated.currency,
        purpose: validated.purpose,
        status: 'PENDING',
      },
    });
    const created = await this.cashfree.createOrder({
      orderId,
      amountMinor: validated.amountMinor,
      currency: validated.currency,
      customerId: user.id,
      customerName: user.name ?? undefined,
      customerEmail: user.email ?? undefined,
    });
    const active = await this.prisma.paymentOrder.update({
      where: { order_id: orderId },
      data: {
        cf_order_id: created.cfOrderId,
        payment_session_id: created.paymentSessionId,
        status: 'ACTIVE',
      },
    });
    return orderResponse(active);
  }

  /**
   * Handle a Cashfree Payment Gateway webhook.
   *
   * The signature is verified against the RAW body before anything is
   * trusted: a missing or wrong signature is rejected with 401 and
   * logged, never applied. A verified webhook is applied idempotently
   * — a retried delivery for a `cf_payment_id` already recorded is
   * acknowledged without re-applying — and a payment whose amount does
   * not match the order is recorded for audit but never marks the order
   * PAID. Only the signature, the event type and the order id are
   * logged; the raw payload (which carries customer PII) is stored in
   * the Payment row, never in a log.
   */
  async handleWebhook(
    rawBody: Buffer | string | undefined,
    signature: string | undefined,
    timestamp: string | undefined,
  ) {
    if (!rawBody || rawBody.length === 0) {
      throw new BadRequestException('Empty webhook body.');
    }
    if (
      !this.cashfree.configured ||
      !this.cashfree.verifyWebhookSignature(signature, timestamp, rawBody)
    ) {
      this.logger.warn(
        'Rejected Cashfree webhook: signature verification failed.',
      );
      throw new UnauthorizedException('Webhook signature verification failed.');
    }
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(
        typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'),
      ) as Record<string, unknown>;
    } catch {
      throw new BadRequestException('Invalid webhook payload.');
    }
    const rawType = typeof payload.type === 'string' ? payload.type : '';
    // The PG reference names events with a `_WEBHOOK` suffix
    // (PAYMENT_SUCCESS_WEBHOOK); the cross-product payloads page shows
    // the same events without it (PAYMENT_SUCCESS). Accept both.
    const type = rawType.replace(/_WEBHOOK$/, '');
    if (!HANDLED_WEBHOOK_TYPES.has(type)) {
      this.logger.log(`Ignored Cashfree webhook of unhandled type ${type}.`);
      return { received: true, ignored: type || 'unknown' };
    }
    const data =
      typeof payload.data === 'object' && payload.data !== null
        ? (payload.data as Record<string, unknown>)
        : {};
    const orderData =
      typeof data.order === 'object' && data.order !== null
        ? (data.order as Record<string, unknown>)
        : {};
    const paymentData =
      typeof data.payment === 'object' && data.payment !== null
        ? (data.payment as Record<string, unknown>)
        : {};
    const orderId =
      typeof orderData.order_id === 'string' ? orderData.order_id : null;
    const cfPaymentId =
      typeof paymentData.cf_payment_id === 'string' ||
      typeof paymentData.cf_payment_id === 'number'
        ? String(paymentData.cf_payment_id)
        : null;
    if (!orderId || !cfPaymentId) {
      this.logger.warn(
        `Ignored Cashfree webhook ${type}: missing order_id or cf_payment_id.`,
      );
      return { received: true, ignored: 'missing identifiers' };
    }
    const order = await this.prisma.paymentOrder.findUnique({
      where: { order_id: orderId },
    });
    if (!order) {
      this.logger.warn(
        `Ignored Cashfree webhook ${type}: unknown order ${orderId}.`,
      );
      return { received: true, ignored: 'unknown order' };
    }
    const existing = await this.prisma.payment.findUnique({
      where: { cf_payment_id: cfPaymentId },
    });
    if (existing) {
      return { received: true, duplicate: true, orderId };
    }
    const paymentAmount =
      typeof paymentData.payment_amount === 'number'
        ? paymentData.payment_amount
        : null;
    const paymentStatus =
      typeof paymentData.payment_status === 'string'
        ? paymentData.payment_status
        : type === 'PAYMENT_SUCCESS'
          ? 'SUCCESS'
          : 'FAILED';
    const amountMinor =
      paymentAmount === null ? null : Math.round(paymentAmount * 100);
    const method = paymentMethodLabel(paymentData.payment_method);
    if (amountMinor === null || amountMinor <= 0) {
      this.logger.warn(
        `Ignored Cashfree webhook ${type} for order ${orderId}: missing or invalid payment_amount.`,
      );
      return { received: true, ignored: 'invalid amount', orderId };
    }
    if (amountMinor !== order.amount_minor) {
      // A real Cashfree payment for our order, but for the wrong
      // amount: record it for audit, do not mark the order PAID.
      this.logger.warn(
        `Cashfree webhook ${type} for order ${orderId}: amount mismatch (reported ${String(paymentAmount)}, expected ${order.amount_minor} paise).`,
      );
      await this.prisma.payment.create({
        data: {
          payment_order_id: order.id,
          cf_payment_id: cfPaymentId,
          amount_minor: amountMinor,
          currency:
            typeof paymentData.payment_currency === 'string'
              ? paymentData.payment_currency
              : order.currency,
          status: paymentStatus,
          method,
          event_type: type,
          raw_payload: payload as never,
        },
      });
      return { received: true, ignored: 'amount mismatch', orderId };
    }
    const isSuccess = type === 'PAYMENT_SUCCESS';
    const isOpen = order.status === 'PENDING' || order.status === 'ACTIVE';
    const nextStatus = !isOpen ? order.status : isSuccess ? 'PAID' : 'FAILED';
    if (nextStatus !== order.status) {
      this.logger.log(
        `Cashfree webhook ${type} marked order ${orderId} ${nextStatus}.`,
      );
    } else if (isSuccess) {
      this.logger.warn(
        `Cashfree webhook ${type} for order ${orderId} arrived while the order is ${order.status}; payment recorded, status unchanged.`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          payment_order_id: order.id,
          cf_payment_id: cfPaymentId,
          amount_minor: amountMinor,
          currency:
            typeof paymentData.payment_currency === 'string'
              ? paymentData.payment_currency
              : order.currency,
          status: paymentStatus,
          method,
          event_type: type,
          raw_payload: payload as never,
        },
      });
      await tx.paymentOrder.update({
        where: { id: order.id },
        data: { status: nextStatus },
      });
    });
    return { received: true, orderId, status: nextStatus };
  }

  /**
   * Return an order's status, reconciled against Cashfree's live
   * status when the keys are configured. If Cashfree is unreachable or
   * unconfigured, the stored status is returned with `live: false` —
   * the stored status is the answer, the live fetch is best-effort.
   * A live PAID / EXPIRED heals a stored PENDING / ACTIVE (a missed
   * webhook), but a live status never downgrades a stored PAID.
   */
  async orderStatus(userId: string, orderId: string) {
    const order = await this.prisma.paymentOrder.findUnique({
      where: { order_id: orderId },
    });
    if (!order || order.user_id !== userId) {
      throw new NotFoundException('Order not found.');
    }
    let liveStatus: string | null = null;
    let live = false;
    if (this.cashfree.configured) {
      try {
        const fetched = await this.cashfree.fetchOrder(orderId);
        liveStatus = fetched.orderStatus;
        live = true;
        const healed =
          (liveStatus === 'PAID' || liveStatus === 'EXPIRED') &&
          (order.status === 'PENDING' || order.status === 'ACTIVE')
            ? liveStatus
            : null;
        if (healed) {
          const updated = await this.prisma.paymentOrder.update({
            where: { id: order.id },
            data: { status: healed },
          });
          return { ...orderResponse(updated), live: true, liveStatus };
        }
      } catch (error) {
        this.logger.warn(
          `Live Cashfree status fetch failed for order ${orderId}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }
    return { ...orderResponse(order), live, liveStatus };
  }
}
