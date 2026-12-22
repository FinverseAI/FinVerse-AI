import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Payment, PaymentOrder } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { ActivityService } from '../activity/activity.service';
import { PrismaService } from '../prisma/prisma.service';
import { recordAudit } from '../privacy/audit';
import { CashfreeClient } from './cashfree.client';
import { CashfreePayoutsClient } from './cashfree.payouts';
import {
  DEMO_ORDER_PREFIX,
  DEMO_PAYMENT_PREFIX,
  DEMO_PRO_AMOUNT_MINOR,
  demoId,
  isDemoOrderId,
  isDemoPaymentId,
  isDemoSubscriptionId,
  mockIdempotencyKey,
  mockPaymentsEnabled,
  validateMockMethod,
  type MockPaymentMethod,
} from './mock-payments';
import { mapDatabaseBlip } from './payments.db-errors';
import { SubscriptionService } from './subscriptions.service';
import {
  validateCreateOrder,
  validateGoalContribute,
  validateReimburse,
  validateRefundRequest,
  validateReturnPath,
  validateTopUp,
  type CreateOrderInput,
} from './payments.validation';
import { WalletService } from './wallet.service';

/** A replayed request is rejected for 24 hours after the first one (B44). */
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

/** Cashfree order IDs are 3–45 chars, alphanumeric plus `_` and `-`. */
const ORDER_ID_PREFIX = 'fv_';
/** Refund ids (merchant-generated) are <= 64 chars. */
const REFUND_ID_PREFIX = 'fv_rf_';
/** Payout transfer ids are <= 40 chars, alphanumeric + underscore. */
const PAYOUT_ID_PREFIX = 'fv_pay_';

/** Cashfree webhook event types this service acts on. */
const HANDLED_WEBHOOK_TYPES = new Set([
  'PAYMENT_SUCCESS',
  'PAYMENT_FAILED',
  'PAYMENT_USER_DROPPED',
]);

/** Cashfree refund webhook event types (PG). */
const REFUND_WEBHOOK_TYPES = new Set([
  'REFUND_STATUS_WEBHOOK',
  'REFUND_SUCCESS',
  'REFUND_FAILED',
]);

function orderResponse(order: PaymentOrder) {
  return {
    orderId: order.order_id,
    cfOrderId: order.cf_order_id,
    amountMinor: order.amount_minor,
    currency: order.currency,
    purpose: order.purpose,
    status: order.status,
    demo: isDemoOrderId(order.order_id),
    paymentSessionId: order.payment_session_id,
    updatedAt: order.updated_at,
  };
}

function paymentMethodLabel(method: unknown): string | null {
  if (typeof method !== 'object' || method === null) return null;
  const keys = Object.keys(method as Record<string, unknown>);
  return keys.length > 0 ? keys[0] : null;
}

/** Webhook event_time (ISO) when parseable, else now. */
function parseEventDate(payload: Record<string, unknown>): Date {
  const raw = payload.event_time;
  if (typeof raw === 'string') {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cashfree: CashfreeClient,
    private readonly wallet: WalletService,
    private readonly activity: ActivityService,
    private readonly payouts: CashfreePayoutsClient,
    private readonly subscriptions: SubscriptionService,
    private readonly config: ConfigService,
  ) {}

  /** Pro status for the AI gate (delegates to SubscriptionService). */
  isPro(userId: string): Promise<boolean> {
    return this.subscriptions.isPro(userId);
  }

  /**
   * AI gating (Phase B): when a Pro plan is configured, AI explain
   * requires an ACTIVE subscription. Until then this never throws.
   */
  requireProIfConfigured(userId: string): Promise<void> {
    return this.subscriptions.requireProIfConfigured(userId);
  }

  /**
   * Public payment configuration for the frontend (no secrets).
   *
   * When a Pro plan id is configured, the plan itself is fetched
   * live from Cashfree and its price rides along as `proPlan` — the
   * UI displays exactly what the plan says (FinVerse Pro ₹99/month,
   * decided by Vivek 5 Dec 2026). If the plan cannot be fetched, the
   * price is null rather than guessed: subscribing still works
   * (Cashfree shows the amount at checkout), but the UI never shows
   * a price it did not read from Cashfree.
   */
  async paymentConfig() {
    let proPlan: Awaited<ReturnType<CashfreeClient['fetchPlan']>> | null = null;
    if (this.cashfree.proConfigured && this.cashfree.proPlanId) {
      try {
        proPlan = await this.cashfree.fetchPlan(this.cashfree.proPlanId);
      } catch (error) {
        this.logger.warn(
          `Could not fetch the Pro plan ${this.cashfree.proPlanId}: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
    }
    return {
      configured: this.cashfree.configured,
      environment: this.cashfree.environment,
      proConfigured: this.cashfree.proConfigured,
      payoutsConfigured: this.cashfree.payoutsConfigured,
      proPlan,
      // Mock (demo) gateway flag — the frontend shows the in-app
      // demo checkout instead of Cashfree only when this is true.
      // The demo Pro price rides along only in demo mode; it is the
      // decided ₹99/month, labelled demo everywhere it is shown.
      mockPaymentsEnabled: this.mockEnabled,
      demoProPlan: this.mockEnabled
        ? {
            amountMinor: DEMO_PRO_AMOUNT_MINOR,
            currency: 'INR',
            intervalType: 'MONTH',
            intervals: 1,
            demo: true,
          }
        : null,
    };
  }

  /** True only when MOCK_PAYMENTS_ENABLED=true (demo gateway). */
  get mockEnabled(): boolean {
    return mockPaymentsEnabled((key) => this.config.get<string>(key));
  }

  private requireMockEnabled() {
    if (!this.mockEnabled) {
      throw new ForbiddenException(
        'Demo payments are not enabled on this server.',
      );
    }
  }

  /**
   * Build the Cashfree return URL from a validated same-origin path.
   * The order id is appended (`?order=` / `&order=`) so the page the
   * customer lands on can poll that order's status and show whether
   * the payment landed — the checkout redirect itself is never
   * trusted as proof of payment.
   */
  private returnUrl(returnPath: string | undefined, orderId: string) {
    if (!returnPath) return undefined;
    const origin = this.config.get<string>('BETTER_AUTH_URL');
    if (!origin) return undefined;
    const separator = returnPath.includes('?') ? '&' : '?';
    return `${origin.replace(/\/$/, '')}${returnPath}${separator}order=${orderId}`;
  }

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
    return this.createOrderRecord(
      userId,
      validated.amountMinor,
      validated.purpose,
      null,
      undefined,
      idempotencyKey,
      'POST /api/payments/order',
    );
  }

  /**
   * Shared order creation for the Phase B/C/D flows. The amount is
   * always decided by the caller from a server record (goal, bill)
   * or a server-validated top-up — never trusted from the client.
   * `referenceId` links the order to the record it pays for.
   */
  private async createOrderRecord(
    userId: string,
    amountMinor: number,
    purpose: string,
    referenceId: string | null,
    returnPath: string | undefined,
    idempotencyKey: string | undefined,
    endpoint: string,
  ) {
    // A raw database throw (e.g. a Neon cold-start connection failure)
    // must never surface as NestJS's generic "Internal server error":
    // mapDatabaseBlip turns only Prisma throws into the friendly
    // "database is waking up" 503. Handled errors — validation, auth,
    // duplicate-request, Cashfree — pass through untouched.
    try {
      await this.claimIdempotencyKey(userId, idempotencyKey, endpoint);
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
          amount_minor: amountMinor,
          currency: 'INR',
          purpose,
          reference_id: referenceId,
          status: 'PENDING',
        },
      });
      const created = await this.cashfree.createOrder({
        orderId,
        amountMinor,
        currency: 'INR',
        customerId: user.id,
        customerName: user.name ?? undefined,
        customerEmail: user.email ?? undefined,
        returnUrl: this.returnUrl(returnPath, orderId),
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
    } catch (error) {
      throw mapDatabaseBlip(error);
    }
  }

  /**
   * Phase C — wallet top-up. The amount is the user's chosen
   * amount, server-validated to Cashfree's bounds; the webhook must
   * then report the same amount before anything is credited.
   * Returns the order + payment_session_id for the Cashfree.js
   * checkout.
   */
  async topUp(userId: string, input: unknown, idempotencyKey?: string) {
    const validated = validateTopUp(input);
    return this.createOrderRecord(
      userId,
      validated.amountMinor,
      'wallet_topup',
      null,
      validated.returnPath,
      idempotencyKey,
      'POST /api/payments/topup',
    );
  }

  /**
   * Phase C — fund a goal, by checkout or from the wallet balance.
   *
   * Checkout: creates an order for the goal (amount server-validated;
   * the goal id is the reference). The webhook funds the goal when
   * the payment succeeds — the contribution is recorded atomically
   * with the payment, never on a client redirect.
   *
   * Wallet: debits the wallet and records the contribution in one
   * transaction — the balance check and the contribution can never
   * land apart, and an insufficient balance fails the whole thing.
   */
  async contributeToGoal(
    userId: string,
    goalId: string,
    input: unknown,
    idempotencyKey?: string,
  ) {
    const validated = validateGoalContribute(input);
    const goal = await this.prisma.userGoal.findFirst({
      where: { id: goalId, user_id: userId },
    });
    if (!goal) throw new NotFoundException('This goal no longer exists.');
    if (validated.source === 'checkout') {
      return this.createOrderRecord(
        userId,
        validated.amountMinor,
        'goal_contribution',
        goalId,
        validated.returnPath,
        idempotencyKey,
        'POST /api/payments/goals/:id/contribute',
      );
    }
    const today = new Date().toISOString().slice(0, 10);
    const recorded = await this.prisma.$transaction(async (tx) => {
      await this.wallet.debitTx(
        tx,
        userId,
        'GOAL_CONTRIBUTION',
        validated.amountMinor,
        {
          goalId,
          note: 'Goal contribution from wallet',
        },
      );
      return this.activity.recordContribution(tx, userId, goalId, {
        amount: (validated.amountMinor / 100).toFixed(2),
        // recordContribution takes the validated shape, whose date
        // is a Date (see activity.validation.ts).
        date: new Date(`${today}T00:00:00.000Z`),
        note: null,
      });
    });
    return {
      id: recorded.created.id,
      goalId,
      amount: Number(recorded.created.amount),
      date: recorded.created.date.toISOString().slice(0, 10),
      source: 'wallet' as const,
      milestonesCrossed: recorded.newlyCrossed,
    };
  }

  /**
   * Phase D "bill fund" (NOT biller settlement). Collects the bill's
   * amount via checkout and marks the bill FUNDED when the payment
   * succeeds. The amount comes from the bill record — never from the
   * client. A bill that is already funded, or already fully paid, is
   * refused. The UI copy must say the amount is COLLECTED, not paid
   * to the biller; real biller settlement is gated (Phase D).
   */
  async fundBill(
    userId: string,
    billId: string,
    input: unknown,
    idempotencyKey?: string,
  ) {
    const remainingCents = await this.billFundAmount(userId, billId);
    const { returnPath } = (input ?? {}) as Record<string, unknown>;
    return this.createOrderRecord(
      userId,
      remainingCents,
      'bill_fund',
      billId,
      validateReturnPath(returnPath),
      idempotencyKey,
      'POST /api/payments/bills/:id/fund',
    );
  }

  /**
   * The amount a bill fund collects: the bill's remaining balance,
   * from the bill record — never from the client. Shared by the
   * Cashfree fund path and the mock (demo) fund path so both refuse
   * an already-funded / already-paid bill identically.
   */
  private async billFundAmount(userId: string, billId: string) {
    const bill = await this.prisma.userBill.findFirst({
      where: { id: billId, user_id: userId },
    });
    if (!bill) throw new NotFoundException('This bill no longer exists.');
    if (bill.payment_status === 'FUNDED') {
      throw new ConflictException({
        message: 'This bill is already funded.',
        code: 'BILL_ALREADY_FUNDED',
      });
    }
    const payments = await this.prisma.userBillPayment.findMany({
      where: { bill_id: billId, user_id: userId },
    });
    const paidCents = payments.reduce(
      (sum, payment) => sum + Math.round(Number(payment.amount) * 100),
      0,
    );
    const remainingCents = Math.round(Number(bill.amount) * 100) - paidCents;
    if (remainingCents <= 0) {
      throw new ConflictException({
        message: 'This bill is already fully paid.',
        code: 'BILL_ALREADY_PAID',
      });
    }
    return remainingCents;
  }

  // ---- Mock (demo) gateway -------------------------------------
  // Presentation/demo mode, MOCK_PAYMENTS_ENABLED=true only. Each
  // mock payment writes the same rows a webhook-confirmed Cashfree
  // payment writes (PAID PaymentOrder + SUCCESS Payment, demo-marked
  // — see mock-payments.ts) and runs the SAME applyPurposeEffects,
  // so wallet / goal / bill / history all update through Neon
  // exactly like a real payment. Cashfree is never called and no
  // real money moves; every surface is labelled demo.

  /** Demo wallet top-up: credits the wallet ledger immediately. */
  async mockTopUp(userId: string, input: unknown, idempotencyKey?: string) {
    this.requireMockEnabled();
    const validated = validateTopUp(input);
    return this.createMockPaidOrder(
      userId,
      validated.amountMinor,
      'wallet_topup',
      null,
      validateMockMethod(input),
      mockIdempotencyKey(input, idempotencyKey),
      'POST /api/payments/mock/topup',
    );
  }

  /** Demo goal contribution via the mock checkout. */
  async mockContributeToGoal(
    userId: string,
    goalId: string,
    input: unknown,
    idempotencyKey?: string,
  ) {
    this.requireMockEnabled();
    const validated = validateGoalContribute({
      ...((input ?? {}) as Record<string, unknown>),
      source: 'checkout',
    });
    const goal = await this.prisma.userGoal.findFirst({
      where: { id: goalId, user_id: userId },
    });
    if (!goal) throw new NotFoundException('This goal no longer exists.');
    return this.createMockPaidOrder(
      userId,
      validated.amountMinor,
      'goal_contribution',
      goalId,
      validateMockMethod(input),
      mockIdempotencyKey(input, idempotencyKey),
      'POST /api/payments/mock/goals/:id/contribute',
    );
  }

  /** Demo bill fund: marks the bill FUNDED, collects nothing real. */
  async mockFundBill(
    userId: string,
    billId: string,
    input: unknown,
    idempotencyKey?: string,
  ) {
    this.requireMockEnabled();
    const remainingCents = await this.billFundAmount(userId, billId);
    return this.createMockPaidOrder(
      userId,
      remainingCents,
      'bill_fund',
      billId,
      validateMockMethod(input),
      mockIdempotencyKey(input, idempotencyKey),
      'POST /api/payments/mock/bills/:id/fund',
    );
  }

  /**
   * Record a demo payment as PAID and apply its money effect once.
   * The order id is derived from the idempotency key when one is
   * sent, so a replay returns the original order (duplicate: true)
   * and never re-credits; the effect guards in applyPurposeEffects
   * are the second line of defence.
   */
  private async createMockPaidOrder(
    userId: string,
    amountMinor: number,
    purpose: string,
    referenceId: string | null,
    method: MockPaymentMethod,
    idempotencyKey: string | undefined,
    endpoint: string,
  ) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });
      if (!user) {
        throw new UnauthorizedException('Please log in to continue.');
      }
      const orderId = demoId(
        DEMO_ORDER_PREFIX,
        userId,
        endpoint,
        idempotencyKey,
      );
      const existing = await this.prisma.paymentOrder.findUnique({
        where: { order_id: orderId },
      });
      if (existing) {
        if (existing.user_id !== userId) {
          throw new ConflictException({
            message: 'duplicate request',
            code: 'DUPLICATE_REQUEST',
          });
        }
        await this.healPurposeEffects(existing);
        await this.labelDemoOrder(existing);
        return this.mockOrderResponse(existing, true);
      }
      const now = new Date();
      const order = await this.prisma.$transaction(async (tx) => {
        const created = await tx.paymentOrder.create({
          data: {
            user_id: userId,
            order_id: orderId,
            amount_minor: amountMinor,
            currency: 'INR',
            purpose,
            reference_id: referenceId,
            status: 'PAID',
          },
        });
        const payment = await tx.payment.create({
          data: {
            payment_order_id: created.id,
            cf_payment_id: demoId(
              DEMO_PAYMENT_PREFIX,
              userId,
              endpoint,
              idempotencyKey,
            ),
            amount_minor: amountMinor,
            currency: 'INR',
            status: 'SUCCESS',
            method: `DEMO_${method}`,
            event_type: 'MOCK_PAYMENT_SUCCESS',
            raw_payload: {
              demo: true,
              mock: true,
              provider: 'mock',
              method,
              note: 'Demo payment — no real money was charged.',
            } as never,
          },
        });
        await this.applyPurposeEffects(tx, created, payment, now);
        await this.labelDemoEffects(tx, created, payment);
        return created;
      });
      // applyPurposeEffects logs instead of throwing (a real payment
      // must stay PAID); for a demo payment, heal once here so the
      // success screen never shows without its effect.
      await this.healPurposeEffects(order);
      await this.labelDemoOrder(order);
      await recordAudit(this.prisma, userId, 'payment', paymentDetail(order));
      return this.mockOrderResponse(order, false);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Two identical demo payments raced: the loser returns the
        // winner's order instead of double-crediting.
        const orderId = demoId(
          DEMO_ORDER_PREFIX,
          userId,
          endpoint,
          idempotencyKey,
        );
        const winner = await this.prisma.paymentOrder.findUnique({
          where: { order_id: orderId },
        });
        if (winner && winner.user_id === userId) {
          await this.healPurposeEffects(winner);
          await this.labelDemoOrder(winner);
          return this.mockOrderResponse(winner, true);
        }
      }
      throw mapDatabaseBlip(error);
    }
  }

  /** Stamp the demo label onto the rows a demo effect created. */
  private async labelDemoEffects(
    tx: Pick<
      Prisma.TransactionClient,
      'walletLedger' | 'userTransaction' | 'userGoalContribution'
    >,
    order: PaymentOrder,
    payment: Payment,
  ) {
    if (order.purpose === 'wallet_topup') {
      await tx.walletLedger.updateMany({
        where: {
          user_id: order.user_id,
          payment_id: payment.id,
          kind: 'TOP_UP',
        },
        data: { note: 'Demo top-up — no real money' },
      });
      await tx.userTransaction.updateMany({
        where: { user_id: order.user_id, payment_id: payment.id },
        data: { name: 'Wallet top-up (Demo)' },
      });
    }
    if (order.purpose === 'goal_contribution') {
      await tx.userGoalContribution.updateMany({
        where: { payment_id: payment.id },
        data: { note: 'Demo payment — no real money' },
      });
    }
  }

  /** Re-stamp demo labels after a heal/replay (idempotent). */
  private async labelDemoOrder(order: PaymentOrder) {
    const payment = await this.prisma.payment.findFirst({
      where: { payment_order_id: order.id, status: 'SUCCESS' },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    if (payment) await this.labelDemoEffects(this.prisma, order, payment);
  }

  private async mockOrderResponse(order: PaymentOrder, duplicate: boolean) {
    const wallet = await this.wallet.wallet(order.user_id);
    return {
      ...orderResponse(order),
      referenceId: order.reference_id,
      demo: true,
      duplicate,
      balanceMinor: wallet.balanceMinor,
    };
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
    if (REFUND_WEBHOOK_TYPES.has(type) || type === 'REFUND_STATUS') {
      return this.handleRefundEvent(payload, type);
    }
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
    // Week 8: a failed attempt does not end a Cashfree order; the
    // customer can retry on the same checkout. A success after a stored
    // FAILED therefore settles the order (money was collected).
    const retriedAfterFailure = isSuccess && order.status === 'FAILED';
    const settles = isOpen || retriedAfterFailure;
    const nextStatus = !settles ? order.status : isSuccess ? 'PAID' : 'FAILED';
    if (nextStatus !== order.status) {
      this.logger.log(
        `Cashfree webhook ${type} marked order ${orderId} ${nextStatus}.`,
      );
    } else if (isSuccess) {
      this.logger.warn(
        `Cashfree webhook ${type} for order ${orderId} arrived while the order is ${order.status}; payment recorded, status unchanged.`,
      );
    }
    // Purpose effects (Phases C/D) run ONLY on the transition to
    // PAID in this delivery. A second success for the same order
    // (new cf_payment_id) records its Payment row for audit but
    // never re-applies the effect — the guards inside
    // applyPurposeEffects make a repeat call a no-op.
    //
    // One exception (P1 audit, 15 Dec 2026): the status endpoint can
    // heal an order to PAID *before* its webhook arrives. That heal
    // has no SUCCESS Payment row to work from, so it applies no
    // effect — and without this check the late webhook would then
    // see "already PAID" and skip the effect too, losing the wallet
    // credit / goal funding / bill fund for money Cashfree collected.
    // An order that is PAID but has no earlier SUCCESS payment was
    // healed without its effect, so this first success applies it.
    let healedWithoutEffect = false;
    if (isSuccess && order.status === 'PAID') {
      const priorSuccess = await this.prisma.payment.findFirst({
        where: { payment_order_id: order.id, status: 'SUCCESS' },
      });
      healedWithoutEffect = !priorSuccess;
      if (healedWithoutEffect) {
        this.logger.log(
          `Cashfree webhook ${type} for order ${orderId}: order was healed to PAID without a payment; applying its effect now.`,
        );
      }
    }
    const transitionsToPaid = isSuccess && (settles || healedWithoutEffect);
    const eventDate = parseEventDate(payload);
    await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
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
      if (transitionsToPaid) {
        await this.applyPurposeEffects(tx, order, payment, eventDate);
      }
    });
    if (isSuccess && settles) {
      await recordAudit(
        this.prisma,
        order.user_id,
        'payment',
        paymentDetail(order),
      );
    }
    return { received: true, orderId, status: nextStatus };
  }

  /**
   * Apply what a PAID order pays for (Phases C/D), inside the same
   * transaction that records the Payment — the money and its effect
   * can never land apart. Every branch is guarded so a repeat call
   * (webhook retry, or the order-status heal path) is a no-op:
   * - wallet_topup: credit only when no TOP_UP entry exists yet for
   *   this payment.
   * - goal_contribution: fund only when no contribution links to
   *   this payment yet.
   * - bill_fund: fund only when the bill is not already FUNDED.
   * A failed effect is logged, never thrown: the payment DID succeed
   * at Cashfree, so the order stays PAID and the Payment row stands;
   * the effect can be retried by re-checking the order status.
   */
  private async applyPurposeEffects(
    tx: Prisma.TransactionClient,
    order: PaymentOrder,
    payment: Payment,
    eventDate: Date,
  ) {
    try {
      if (order.purpose === 'wallet_topup') {
        const already = await tx.walletLedger.findFirst({
          where: {
            user_id: order.user_id,
            payment_id: payment.id,
            kind: 'TOP_UP',
          },
        });
        if (!already) {
          await this.wallet.creditTopUpTx(
            tx,
            order.user_id,
            payment.id,
            payment.amount_minor,
            eventDate,
          );
        }
        return;
      }
      if (order.purpose === 'goal_contribution' && order.reference_id) {
        const already = await tx.userGoalContribution.findFirst({
          where: { payment_id: payment.id },
        });
        if (!already) {
          const recorded = await this.activity.recordContribution(
            tx,
            order.user_id,
            order.reference_id,
            {
              amount: (payment.amount_minor / 100).toFixed(2),
              date: eventDate,
              note: null,
            },
          );
          await tx.userGoalContribution.update({
            where: { id: recorded.created.id },
            data: { payment_id: payment.id },
          });
        }
        return;
      }
      if (order.purpose === 'bill_fund' && order.reference_id) {
        const bill = await tx.userBill.findFirst({
          where: { id: order.reference_id, user_id: order.user_id },
        });
        if (!bill) {
          this.logger.warn(
            `Bill-fund order ${order.order_id}: bill ${order.reference_id} no longer exists; payment recorded, bill not funded.`,
          );
          return;
        }
        if (bill.payment_status === 'FUNDED') return;
        const recorded = await this.activity.recordPayment(
          tx,
          order.user_id,
          bill,
          (payment.amount_minor / 100).toFixed(2),
          eventDate,
        );
        await tx.userBillPayment.update({
          where: { id: recorded.payment.id },
          data: { payment_order_id: order.order_id },
        });
        await tx.userBill.update({
          where: { id: bill.id },
          data: { payment_status: 'FUNDED', funded_at: eventDate },
        });
        return;
      }
    } catch (error) {
      this.logger.warn(
        `Purpose effect failed for order ${order.order_id} (${order.purpose}): ${
          error instanceof Error ? error.message : 'unknown error'
        } — order stays PAID; re-checking the order status retries it.`,
      );
    }
  }

  /**
   * Re-apply purpose effects for an order healed to PAID by the
   * status endpoint (a missed webhook). The guards inside
   * applyPurposeEffects make this a no-op when the webhook already
   * applied them.
   */
  private async healPurposeEffects(order: PaymentOrder) {
    try {
      const payment = await this.prisma.payment.findFirst({
        where: { payment_order_id: order.id, status: 'SUCCESS' },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      });
      if (!payment) return;
      await this.prisma.$transaction(async (tx) => {
        await this.applyPurposeEffects(tx, order, payment, new Date());
      });
    } catch (error) {
      this.logger.warn(
        `Purpose-effect heal failed for order ${order.order_id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * Handle a Cashfree PG refund webhook (REFUND_STATUS_WEBHOOK).
   * Payload: data.refund {cf_refund_id, refund_id (merchant),
   * refund_status, refund_amount, order_id}. A dashboard-initiated
   * refund (no local row) creates its Refund record from the
   * webhook. On SUCCESS the money reversal is applied exactly once
   * (guarded by reversal_applied).
   */
  private async handleRefundEvent(
    payload: Record<string, unknown>,
    type: string,
  ) {
    const data =
      typeof payload.data === 'object' && payload.data !== null
        ? (payload.data as Record<string, unknown>)
        : {};
    const refundData =
      typeof data.refund === 'object' && data.refund !== null
        ? (data.refund as Record<string, unknown>)
        : data;
    const cfRefundId =
      typeof refundData.cf_refund_id === 'string' ||
      typeof refundData.cf_refund_id === 'number'
        ? String(refundData.cf_refund_id)
        : null;
    const merchantRefundId =
      typeof refundData.refund_id === 'string' ? refundData.refund_id : null;
    const orderId =
      typeof refundData.order_id === 'string'
        ? refundData.order_id
        : typeof (data.order as Record<string, unknown> | undefined)
              ?.order_id === 'string'
          ? ((data.order as Record<string, unknown>).order_id as string)
          : null;
    const rawStatus =
      typeof refundData.refund_status === 'string'
        ? refundData.refund_status
        : type === 'REFUND_SUCCESS'
          ? 'SUCCESS'
          : type === 'REFUND_FAILED'
            ? 'FAILED'
            : null;
    if (!cfRefundId && !merchantRefundId) {
      this.logger.warn(
        'Ignored Cashfree refund webhook: missing refund identifiers.',
      );
      return { received: true, ignored: 'missing refund identifiers' };
    }
    let refund = merchantRefundId
      ? await this.prisma.refund.findUnique({
          where: { refund_id: merchantRefundId },
        })
      : null;
    if (!refund && cfRefundId) {
      refund = await this.prisma.refund.findFirst({
        where: { cf_refund_id: cfRefundId },
      });
    }
    if (!refund) {
      // Dashboard-initiated refund: build the row from the webhook.
      if (!orderId || !rawStatus) {
        return { received: true, ignored: 'unknown refund' };
      }
      const order = await this.prisma.paymentOrder.findUnique({
        where: { order_id: orderId },
      });
      if (!order) {
        return { received: true, ignored: 'unknown order' };
      }
      const payment = await this.prisma.payment.findFirst({
        where: { payment_order_id: order.id, status: 'SUCCESS' },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      });
      if (!payment) {
        return { received: true, ignored: 'unknown payment' };
      }
      const amount =
        typeof refundData.refund_amount === 'number'
          ? Math.round(refundData.refund_amount * 100)
          : payment.amount_minor;
      refund = await this.prisma.refund.create({
        data: {
          user_id: order.user_id,
          payment_id: payment.id,
          refund_id:
            merchantRefundId ??
            `${REFUND_ID_PREFIX}${randomUUID().replace(/-/g, '')}`,
          cf_refund_id: cfRefundId,
          amount_minor: amount,
          currency: order.currency,
          status: rawStatus,
          reason: 'Initiated in the Cashfree dashboard.',
        },
      });
    }
    if (rawStatus && refund.status !== rawStatus) {
      refund = await this.prisma.refund.update({
        where: { id: refund.id },
        data: {
          status: rawStatus,
          ...(cfRefundId ? { cf_refund_id: cfRefundId } : {}),
        },
      });
    }
    if (refund.status === 'SUCCESS' && !refund.reversal_applied) {
      await this.applyRefundReversal(refund.id);
    }
    return {
      received: true,
      refundId: refund.refund_id,
      status: refund.status,
    };
  }

  /**
   * Reverse the money a refunded payment moved, exactly once.
   * - wallet_topup: take the credit back (ledger REFUND_REVERSAL)
   *   and remove the top-up's transaction row.
   * - goal_contribution: delete the funded contribution and prune
   *   milestone events that no longer hold.
   * - bill_fund: delete the bill payment (its expense transaction
   *   goes with it via cascade) and reset the bill to UNFUNDED.
   *   The next monthly occurrence, if one was generated, is left
   *   alone — it is next month's obligation, not this payment.
   * - general: nothing was ever credited anywhere; no reversal.
   */
  private async applyRefundReversal(refundId: string) {
    await this.prisma.$transaction(async (tx) => {
      const refund = await tx.refund.findUnique({ where: { id: refundId } });
      if (!refund || refund.status !== 'SUCCESS' || refund.reversal_applied) {
        return;
      }
      const payment = await tx.payment.findUnique({
        where: { id: refund.payment_id },
      });
      if (!payment) return;
      const order = await tx.paymentOrder.findUnique({
        where: { id: payment.payment_order_id },
      });
      if (!order) return;
      if (order.purpose === 'wallet_topup') {
        await this.wallet.reverseTopUpTx(
          tx,
          order.user_id,
          payment.id,
          refund.amount_minor,
        );
      } else if (order.purpose === 'goal_contribution' && order.reference_id) {
        const contribution = await tx.userGoalContribution.findFirst({
          where: { payment_id: payment.id },
        });
        if (contribution) {
          await tx.userGoalContribution.delete({
            where: { id: contribution.id },
          });
          await this.activity.pruneMilestones(
            tx,
            order.user_id,
            order.reference_id,
          );
        }
      } else if (order.purpose === 'bill_fund' && order.reference_id) {
        const billPayment = await tx.userBillPayment.findFirst({
          where: { payment_order_id: order.order_id },
        });
        if (billPayment) {
          await tx.userBillPayment.delete({
            where: { id: billPayment.id },
          });
        }
        await tx.userBill.updateMany({
          where: { id: order.reference_id, user_id: order.user_id },
          data: { payment_status: 'UNFUNDED', funded_at: null },
        });
      }
      await tx.refund.update({
        where: { id: refund.id },
        data: { reversal_applied: true },
      });
    });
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
    if (isDemoOrderId(order.order_id)) {
      return {
        ...orderResponse(order),
        demo: true,
        live: false,
        liveStatus: null,
      };
    }
    const synced = await this.syncOrderWithGateway(order);
    return {
      ...orderResponse(synced.order),
      live: synced.live,
      liveStatus: synced.liveStatus,
    };
  }

  /**
   * Week 8: ask Cashfree for an order's live status and heal a stored
   * PENDING / ACTIVE order that Cashfree reports PAID or EXPIRED (a
   * missed webhook). Shared by the status endpoint and the stuck-order
   * sweeper. The status change is conditional, so a webhook, a status
   * check and the sweeper racing on one order apply its effect once.
   * A live status never downgrades a stored PAID. Never throws: a failed
   * fetch returns the stored order with `live: false`.
   */
  async syncOrderWithGateway(order: PaymentOrder): Promise<{
    order: PaymentOrder;
    live: boolean;
    liveStatus: string | null;
    healed: 'PAID' | 'EXPIRED' | null;
  }> {
    // Demo orders exist only in our database: Cashfree has never heard
    // of them, so never ask it (and never heal from it).
    if (isDemoOrderId(order.order_id) || !this.cashfree.configured) {
      return { order, live: false, liveStatus: null, healed: null };
    }
    let liveStatus: string;
    try {
      liveStatus = (await this.cashfree.fetchOrder(order.order_id)).orderStatus;
    } catch (error) {
      this.logger.warn(
        `Live Cashfree status fetch failed for order ${order.order_id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return { order, live: false, liveStatus: null, healed: null };
    }
    const target =
      liveStatus === 'PAID' || liveStatus === 'EXPIRED' ? liveStatus : null;
    // Cashfree PAID is final: it also heals a stored FAILED (a failed
    // attempt followed by a successful retry). EXPIRED only closes an
    // order that is still open.
    const healable =
      target === 'PAID'
        ? ['PENDING', 'ACTIVE', 'FAILED']
        : ['PENDING', 'ACTIVE'];
    if (!target || !healable.includes(order.status)) {
      return { order, live: true, liveStatus, healed: null };
    }
    const changed = await this.prisma.paymentOrder.updateMany({
      where: { id: order.id, status: { in: healable } },
      data: { status: target },
    });
    const updated =
      (await this.prisma.paymentOrder.findUnique({
        where: { id: order.id },
      })) ?? order;
    if (changed.count === 0) {
      // Someone else (usually the webhook) settled it first.
      return { order: updated, live: true, liveStatus, healed: null };
    }
    // A missed webhook heals the status; the money effect (wallet
    // credit, goal, bill fund) heals with it.
    if (target === 'PAID') {
      await this.healPurposeEffects(updated);
      await recordAudit(
        this.prisma,
        updated.user_id,
        'payment',
        paymentDetail(updated),
      );
    }
    return { order: updated, live: true, liveStatus, healed: target };
  }

  /** Phase C — the user's wallet balance + recent ledger entries. */
  async walletBalance(userId: string) {
    return this.wallet.wallet(userId);
  }

  /**
   * Phase B/C/E — billing history for Settings: orders (with their
   * payments), refunds, payouts and subscription charges, grouped.
   * All rows are the user's own; amounts are in minor units.
   */
  async history(userId: string) {
    const [orders, refunds, payouts, subscriptions] = await Promise.all([
      this.prisma.paymentOrder.findMany({
        where: { user_id: userId },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: 50,
      }),
      this.prisma.refund.findMany({
        where: { user_id: userId },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: 50,
      }),
      this.prisma.payout.findMany({
        where: { user_id: userId },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: 50,
      }),
      this.prisma.subscription.findMany({
        where: { user_id: userId },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: 10,
      }),
    ]);
    const payments = await this.prisma.payment.findMany({
      where: {
        payment_order_id: {
          in: orders.map((order) => order.id),
        },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    const subscriptionPayments =
      subscriptions.length === 0
        ? []
        : await this.prisma.subscriptionPayment.findMany({
            where: {
              subscription_id: {
                in: subscriptions.map((subscription) => subscription.id),
              },
            },
            orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
            take: 100,
          });
    return {
      orders: orders.map((order) => ({
        ...orderResponse(order),
        referenceId: order.reference_id,
        demo: isDemoOrderId(order.order_id),
      })),
      payments: payments.map((payment) => ({
        id: payment.id,
        orderId: payment.payment_order_id,
        cfPaymentId: payment.cf_payment_id,
        amountMinor: payment.amount_minor,
        currency: payment.currency,
        status: payment.status,
        method: payment.method,
        createdAt: payment.created_at,
        demo:
          isDemoPaymentId(payment.cf_payment_id) ||
          (payment.method?.startsWith('DEMO_') ?? false),
      })),
      refunds: refunds.map((refund) => ({
        id: refund.id,
        refundId: refund.refund_id,
        cfRefundId: refund.cf_refund_id,
        paymentId: refund.payment_id,
        amountMinor: refund.amount_minor,
        status: refund.status,
        reason: refund.reason,
        createdAt: refund.created_at,
      })),
      payouts: payouts.map((payout) => ({
        id: payout.id,
        transferId: payout.transfer_id,
        cfReferenceId: payout.cf_reference_id,
        amountMinor: payout.amount_minor,
        mode: payout.mode,
        beneName: payout.bene_name,
        status: payout.status,
        utr: payout.utr,
        createdAt: payout.created_at,
      })),
      subscriptions: subscriptions.map((subscription) => ({
        ...subscription,
        demo: isDemoSubscriptionId(subscription.subscription_id),
        payments: subscriptionPayments
          .filter((charge) => charge.subscription_id === subscription.id)
          .map((charge) => ({
            id: charge.id,
            cfPaymentId: charge.cf_payment_id,
            amountMinor: charge.amount_minor,
            status: charge.status,
            chargedAt: charge.charged_at,
            demo:
              isDemoPaymentId(charge.cf_payment_id) ||
              (charge.cf_payment_id?.startsWith('demo_') ?? false),
          })),
      })),
    };
  }

  /**
   * Phase E — request a refund. Creates a PENDING record and
   * executes NOTHING: the money moves only on the explicit confirm
   * step (and, per plan §4, a refund needs Vivek's approval until a
   * refund policy exists). The amount defaults to the full payment;
   * a partial refund must be smaller, and all refunds on one payment
   * together can never exceed it.
   */
  async requestRefund(userId: string, input: unknown) {
    const validated = validateRefundRequest(input);
    const payment = await this.prisma.payment.findUnique({
      where: { id: validated.paymentId },
    });
    if (!payment) throw new NotFoundException('Payment not found.');
    const order = await this.prisma.paymentOrder.findUnique({
      where: { id: payment.payment_order_id },
    });
    if (!order || order.user_id !== userId) {
      throw new NotFoundException('Payment not found.');
    }
    if (
      isDemoOrderId(order.order_id) ||
      isDemoPaymentId(payment.cf_payment_id)
    ) {
      throw new BadRequestException(
        'Demo payments cannot be refunded — no real money was charged.',
      );
    }
    if (payment.status !== 'SUCCESS' || order.status !== 'PAID') {
      throw new BadRequestException(
        'Only a successful, paid payment can be refunded.',
      );
    }
    const amountMinor = validated.amountMinor ?? payment.amount_minor;
    if (amountMinor > payment.amount_minor) {
      throw new BadRequestException(
        'A refund cannot be larger than the payment.',
      );
    }
    const existing = await this.prisma.refund.findMany({
      where: { payment_id: payment.id },
    });
    const alreadyRefunded = existing
      .filter((refund) => refund.status !== 'FAILED')
      .reduce((sum, refund) => sum + refund.amount_minor, 0);
    if (alreadyRefunded + amountMinor > payment.amount_minor) {
      throw new BadRequestException(
        'Refunds on this payment would exceed what was paid.',
      );
    }
    if (order.purpose === 'wallet_topup') {
      await this.assertWalletCoversRefund(userId, amountMinor);
    }
    const created = await this.prisma.refund.create({
      data: {
        user_id: userId,
        payment_id: payment.id,
        refund_id: `${REFUND_ID_PREFIX}${randomUUID().replace(/-/g, '')}`,
        amount_minor: amountMinor,
        currency: payment.currency,
        status: 'PENDING',
        reason: validated.reason ?? null,
      },
    });
    return {
      id: created.id,
      refundId: created.refund_id,
      paymentId: created.payment_id,
      amountMinor: created.amount_minor,
      status: created.status,
      createdAt: created.created_at,
    };
  }

  /**
   * Week 9: a wallet top-up can only be refunded while that money is
   * still in the wallet. Without this, a user could top up, spend the
   * balance on a goal or bill, then refund the top-up: the bank gets
   * the money back, the spend stays, and the wallet goes negative.
   * The user row is locked like a debit, so a spend racing the check
   * waits for it.
   */
  private async assertWalletCoversRefund(userId: string, amountMinor: number) {
    const balance = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
      return this.wallet.balanceMinorTx(tx, userId);
    });
    if (balance < amountMinor) {
      throw new BadRequestException(
        `Only ₹${(balance / 100).toFixed(2)} of this top-up is still in your wallet, so ₹${(amountMinor / 100).toFixed(2)} cannot be refunded. Money already spent from the wallet stays spent.`,
      );
    }
  }

  /**
   * Phase E — execute a PENDING refund against Cashfree. On a
   * SUCCESS result the money reversal is applied immediately; on a
   * PENDING result the REFUND_STATUS_WEBHOOK applies it when
   * Cashfree finishes. A FAILED result leaves the record FAILED
   * with no reversal.
   */
  async confirmRefund(userId: string, refundId: string) {
    const refund = await this.prisma.refund.findUnique({
      where: { refund_id: refundId },
    });
    if (!refund || refund.user_id !== userId) {
      throw new NotFoundException('Refund not found.');
    }
    if (refund.status !== 'PENDING') {
      throw new ConflictException({
        message: `This refund is already ${refund.status}.`,
        code: 'REFUND_NOT_PENDING',
      });
    }
    const payment = await this.prisma.payment.findUnique({
      where: { id: refund.payment_id },
    });
    if (!payment) throw new NotFoundException('Payment not found.');
    const order = await this.prisma.paymentOrder.findUnique({
      where: { id: payment.payment_order_id },
    });
    if (!order) throw new NotFoundException('Order not found.');
    if (order.purpose === 'wallet_topup') {
      // Checked again here: money may have been spent since the request.
      await this.assertWalletCoversRefund(userId, refund.amount_minor);
    }
    const created = await this.cashfree.createRefund(order.order_id, {
      refundId: refund.refund_id,
      amountMinor: refund.amount_minor,
      note: refund.reason ?? undefined,
    });
    const updated = await this.prisma.refund.update({
      where: { id: refund.id },
      data: {
        cf_refund_id: created.cfRefundId,
        status: created.status,
      },
    });
    if (updated.status === 'SUCCESS' && !updated.reversal_applied) {
      await this.applyRefundReversal(updated.id);
    }
    return {
      id: updated.id,
      refundId: updated.refund_id,
      cfRefundId: updated.cf_refund_id,
      amountMinor: updated.amount_minor,
      status: updated.status,
    };
  }

  /**
   * Phase E — live refund status, healed from Cashfree. A SUCCESS
   * result applies the money reversal when it has not been applied.
   */
  async refundStatus(userId: string, refundId: string) {
    const refund = await this.prisma.refund.findUnique({
      where: { refund_id: refundId },
    });
    if (!refund || refund.user_id !== userId) {
      throw new NotFoundException('Refund not found.');
    }
    if (refund.status === 'PENDING' || refund.status === 'SUCCESS') {
      const payment = await this.prisma.payment.findUnique({
        where: { id: refund.payment_id },
      });
      if (payment) {
        const order = await this.prisma.paymentOrder.findUnique({
          where: { id: payment.payment_order_id },
        });
        if (order && this.cashfree.configured) {
          try {
            const live = await this.cashfree.fetchRefund(
              order.order_id,
              refund.refund_id,
            );
            if (live.status !== refund.status) {
              const updated = await this.prisma.refund.update({
                where: { id: refund.id },
                data: {
                  status: live.status,
                  cf_refund_id: live.cfRefundId,
                },
              });
              if (updated.status === 'SUCCESS' && !updated.reversal_applied) {
                await this.applyRefundReversal(updated.id);
              }
              return {
                id: updated.id,
                refundId: updated.refund_id,
                cfRefundId: updated.cf_refund_id,
                amountMinor: updated.amount_minor,
                status: updated.status,
                live: true,
              };
            }
          } catch (error) {
            this.logger.warn(
              `Live refund fetch failed for ${refund.refund_id}: ${
                error instanceof Error ? error.message : 'unknown error'
              }`,
            );
          }
        }
      }
    }
    return {
      id: refund.id,
      refundId: refund.refund_id,
      cfRefundId: refund.cf_refund_id,
      amountMinor: refund.amount_minor,
      status: refund.status,
      live: false,
    };
  }

  /**
   * Phase E — reimburse someone via Cashfree Payouts directTransfer,
   * funded from the wallet balance.
   *
   * Order of operations (crash-safe): (1) debit the wallet + create
   * the PENDING Payout row in one transaction — the money is
   * earmarked before any network call; (2) call Cashfree with the
   * same transferId (Cashfree dedupes on it, so a retry is safe);
   * (3) record the outcome. A Cashfree ERROR compensates the debit
   * back (PAYOUT_REVERSAL) and marks the payout FAILED. A crash
   * between (1) and (2) leaves a PENDING payout with no Cashfree
   * reference — the status endpoint retries the transfer with the
   * same transferId and heals it.
   */
  async reimburse(userId: string, input: unknown, idempotencyKey?: string) {
    const validated = validateReimburse(input);
    if (!this.payouts.configured) {
      throw new ServiceUnavailableException(
        'Cashfree Payouts are not configured on this account. Set CASHFREE_PAYOUT_CLIENT_ID and CASHFREE_PAYOUT_CLIENT_SECRET.',
      );
    }
    await this.claimIdempotencyKey(
      userId,
      idempotencyKey,
      'POST /api/payments/reimburse',
    );
    const transferId = `${PAYOUT_ID_PREFIX}${randomUUID().replace(/-/g, '').slice(0, 28)}`;
    await this.prisma.$transaction(async (tx) => {
      await this.wallet.debitTx(tx, userId, 'PAYOUT', validated.amountMinor, {
        note: `Reimbursement ${transferId}`,
      });
      await tx.payout.create({
        data: {
          user_id: userId,
          transfer_id: transferId,
          amount_minor: validated.amountMinor,
          mode: validated.mode,
          bene_name: validated.beneName,
          bene_vpa: validated.beneVpa ?? null,
          bene_account: validated.beneAccount ?? null,
          bene_ifsc: validated.beneIfsc ?? null,
          status: 'PENDING',
        },
      });
    });
    let result;
    try {
      result = await this.payouts.directTransfer({
        transferId,
        amountMinor: validated.amountMinor,
        transferMode: validated.mode as
          'upi' | 'banktransfer' | 'imps' | 'neft' | 'rtgs',
        beneName: validated.beneName,
        beneVpa: validated.beneVpa,
        beneAccount: validated.beneAccount,
        beneIfsc: validated.beneIfsc,
      });
    } catch (error) {
      // Cashfree never accepted it: give the wallet money back.
      await this.prisma.$transaction(async (tx) => {
        await tx.walletLedger.create({
          data: {
            user_id: userId,
            kind: 'PAYOUT_REVERSAL',
            amount_minor: validated.amountMinor,
            currency: 'INR',
            note: `Reimbursement failed ${transferId}`,
          },
        });
        await tx.payout.update({
          where: { transfer_id: transferId },
          data: { status: 'FAILED' },
        });
      });
      throw error;
    }
    const status =
      result.status === 'SUCCESS'
        ? 'SUCCESS'
        : result.status === 'ERROR'
          ? 'FAILED'
          : 'PENDING';
    if (status === 'FAILED') {
      await this.prisma.$transaction(async (tx) => {
        await tx.walletLedger.create({
          data: {
            user_id: userId,
            kind: 'PAYOUT_REVERSAL',
            amount_minor: validated.amountMinor,
            currency: 'INR',
            note: `Reimbursement failed ${transferId}`,
          },
        });
        await tx.payout.update({
          where: { transfer_id: transferId },
          data: { status: 'FAILED', cf_reference_id: result.referenceId },
        });
      });
    } else {
      await this.prisma.payout.update({
        where: { transfer_id: transferId },
        data: {
          status,
          cf_reference_id: result.referenceId,
          utr: result.utr,
        },
      });
    }
    return {
      transferId,
      cfReferenceId: result.referenceId,
      amountMinor: validated.amountMinor,
      mode: validated.mode,
      status,
      utr: result.utr,
    };
  }

  /**
   * Phase E — live payout status. Heals the crash window: a PENDING
   * payout with no Cashfree reference never reached Cashfree, so it
   * retries the transfer with the same transferId (Cashfree dedupes
   * on it). A payout with a reference is checked via
   * getTransferStatus instead.
   */
  async payoutStatus(userId: string, transferId: string) {
    const payout = await this.prisma.payout.findUnique({
      where: { transfer_id: transferId },
    });
    if (!payout || payout.user_id !== userId) {
      throw new NotFoundException('Payout not found.');
    }
    if (payout.status !== 'PENDING' || !this.payouts.configured) {
      return payoutStatusResponse(payout);
    }
    if (!payout.cf_reference_id) {
      // Never reached Cashfree — retry with the same transferId.
      try {
        const result = await this.payouts.directTransfer({
          transferId: payout.transfer_id,
          amountMinor: payout.amount_minor,
          transferMode: payout.mode as
            'upi' | 'banktransfer' | 'imps' | 'neft' | 'rtgs',
          beneName: payout.bene_name,
          beneVpa: payout.bene_vpa ?? undefined,
          beneAccount: payout.bene_account ?? undefined,
          beneIfsc: payout.bene_ifsc ?? undefined,
        });
        const status =
          result.status === 'SUCCESS'
            ? 'SUCCESS'
            : result.status === 'ERROR'
              ? 'FAILED'
              : 'PENDING';
        if (status === 'FAILED') {
          await this.prisma.$transaction(async (tx) => {
            await tx.walletLedger.create({
              data: {
                user_id: userId,
                kind: 'PAYOUT_REVERSAL',
                amount_minor: payout.amount_minor,
                currency: 'INR',
                note: `Reimbursement failed ${payout.transfer_id}`,
              },
            });
            await tx.payout.update({
              where: { id: payout.id },
              data: { status: 'FAILED', cf_reference_id: result.referenceId },
            });
          });
          return payoutStatusResponse({ ...payout, status: 'FAILED' });
        }
        const updated = await this.prisma.payout.update({
          where: { id: payout.id },
          data: {
            status,
            cf_reference_id: result.referenceId,
            utr: result.utr,
          },
        });
        return { ...payoutStatusResponse(updated), live: true };
      } catch (error) {
        this.logger.warn(
          `Payout retry failed for ${transferId}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
        return { ...payoutStatusResponse(payout), live: false };
      }
    }
    try {
      const live = await this.payouts.getTransferStatus(
        payout.transfer_id,
        payout.cf_reference_id,
      );
      const status =
        live.status === 'SUCCESS'
          ? 'SUCCESS'
          : live.status === 'ERROR'
            ? 'FAILED'
            : 'PENDING';
      if (status !== payout.status) {
        if (status === 'FAILED') {
          await this.prisma.$transaction(async (tx) => {
            await tx.walletLedger.create({
              data: {
                user_id: userId,
                kind: 'PAYOUT_REVERSAL',
                amount_minor: payout.amount_minor,
                currency: 'INR',
                note: `Reimbursement failed ${payout.transfer_id}`,
              },
            });
            await tx.payout.update({
              where: { id: payout.id },
              data: { status: 'FAILED', utr: live.utr },
            });
          });
          return {
            ...payoutStatusResponse({ ...payout, status: 'FAILED' }),
            live: true,
          };
        }
        const updated = await this.prisma.payout.update({
          where: { id: payout.id },
          data: { status, utr: live.utr },
        });
        return { ...payoutStatusResponse(updated), live: true };
      }
      return { ...payoutStatusResponse(payout), live: true };
    } catch (error) {
      this.logger.warn(
        `Live payout fetch failed for ${transferId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return { ...payoutStatusResponse(payout), live: false };
    }
  }
}

function payoutStatusResponse(payout: {
  id: string;
  transfer_id: string;
  cf_reference_id: string | null;
  amount_minor: number;
  mode: string;
  bene_name: string;
  status: string;
  utr: string | null;
  created_at: Date;
}) {
  return {
    id: payout.id,
    transferId: payout.transfer_id,
    cfReferenceId: payout.cf_reference_id,
    amountMinor: payout.amount_minor,
    mode: payout.mode,
    beneName: payout.bene_name,
    status: payout.status,
    utr: payout.utr,
    createdAt: payout.created_at,
  };
}

const PURPOSE_LABELS: Record<string, string> = {
  wallet_topup: 'wallet top-up',
  goal_contribution: 'goal contribution',
  bill_fund: 'bill payment',
};

/** Week 7: activity-log summary, e.g. "₹500.00 wallet top-up (demo)". */
export function paymentDetail(order: {
  amount_minor: number;
  purpose: string;
  order_id: string;
}): string {
  const rupees = (order.amount_minor / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const label = PURPOSE_LABELS[order.purpose] ?? 'payment';
  return `₹${rupees} ${label}${isDemoOrderId(order.order_id) ? ' (demo)' : ''}`;
}
