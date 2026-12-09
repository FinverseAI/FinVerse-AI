import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Subscription } from '@prisma/client';
import { CashfreeClient } from './cashfree.client';
import {
  DEMO_PLAN_ID,
  DEMO_PRO_AMOUNT_MINOR,
  DEMO_SUBSCRIPTION_PAYMENT_PREFIX,
  DEMO_SUBSCRIPTION_PREFIX,
  demoId,
  isDemoSubscriptionId,
  mockIdempotencyKey,
  mockPaymentsEnabled,
} from './mock-payments';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Pro subscriptions via Cashfree Subscriptions (Phase B).
 *
 * Flow: dashboard-created Plan (its price lives in Cashfree, never
 * in this code) → Create Subscription (mandate) → customer
 * authorises via Cashfree checkout (UPI AutoPay / eNACH / Card SI)
 * → recurring charges → webhooks. The price is configured ONLY
 * through the env var CASHFREE_PRO_PLAN_ID; when it is unset,
 * subscription creation is refused with an honest "not configured"
 * state — never a made-up price, never a fake subscription.
 *
 * Subscription webhooks are a SEPARATE configuration from PG
 * webhooks and Cashfree does NOT replay them, so reconciliation is
 * mandatory: every status read (Settings → Billing) fetches the live
 * subscription from Cashfree and heals the stored row, and a cron
 * endpoint reconciles every open subscription (see
 * alerts-scheduler.md pattern: X-Subscription-Cron-Secret).
 */

const SUBSCRIPTION_ID_PREFIX = 'fv_sub_';

/** Cashfree statuses that still allow a new subscription to exist. */
const BLOCKING_STATUSES = new Set([
  'INITIALIZED',
  'BANK_APPROVAL_PENDING',
  'ACTIVE',
  'ON_HOLD',
]);

/** Terminal statuses — reconciliation skips these. */
const TERMINAL_STATUSES = new Set([
  'CANCELLED',
  'COMPLETED',
  'EXPIRED',
  'CUSTOMER_CANCELLED',
]);

/** Cashfree reports customer-side states separately; normalise them. */
function normalizeStatus(raw: string): string {
  if (raw === 'CUSTOMER_CANCELLED') return 'CANCELLED';
  if (raw === 'CUSTOMER_PAUSED') return 'ON_HOLD';
  if (raw === 'LINK_EXPIRED') return 'EXPIRED';
  return raw;
}

function subscriptionResponse(subscription: Subscription) {
  return {
    id: subscription.id,
    subscriptionId: subscription.subscription_id,
    planId: subscription.plan_id,
    planAmountMinor: subscription.plan_amount_minor,
    status: subscription.status,
    createdAt: subscription.created_at,
    cancelledAt: subscription.cancelled_at,
    demo: isDemoSubscriptionId(subscription.subscription_id),
  };
}

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cashfree: CashfreeClient,
    private readonly config: ConfigService,
  ) {}

  /** True when the Pro plan is configured (env var set). */
  get proConfigured(): boolean {
    return this.cashfree.proConfigured;
  }

  /** True only when MOCK_PAYMENTS_ENABLED=true (demo gateway). */
  get mockEnabled(): boolean {
    return mockPaymentsEnabled((key) => this.config.get<string>(key));
  }

  /** The cron secret guarding the reconciliation endpoint. */
  get cronSecret(): string | undefined {
    return this.cashfree.subscriptionCronSecret;
  }

  /** The user's latest subscription, if any. */
  async currentSubscription(userId: string) {
    return this.prisma.subscription.findFirst({
      where: { user_id: userId },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
  }

  /** True only when the user holds an ACTIVE subscription. */
  async isPro(userId: string): Promise<boolean> {
    const current = await this.currentSubscription(userId);
    return current?.status === 'ACTIVE';
  }

  /**
   * AI gating (Phase B): when a Pro plan is configured, AI explain
   * requires an ACTIVE subscription. Until a plan is configured this
   * never throws and AI stays exactly as-is.
   */
  async requireProIfConfigured(userId: string): Promise<void> {
    if (!this.proConfigured) return;
    if (!(await this.isPro(userId))) {
      // No PaymentRequiredException in this Nest version — 402 via
      // HttpException, with the same PRO_REQUIRED code the frontend
      // keys on.
      throw new HttpException(
        {
          message:
            'AI explain is a Pro feature. Subscribe to Pro to unlock it.',
          code: 'PRO_REQUIRED',
        },
        402,
      );
    }
  }

  /**
   * Billing status for Settings. Triggers a live reconcile for the
   * user first, so a missed webhook never leaves a stale mandate
   * status on screen.
   */
  async status(userId: string) {
    const subscription = await this.reconcileUser(userId);
    return {
      proConfigured: this.proConfigured,
      proPlanId: this.cashfree.proPlanId ?? null,
      mockPaymentsEnabled: this.mockEnabled,
      subscription: subscription ? subscriptionResponse(subscription) : null,
    };
  }

  /**
   * Create a Pro subscription (mandate). Returns the
   * subscription_session_id the frontend Cashfree.js checkout uses
   * to collect the customer's authorisation.
   */
  async create(userId: string) {
    if (!this.proConfigured || !this.cashfree.proPlanId) {
      throw new ServiceUnavailableException(
        'Pro pricing is not configured yet. The Pro plan has to be created in the Cashfree dashboard first.',
      );
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });
    if (!user) {
      throw new UnauthorizedException('Please log in to continue.');
    }
    const existing = await this.currentSubscription(userId);
    if (existing && BLOCKING_STATUSES.has(existing.status)) {
      throw new ConflictException({
        message: 'You already have an active Pro subscription.',
        code: 'SUBSCRIPTION_EXISTS',
      });
    }
    const subscriptionId = `${SUBSCRIPTION_ID_PREFIX}${randomUUID().replace(/-/g, '')}`;
    const webOrigin = this.config.get<string>('BETTER_AUTH_URL');
    const created = await this.cashfree.createSubscription({
      subscriptionId,
      planId: this.cashfree.proPlanId,
      customerId: user.id,
      customerName: user.name ?? undefined,
      customerEmail: user.email,
      returnUrl: webOrigin
        ? `${webOrigin}/settings?subscription=return`
        : undefined,
    });
    const saved = await this.prisma.subscription.create({
      data: {
        user_id: userId,
        subscription_id: subscriptionId,
        cf_subscription_id: created.cfSubscriptionId,
        plan_id: this.cashfree.proPlanId,
        status: normalizeStatus(created.status),
      },
    });
    return {
      ...subscriptionResponse(saved),
      subscriptionSessionId: created.subscriptionSessionId,
    };
  }

  /**
   * Demo Pro subscription (mock gateway, MOCK_PAYMENTS_ENABLED=true
   * only): activates Pro locally as an ACTIVE demo subscription with
   * one demo charge row, in the same tables a Cashfree mandate
   * uses — so Billing, the AI gate and history all see it through
   * Neon. No mandate, no real charge; labelled demo everywhere.
   * Idempotent on the idempotency key like the mock orders.
   */
  async mockCreate(userId: string, input: unknown, idempotencyKey?: string) {
    if (!this.mockEnabled) {
      throw new ForbiddenException(
        'Demo payments are not enabled on this server.',
      );
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throw new UnauthorizedException('Please log in to continue.');
    }
    const key = mockIdempotencyKey(input, idempotencyKey);
    const subscriptionId = demoId(
      DEMO_SUBSCRIPTION_PREFIX,
      userId,
      'POST /api/payments/mock/subscription',
      key,
    );
    const replay = await this.prisma.subscription.findUnique({
      where: { subscription_id: subscriptionId },
    });
    if (replay && replay.user_id === userId) {
      return { ...subscriptionResponse(replay), duplicate: true };
    }
    const existing = await this.currentSubscription(userId);
    if (existing && BLOCKING_STATUSES.has(existing.status)) {
      throw new ConflictException({
        message: 'You already have an active Pro subscription.',
        code: 'SUBSCRIPTION_EXISTS',
      });
    }
    const saved = await this.prisma.$transaction(async (tx) => {
      const created = await tx.subscription.create({
        data: {
          user_id: userId,
          subscription_id: subscriptionId,
          plan_id: DEMO_PLAN_ID,
          plan_amount_minor: DEMO_PRO_AMOUNT_MINOR,
          status: 'ACTIVE',
        },
      });
      await tx.subscriptionPayment.create({
        data: {
          subscription_id: created.id,
          cf_payment_id: demoId(
            DEMO_SUBSCRIPTION_PAYMENT_PREFIX,
            userId,
            'POST /api/payments/mock/subscription',
            key,
          ),
          amount_minor: DEMO_PRO_AMOUNT_MINOR,
          currency: 'INR',
          status: 'SUCCESS',
          charged_at: new Date(),
        },
      });
      return created;
    });
    return { ...subscriptionResponse(saved), duplicate: false };
  }

  /** Cancel the user's active subscription (mandate). */
  async cancel(userId: string) {
    const current = await this.currentSubscription(userId);
    if (!current || !BLOCKING_STATUSES.has(current.status)) {
      throw new NotFoundException('No active Pro subscription to cancel.');
    }
    if (isDemoSubscriptionId(current.subscription_id)) {
      // Demo subscription: no mandate exists at Cashfree — cancel
      // locally, exactly the state a cancelled mandate would show.
      const cancelled = await this.prisma.subscription.update({
        where: { id: current.id },
        data: { status: 'CANCELLED', cancelled_at: new Date() },
      });
      return subscriptionResponse(cancelled);
    }
    const managed = await this.cashfree.manageSubscription(
      current.subscription_id,
      'CANCEL',
    );
    const updated = await this.prisma.subscription.update({
      where: { id: current.id },
      data: {
        status: normalizeStatus(managed.status),
        cancelled_at: new Date(),
      },
    });
    return subscriptionResponse(updated);
  }

  /**
   * Reconcile one user's subscription against Cashfree's live state.
   * Heals a missed webhook (status + charge history). Returns the
   * stored row (healed when the live fetch succeeds); a failed live
   * fetch leaves the stored row untouched and only logs.
   */
  async reconcileUser(userId: string) {
    const current = await this.currentSubscription(userId);
    if (!current) return null;
    if (TERMINAL_STATUSES.has(current.status)) return current;
    // Demo subscriptions live only in our database — reconciliation
    // must never ask Cashfree about them (it would error / heal the
    // demo state away).
    if (isDemoSubscriptionId(current.subscription_id)) return current;
    if (!this.cashfree.configured) return current;
    try {
      const live = await this.cashfree.fetchSubscription(
        current.subscription_id,
      );
      const status = normalizeStatus(live.status);
      const planAmountMinor =
        live.planAmount === null ? null : Math.round(live.planAmount * 100);
      const updated = await this.prisma.subscription.update({
        where: { id: current.id },
        data: {
          status,
          ...(planAmountMinor !== null
            ? { plan_amount_minor: planAmountMinor }
            : {}),
          ...(status === 'CANCELLED' && !current.cancelled_at
            ? { cancelled_at: new Date() }
            : {}),
        },
      });
      await this.pullPayments(current);
      return updated;
    } catch (error) {
      this.logger.warn(
        `Subscription reconcile failed for ${current.subscription_id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return current;
    }
  }

  /** Pull the charge history for one subscription (dedupe by cf_payment_id). */
  private async pullPayments(subscription: Subscription) {
    try {
      const charges = await this.cashfree.fetchSubscriptionPayments(
        subscription.subscription_id,
      );
      for (const charge of charges) {
        if (!charge.cfPaymentId) continue;
        const existing = await this.prisma.subscriptionPayment.findUnique({
          where: { cf_payment_id: charge.cfPaymentId },
        });
        const amountMinor =
          charge.amount === null ? null : Math.round(charge.amount * 100);
        const chargedAt =
          charge.chargedAt === null ? null : new Date(charge.chargedAt);
        if (existing) {
          if (existing.status !== charge.status) {
            await this.prisma.subscriptionPayment.update({
              where: { id: existing.id },
              data: { status: charge.status },
            });
          }
          continue;
        }
        await this.prisma.subscriptionPayment.create({
          data: {
            subscription_id: subscription.id,
            cf_payment_id: charge.cfPaymentId,
            amount_minor: amountMinor,
            status: charge.status,
            charged_at:
              chargedAt && !Number.isNaN(chargedAt.getTime())
                ? chargedAt
                : null,
          },
        });
      }
    } catch (error) {
      this.logger.warn(
        `Subscription payments pull failed for ${subscription.subscription_id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * Cron reconciliation: every open subscription, healed from the
   * live API. Terminal subscriptions are skipped. Returns the counts
   * so the cron job can log what happened.
   */
  async reconcileAll() {
    const open = (
      await this.prisma.subscription.findMany({
        where: { status: { notIn: [...TERMINAL_STATUSES] } },
      })
    ).filter(
      (subscription) => !isDemoSubscriptionId(subscription.subscription_id),
    );
    let healed = 0;
    let failed = 0;
    for (const subscription of open) {
      const before = subscription.status;
      const after = await this.reconcileUser(subscription.user_id);
      if (!after) {
        failed += 1;
      } else if (after.status !== before) {
        healed += 1;
      }
    }
    return { checked: open.length, healed, failed };
  }

  /**
   * Handle a Cashfree Subscriptions webhook.
   *
   * Subscription webhooks are a SEPARATE dashboard configuration
   * from PG webhooks (and are never replayed), but the signature
   * scheme is the same HMAC over the raw body. Event types verified
   * against Cashfree's Subscription Event Feed docs (2026-12-05):
   * SUBSCRIPTION_STATUS_CHANGED (v2023: SUBSCRIPTION_STATUS_CHANGE),
   * SUBSCRIPTION_AUTH_STATUS, SUBSCRIPTION_PAYMENT_SUCCESS,
   * SUBSCRIPTION_PAYMENT_FAILED, SUBSCRIPTION_PAYMENT_CANCELLED,
   * SUBSCRIPTION_REFUND_STATUS. Anything else is ack-ignored.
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
        'Rejected Cashfree subscription webhook: signature verification failed.',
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
    const type = rawType.replace(/_WEBHOOK$/, '');
    const data =
      typeof payload.data === 'object' && payload.data !== null
        ? (payload.data as Record<string, unknown>)
        : {};
    const subscriptionData =
      typeof data.subscription === 'object' && data.subscription !== null
        ? (data.subscription as Record<string, unknown>)
        : data;
    const subscriptionId =
      typeof subscriptionData.subscription_id === 'string'
        ? subscriptionData.subscription_id
        : typeof data.subscription_id === 'string'
          ? data.subscription_id
          : null;
    if (
      type !== 'SUBSCRIPTION_STATUS_CHANGED' &&
      type !== 'SUBSCRIPTION_STATUS_CHANGE' &&
      type !== 'SUBSCRIPTION_AUTH_STATUS' &&
      type !== 'SUBSCRIPTION_PAYMENT_SUCCESS' &&
      type !== 'SUBSCRIPTION_PAYMENT_FAILED' &&
      type !== 'SUBSCRIPTION_PAYMENT_CANCELLED' &&
      type !== 'SUBSCRIPTION_REFUND_STATUS'
    ) {
      this.logger.log(
        `Ignored Cashfree subscription webhook of unhandled type ${type}.`,
      );
      return { received: true, ignored: type || 'unknown' };
    }
    if (!subscriptionId) {
      this.logger.warn(
        `Ignored Cashfree subscription webhook ${type}: missing subscription_id.`,
      );
      return { received: true, ignored: 'missing subscription_id' };
    }
    const subscription = await this.prisma.subscription.findUnique({
      where: { subscription_id: subscriptionId },
    });
    if (!subscription) {
      this.logger.warn(
        `Ignored Cashfree subscription webhook ${type}: unknown subscription ${subscriptionId}.`,
      );
      return { received: true, ignored: 'unknown subscription' };
    }
    if (
      type === 'SUBSCRIPTION_STATUS_CHANGED' ||
      type === 'SUBSCRIPTION_STATUS_CHANGE' ||
      type === 'SUBSCRIPTION_AUTH_STATUS'
    ) {
      const rawStatus =
        typeof subscriptionData.subscription_status === 'string'
          ? subscriptionData.subscription_status
          : typeof subscriptionData.status === 'string'
            ? subscriptionData.status
            : null;
      if (!rawStatus) {
        return { received: true, ignored: 'missing status' };
      }
      const status = normalizeStatus(rawStatus);
      await this.prisma.subscription.update({
        where: { id: subscription.id },
        data: {
          status,
          ...(status === 'CANCELLED' && !subscription.cancelled_at
            ? { cancelled_at: new Date() }
            : {}),
        },
      });
      return { received: true, subscriptionId, status };
    }
    if (
      type === 'SUBSCRIPTION_PAYMENT_SUCCESS' ||
      type === 'SUBSCRIPTION_PAYMENT_FAILED' ||
      type === 'SUBSCRIPTION_PAYMENT_CANCELLED'
    ) {
      const paymentData =
        typeof data.payment === 'object' && data.payment !== null
          ? (data.payment as Record<string, unknown>)
          : data;
      const cfPaymentId =
        typeof paymentData.cf_payment_id === 'string' ||
        typeof paymentData.cf_payment_id === 'number'
          ? String(paymentData.cf_payment_id)
          : typeof paymentData.subscription_payment_id === 'string'
            ? paymentData.subscription_payment_id
            : null;
      const amount =
        typeof paymentData.subscription_payment_amount === 'number'
          ? paymentData.subscription_payment_amount
          : typeof paymentData.payment_amount === 'number'
            ? paymentData.payment_amount
            : null;
      const status =
        type === 'SUBSCRIPTION_PAYMENT_SUCCESS'
          ? 'SUCCESS'
          : type === 'SUBSCRIPTION_PAYMENT_FAILED'
            ? 'FAILED'
            : 'CANCELLED';
      if (!cfPaymentId) {
        return { received: true, ignored: 'missing cf_payment_id' };
      }
      const existing = await this.prisma.subscriptionPayment.findUnique({
        where: { cf_payment_id: cfPaymentId },
      });
      if (existing) {
        return { received: true, duplicate: true, subscriptionId };
      }
      await this.prisma.subscriptionPayment.create({
        data: {
          subscription_id: subscription.id,
          cf_payment_id: cfPaymentId,
          amount_minor: amount === null ? null : Math.round(amount * 100),
          status,
          charged_at: new Date(),
        },
      });
      return { received: true, subscriptionId, status };
    }
    // SUBSCRIPTION_REFUND_STATUS: mark the charged payment refunded
    // when we know it; otherwise ack-ignore (the charge history is
    // the record, and reconciliation heals the rest).
    const refundData =
      typeof data.refund === 'object' && data.refund !== null
        ? (data.refund as Record<string, unknown>)
        : {};
    const refundPaymentId =
      typeof refundData.cf_payment_id === 'string'
        ? refundData.cf_payment_id
        : null;
    if (refundPaymentId) {
      await this.prisma.subscriptionPayment.updateMany({
        where: { cf_payment_id: refundPaymentId },
        data: { status: 'REFUNDED' },
      });
    }
    return { received: true, subscriptionId, status: 'REFUND_RECORDED' };
  }
}
