import {
  ServiceUnavailableException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PaymentOrder } from '@prisma/client';
import { assertMaintenanceSecret } from '../privacy/maintenance-secret';
import { ReconciliationService } from './reconciliation.service';

const NOW = new Date('2026-12-22T06:00:00.000Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

function order(overrides: Partial<PaymentOrder> = {}): PaymentOrder {
  return {
    id: 'o1',
    order_id: 'fv_1',
    user_id: 'user-1',
    amount_minor: 100,
    status: 'ACTIVE',
    purpose: 'wallet_topup',
    reference_id: null,
    created_at: minutesAgo(30),
    updated_at: minutesAgo(30),
    ...overrides,
  } as PaymentOrder;
}

function setup(options: {
  stuck?: PaymentOrder[];
  sync?: (o: PaymentOrder) => {
    order: PaymentOrder;
    live: boolean;
    liveStatus: string | null;
    healed: 'PAID' | 'EXPIRED' | null;
  };
  paidOrders?: unknown[];
  ledger?: unknown[];
  recentSettled?: Array<{ order_id: string; status: string }>;
  liveStatus?: Record<string, string>;
  configured?: boolean;
}) {
  const runs: Array<Record<string, unknown>> = [];
  const orderQueries: Array<Record<string, unknown>> = [];
  const prisma = {
    paymentOrder: {
      findMany: jest.fn(async (args: Record<string, unknown>) => {
        orderQueries.push(args);
        const where = args.where as { status?: unknown };
        if (where.status === 'PAID') return options.paidOrders ?? [];
        const statuses = (where.status as { in: string[] }).in;
        if (statuses.includes('PENDING')) return options.stuck ?? [];
        return options.recentSettled ?? [];
      }),
    },
    walletLedger: {
      findMany: jest.fn(async () => options.ledger ?? []),
      groupBy: jest.fn(async () => []),
    },
    userGoalContribution: { findMany: jest.fn(async () => []) },
    userBill: { findMany: jest.fn(async () => []) },
    refund: { findMany: jest.fn(async () => []) },
    reconciliationRun: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        runs.push(data);
        return data;
      }),
    },
  };
  const cashfree = {
    configured: options.configured ?? true,
    fetchOrder: jest.fn(async (id: string) => ({
      orderStatus: options.liveStatus?.[id] ?? 'PAID',
    })),
  };
  const payments = {
    syncOrderWithGateway: jest.fn(async (o: PaymentOrder) =>
      options.sync
        ? options.sync(o)
        : { order: o, live: true, liveStatus: 'ACTIVE', healed: null },
    ),
  };
  const service = new ReconciliationService(
    prisma as never,
    cashfree as never,
    payments as never,
  );
  return { service, prisma, cashfree, payments, runs, orderQueries };
}

describe('stuck-order sweeper (week 8)', () => {
  it('heals stuck orders through the shared gateway sync and records the run', async () => {
    const paid = order({ id: 'o1', order_id: 'fv_paid' });
    const expired = order({ id: 'o2', order_id: 'fv_expired' });
    const t = setup({
      stuck: [paid, expired],
      sync: (o) =>
        o.order_id === 'fv_paid'
          ? {
              order: { ...o, status: 'PAID' },
              live: true,
              liveStatus: 'PAID',
              healed: 'PAID',
            }
          : {
              order: { ...o, status: 'EXPIRED' },
              live: true,
              liveStatus: 'EXPIRED',
              healed: 'EXPIRED',
            },
    });
    const summary = await t.service.sweep(NOW);
    expect(t.payments.syncOrderWithGateway).toHaveBeenCalledTimes(2);
    expect(summary).toEqual(
      expect.objectContaining({
        kind: 'sweep',
        checked: 2,
        ok: true,
        healed: { paid: 1, expired: 1 },
      }),
    );
    expect(t.runs).toEqual([
      expect.objectContaining({
        kind: 'sweep',
        checked: 2,
        issue_count: 0,
        ok: true,
      }),
    ]);
  });

  it('only sweeps real orders older than 15 minutes and younger than 7 days', async () => {
    const t = setup({});
    await t.service.sweep(NOW);
    const where = t.orderQueries[0]?.where as {
      created_at: { lte: Date; gte: Date };
      NOT: unknown;
    };
    expect(where.created_at.lte).toEqual(minutesAgo(15));
    expect(where.created_at.gte).toEqual(minutesAgo(7 * 24 * 60));
    expect(where.NOT).toEqual({ order_id: { startsWith: 'demo_' } });
  });

  it('reports an order still open after a day, but not a younger one', async () => {
    const errors = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const t = setup({
      stuck: [
        order({
          id: 'old',
          order_id: 'fv_old',
          created_at: minutesAgo(25 * 60),
        }),
        order({ id: 'new', order_id: 'fv_new', created_at: minutesAgo(60) }),
      ],
    });
    const summary = await t.service.sweep(NOW);
    expect(summary.ok).toBe(false);
    expect(summary.issues).toEqual([
      expect.objectContaining({ code: 'stuck_pending', orderId: 'fv_old' }),
    ]);
    expect(errors).toHaveBeenCalledWith(
      expect.stringContaining('stuck_pending'),
    );
    // The log line has codes and counts only, never an order or user id.
    expect(String(errors.mock.calls[0]?.[0])).not.toContain('user-1');
    errors.mockRestore();
  });
});

describe('daily reconciliation (week 8)', () => {
  it('records a clean run when every paid order has its effect', async () => {
    const t = setup({
      paidOrders: [
        {
          id: 'o1',
          order_id: 'fv_1',
          user_id: 'user-1',
          amount_minor: 100,
          purpose: 'wallet_topup',
          reference_id: null,
          status: 'PAID',
          payments: [{ id: 'p1', status: 'SUCCESS', amount_minor: 100 }],
        },
      ],
      ledger: [
        {
          user_id: 'user-1',
          kind: 'TOP_UP',
          amount_minor: 100,
          payment_id: 'p1',
        },
      ],
      recentSettled: [{ order_id: 'fv_1', status: 'PAID' }],
    });
    const summary = await t.service.reconcile(NOW);
    expect(summary).toEqual(
      expect.objectContaining({
        kind: 'reconcile',
        ok: true,
        gatewayChecked: 1,
      }),
    );
    expect(t.runs[0]).toEqual(
      expect.objectContaining({ kind: 'reconcile', ok: true }),
    );
  });

  it('flags a stored status Cashfree disagrees with', async () => {
    const errors = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const t = setup({
      recentSettled: [{ order_id: 'fv_9', status: 'FAILED' }],
      liveStatus: { fv_9: 'PAID' },
    });
    const summary = await t.service.reconcile(NOW);
    expect(summary.issues).toEqual([
      expect.objectContaining({
        code: 'gateway_status_mismatch',
        orderId: 'fv_9',
      }),
    ]);
    expect(t.runs[0]).toEqual(
      expect.objectContaining({ ok: false, issue_count: 1 }),
    );
    errors.mockRestore();
  });

  it('skips the gateway check when Cashfree is not configured', async () => {
    const t = setup({
      configured: false,
      recentSettled: [{ order_id: 'fv_9', status: 'FAILED' }],
    });
    const summary = await t.service.reconcile(NOW);
    expect(t.cashfree.fetchOrder).not.toHaveBeenCalled();
    expect(summary.gatewayChecked).toBe(0);
  });
});

describe('maintenance secret for payments jobs', () => {
  const config = (value?: string) =>
    ({ get: () => value }) as unknown as ConfigService;

  it('is 503 when no secret is configured', () => {
    expect(() =>
      assertMaintenanceSecret(config(undefined), 'x', 'Job'),
    ).toThrow(ServiceUnavailableException);
  });

  it('is 401 for a missing or wrong secret', () => {
    expect(() =>
      assertMaintenanceSecret(config('s3cret-value'), undefined, 'Job'),
    ).toThrow(UnauthorizedException);
    expect(() =>
      assertMaintenanceSecret(config('s3cret-value'), 's3cret-valuX', 'Job'),
    ).toThrow(UnauthorizedException);
    expect(() =>
      assertMaintenanceSecret(config('s3cret-value'), 'short', 'Job'),
    ).toThrow(UnauthorizedException);
  });

  it('passes with the right secret', () => {
    expect(() =>
      assertMaintenanceSecret(config('s3cret-value'), 's3cret-value', 'Job'),
    ).not.toThrow();
  });
});
