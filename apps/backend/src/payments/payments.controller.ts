import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import {
  requireVerifiedEmail,
  type AuthenticatedRequest,
} from '../auth/session.guard';
import { PaymentsService } from './payments.service';
import { SubscriptionService } from './subscriptions.service';

/**
 * Cashfree payment endpoints (Phases A/B/C/E).
 *
 * The order, wallet, subscription, refund and payout routes are
 * session-guarded like every other mutating/user-scoped route. The
 * two webhook routes deliberately have NO guard: Cashfree's servers
 * call them with no user session — their authentication is the HMAC
 * signature over the raw body, verified in the service before
 * anything is trusted. The reconciliation cron is guarded by its
 * own secret header, same pattern as the alerts cron.
 *
 * Route order matters: the static GET/POST routes above are
 * registered before `:orderId/status`, because Nest matches
 * `:orderId/status` first otherwise.
 */
@Controller('api/payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly subscriptions: SubscriptionService,
  ) {}

  @Post('order')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  createOrder(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.createOrder(request.userId, body, idempotencyKey);
  }

  /** Public payment configuration (no secrets) — the frontend uses
   * it to decide whether Pro / Payouts exist at all. */
  @Get('config')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  getConfig() {
    return this.payments.paymentConfig();
  }

  /** Phase C — the user's wallet balance + recent entries. */
  @Get('wallet')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  getWallet(@Req() request: AuthenticatedRequest) {
    return this.payments.walletBalance(request.userId);
  }

  /** Phase B/C/E — billing history for Settings → Billing. */
  @Get('history')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  getHistory(@Req() request: AuthenticatedRequest) {
    return this.payments.history(request.userId);
  }

  /** Phase B — the user's subscription state, reconciled live. */
  @Get('subscription/status')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  subscriptionStatus(@Req() request: AuthenticatedRequest) {
    return this.subscriptions.status(request.userId);
  }

  /** Phase C — create a wallet top-up order (Cashfree checkout). */
  @Post('topup')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  topUp(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    requireVerifiedEmail(request);
    return this.payments.topUp(request.userId, body, idempotencyKey);
  }

  /** Phase C — fund a goal by checkout or from the wallet. */
  @Post('goals/:goalId/contribute')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  contributeToGoal(
    @Req() request: AuthenticatedRequest,
    @Param('goalId') goalId: string,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.contributeToGoal(
      request.userId,
      goalId,
      body,
      idempotencyKey,
    );
  }

  /**
   * Phase D "bill fund" — collects the bill's amount via checkout.
   * The amount is collected, NOT paid to the biller (biller
   * settlement is gated and not built).
   */
  @Post('bills/:billId/fund')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  fundBill(
    @Req() request: AuthenticatedRequest,
    @Param('billId') billId: string,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.fundBill(request.userId, billId, body, idempotencyKey);
  }

  /**
   * Mock (demo) gateway — MOCK_PAYMENTS_ENABLED=true only; the
   * service refuses with 403 otherwise. Same session guard as the
   * real routes (guests cannot pay, demo or otherwise). Demo
   * payments record PAID orders in Neon and apply the same money
   * effects; no real money moves and Cashfree is never called.
   */
  @Post('mock/topup')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  mockTopUp(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    requireVerifiedEmail(request);
    return this.payments.mockTopUp(request.userId, body, idempotencyKey);
  }

  @Post('mock/goals/:goalId/contribute')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  mockContributeToGoal(
    @Req() request: AuthenticatedRequest,
    @Param('goalId') goalId: string,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.mockContributeToGoal(
      request.userId,
      goalId,
      body,
      idempotencyKey,
    );
  }

  @Post('mock/bills/:billId/fund')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  mockFundBill(
    @Req() request: AuthenticatedRequest,
    @Param('billId') billId: string,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.mockFundBill(
      request.userId,
      billId,
      body,
      idempotencyKey,
    );
  }

  @Post('mock/subscription')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  mockSubscription(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.subscriptions.mockCreate(request.userId, body, idempotencyKey);
  }

  /** Phase B — create a Pro subscription (refused when no plan is
   * configured; the Cashfree Plan holds the price). */
  @Post('subscription/create')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  createSubscription(@Req() request: AuthenticatedRequest) {
    return this.subscriptions.create(request.userId);
  }

  /** Phase B — cancel the user's Pro subscription. */
  @Post('subscription/cancel')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  cancelSubscription(@Req() request: AuthenticatedRequest) {
    return this.subscriptions.cancel(request.userId);
  }

  /**
   * Phase B — reconciliation cron. Same secret-header pattern as
   * the alerts cron (`X-Subscription-Cron-Secret`). No session
   * guard: a cron calls it, not a user.
   */
  @Post('subscription/reconcile-all')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  reconcileAllSubscriptions(
    @Headers('x-subscription-cron-secret') cronSecret?: string,
  ) {
    if (
      !this.subscriptions.cronSecret ||
      cronSecret !== this.subscriptions.cronSecret
    ) {
      throw new UnauthorizedException('Invalid subscription cron secret.');
    }
    return this.subscriptions.reconcileAll();
  }

  /** Phase E — request a refund (PENDING only; nothing executes). */
  @Post('refunds')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  requestRefund(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.payments.requestRefund(request.userId, body);
  }

  /** Phase E — execute a PENDING refund against Cashfree. */
  @Post('refunds/:refundId/confirm')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  confirmRefund(
    @Req() request: AuthenticatedRequest,
    @Param('refundId') refundId: string,
  ) {
    return this.payments.confirmRefund(request.userId, refundId);
  }

  /** Phase E — live refund status. */
  @Get('refunds/:refundId')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  refundStatus(
    @Req() request: AuthenticatedRequest,
    @Param('refundId') refundId: string,
  ) {
    return this.payments.refundStatus(request.userId, refundId);
  }

  /** Phase E — reimburse someone via Cashfree Payouts. */
  @Post('reimburse')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  reimburse(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.reimburse(request.userId, body, idempotencyKey);
  }

  /** Phase E — live payout status (heals the crash window). */
  @Get('payouts/:payoutId/status')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  payoutStatus(
    @Req() request: AuthenticatedRequest,
    @Param('payoutId') payoutId: string,
  ) {
    return this.payments.payoutStatus(request.userId, payoutId);
  }

  @Get(':orderId/status')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  orderStatus(
    @Req() request: AuthenticatedRequest,
    @Param('orderId') orderId: string,
  ) {
    return this.payments.orderStatus(request.userId, orderId);
  }

  /**
   * Cashfree PG webhooks (payments + refunds — same HMAC scheme).
   * NO guard: the signature IS the authentication. The raw body is
   * passed through untouched so signature verification can run on
   * exactly what Cashfree sent.
   */
  @Post('webhook')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  webhook(
    @Req() request: Request & { rawBody?: Buffer },
    @Headers('x-webhook-signature') signature?: string,
    @Headers('x-webhook-timestamp') timestamp?: string,
  ) {
    return this.payments.handleWebhook(request.rawBody, signature, timestamp);
  }

  /**
   * Cashfree SUBSCRIPTION webhooks — a separate configuration in
   * Cashfree (different notify URL, no replay). Same HMAC scheme as
   * the PG webhook; the signature is the authentication.
   */
  @Post('subscription/webhook')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  subscriptionWebhook(
    @Req() request: Request & { rawBody?: Buffer },
    @Headers('x-webhook-signature') signature?: string,
    @Headers('x-webhook-timestamp') timestamp?: string,
  ) {
    return this.subscriptions.handleWebhook(
      request.rawBody,
      signature,
      timestamp,
    );
  }
}
