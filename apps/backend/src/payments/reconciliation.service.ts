import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../prisma/prisma.service';
import { CashfreeClient } from './cashfree.client';
import { DEMO_ORDER_PREFIX } from './mock-payments';
import { PaymentsService } from './payments.service';
import {
  checkGatewayStatus,
  checkLedger,
  type ReconciliationIssue,
} from './reconciliation.checks';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** How far back the daily reconciliation looks (covers a monthly cycle). */
export const RECONCILE_WINDOW_DAYS = 35;
/** Orders settled this recently are re-checked against Cashfree. */
export const GATEWAY_CHECK_DAYS = 3;
/** At most this many Cashfree status calls per run. */
export const GATEWAY_CHECK_LIMIT = 50;
/** An order still pending after this long is re-checked by the sweeper. */
export const STUCK_AFTER_MINUTES = 15;
/** Orders older than this are left alone by the sweeper. */
export const SWEEP_MAX_AGE_DAYS = 7;
export const SWEEP_LIMIT = 100;
/** Still pending after a day even with Cashfree asked: report it. */
export const STUCK_REPORT_AFTER_HOURS = 24;
/** At most this many issues are stored per run (the count is exact). */
const MAX_STORED_ISSUES = 200;

export interface RunSummary {
  kind: 'reconcile' | 'sweep';
  ranAt: string;
  checked: number;
  issueCount: number;
  ok: boolean;
  issues: ReconciliationIssue[];
  healed?: { paid: number; expired: number };
  gatewayChecked?: number;
}

/**
 * Week 8: daily payments reconciliation and the stuck-order sweeper.
 * Both are run by a scheduler (Render cron) through the maintenance
 * endpoints, record one reconciliation_runs row each, and report any
 * issue to error tracking (Sentry, when configured).
 */
@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cashfree: CashfreeClient,
    private readonly payments: PaymentsService,
  ) {}

  /** Ledger, refund and balance checks, then a sample against Cashfree. */
  async reconcile(now: Date = new Date()): Promise<RunSummary> {
    const since = new Date(now.getTime() - RECONCILE_WINDOW_DAYS * DAY_MS);
    const recentCredits = await this.prisma.walletLedger.findMany({
      where: { kind: 'TOP_UP', created_at: { gte: since } },
      select: { payment_id: true },
    });
    const creditedPaymentIds = recentCredits
      .map((row) => row.payment_id)
      .filter((id): id is string => id !== null);
    const orders = await this.prisma.paymentOrder.findMany({
      where: {
        status: 'PAID',
        OR: [
          { updated_at: { gte: since } },
          { payments: { some: { id: { in: creditedPaymentIds } } } },
        ],
      },
      select: {
        id: true,
        order_id: true,
        user_id: true,
        amount_minor: true,
        purpose: true,
        reference_id: true,
        status: true,
        payments: {
          select: { id: true, status: true, amount_minor: true },
        },
      },
    });
    const paymentIds = [
      ...new Set([
        ...orders.flatMap((o) => o.payments.map((p) => p.id)),
        ...creditedPaymentIds,
      ]),
    ];
    const billIds = orders
      .filter((o) => o.purpose === 'bill_fund' && o.reference_id)
      .map((o) => o.reference_id as string);
    const [ledger, contributions, bills, refunds, balances] = await Promise.all(
      [
        this.prisma.walletLedger.findMany({
          where: { kind: 'TOP_UP', payment_id: { in: paymentIds } },
          select: {
            user_id: true,
            kind: true,
            amount_minor: true,
            payment_id: true,
          },
        }),
        this.prisma.userGoalContribution.findMany({
          where: { payment_id: { in: paymentIds } },
          select: { payment_id: true },
        }),
        this.prisma.userBill.findMany({
          where: { id: { in: billIds } },
          select: { id: true, payment_status: true },
        }),
        this.prisma.refund.findMany({
          where: {
            OR: [
              { updated_at: { gte: since } },
              { payment_id: { in: paymentIds } },
            ],
          },
          select: {
            refund_id: true,
            status: true,
            reversal_applied: true,
            payment_id: true,
          },
        }),
        this.prisma.walletLedger.groupBy({
          by: ['user_id'],
          _sum: { amount_minor: true },
        }),
      ],
    );
    const issues = checkLedger({
      orders,
      ledger,
      contributions,
      bills,
      refunds,
      balances: balances.map((row) => ({
        user_id: row.user_id,
        balance_minor: row._sum.amount_minor ?? 0,
      })),
    });
    const gatewayChecked = await this.checkAgainstGateway(now, issues);
    return this.record(
      'reconcile',
      now,
      orders.length + gatewayChecked,
      issues,
      { gatewayChecked },
    );
  }

  /** Re-check recently settled real orders with Cashfree. */
  private async checkAgainstGateway(
    now: Date,
    issues: ReconciliationIssue[],
  ): Promise<number> {
    if (!this.cashfree.configured) return 0;
    const recent = await this.prisma.paymentOrder.findMany({
      where: {
        status: { in: ['PAID', 'EXPIRED', 'FAILED'] },
        updated_at: {
          gte: new Date(now.getTime() - GATEWAY_CHECK_DAYS * DAY_MS),
        },
        NOT: { order_id: { startsWith: DEMO_ORDER_PREFIX } },
      },
      orderBy: { updated_at: 'desc' },
      take: GATEWAY_CHECK_LIMIT,
      select: { order_id: true, status: true },
    });
    let checked = 0;
    for (const order of recent) {
      try {
        const live = await this.cashfree.fetchOrder(order.order_id);
        checked += 1;
        const issue = checkGatewayStatus(
          order.order_id,
          order.status,
          live.orderStatus,
        );
        if (issue) issues.push(issue);
      } catch (error) {
        this.logger.warn(
          `Reconciliation could not fetch order ${order.order_id}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }
    return checked;
  }

  /**
   * Orders still PENDING / ACTIVE 15 minutes after creation are asked
   * about at Cashfree and healed (a lost webhook). Orders still open a
   * day later are reported.
   */
  async sweep(now: Date = new Date()): Promise<RunSummary> {
    const stuck = await this.prisma.paymentOrder.findMany({
      where: {
        status: { in: ['PENDING', 'ACTIVE'] },
        created_at: {
          lte: new Date(now.getTime() - STUCK_AFTER_MINUTES * MINUTE_MS),
          gte: new Date(now.getTime() - SWEEP_MAX_AGE_DAYS * DAY_MS),
        },
        NOT: { order_id: { startsWith: DEMO_ORDER_PREFIX } },
      },
      orderBy: { created_at: 'asc' },
      take: SWEEP_LIMIT,
    });
    const healed = { paid: 0, expired: 0 };
    const issues: ReconciliationIssue[] = [];
    for (const order of stuck) {
      const result = await this.payments.syncOrderWithGateway(order);
      if (result.healed === 'PAID') healed.paid += 1;
      if (result.healed === 'EXPIRED') healed.expired += 1;
      const stillOpen =
        result.order.status === 'PENDING' || result.order.status === 'ACTIVE';
      const ageHours = (now.getTime() - order.created_at.getTime()) / 3_600_000;
      if (stillOpen && ageHours >= STUCK_REPORT_AFTER_HOURS) {
        issues.push({
          code: 'stuck_pending',
          orderId: order.order_id,
          detail: result.live
            ? `Still ${result.order.status} after ${Math.floor(ageHours)} h; Cashfree reports ${result.liveStatus}.`
            : `Still ${result.order.status} after ${Math.floor(ageHours)} h; Cashfree could not be asked.`,
        });
      }
    }
    return this.record('sweep', now, stuck.length, issues, { healed });
  }

  private async record(
    kind: 'reconcile' | 'sweep',
    now: Date,
    checked: number,
    issues: ReconciliationIssue[],
    extra: Pick<RunSummary, 'healed' | 'gatewayChecked'>,
  ): Promise<RunSummary> {
    const summary: RunSummary = {
      kind,
      ranAt: now.toISOString(),
      checked,
      issueCount: issues.length,
      ok: issues.length === 0,
      issues: issues.slice(0, MAX_STORED_ISSUES),
      ...extra,
    };
    await this.prisma.reconciliationRun.create({
      data: {
        kind,
        ran_at: now,
        checked,
        issue_count: issues.length,
        issues: summary.issues as never,
        ok: summary.ok,
      },
    });
    if (!summary.ok) {
      const codes = [...new Set(issues.map((issue) => issue.code))].join(', ');
      this.logger.error(
        `Payments ${kind}: ${issues.length} issue(s) (${codes}).`,
      );
      // Codes and counts only; the stored run has the order ids.
      Sentry.captureMessage(
        `Payments ${kind} found ${issues.length} issue(s): ${codes}`,
        'error',
      );
    }
    return summary;
  }
}
