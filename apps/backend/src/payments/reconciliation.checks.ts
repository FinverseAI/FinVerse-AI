/**
 * Week 8: the rules the daily payments reconciliation checks. Pure
 * functions over rows already loaded from the database, so every rule
 * is unit-tested without one. An issue names the order or refund by its
 * id, a code and amounts in paise; never a name or an email.
 */

export type IssueCode =
  | 'paid_without_payment'
  | 'amount_mismatch'
  | 'missing_effect'
  | 'duplicate_effect'
  | 'effect_amount_mismatch'
  | 'orphan_credit'
  | 'refund_not_reversed'
  | 'negative_balance'
  | 'gateway_status_mismatch'
  | 'stuck_pending';

export interface ReconciliationIssue {
  code: IssueCode;
  orderId?: string;
  refundId?: string;
  userRef?: string;
  expectedMinor?: number;
  actualMinor?: number;
  detail: string;
}

export interface OrderRow {
  id: string;
  order_id: string;
  user_id: string;
  amount_minor: number;
  purpose: string;
  reference_id: string | null;
  status: string;
  payments: Array<{ id: string; status: string; amount_minor: number }>;
}

export interface LedgerRow {
  user_id: string;
  kind: string;
  amount_minor: number;
  payment_id: string | null;
}

export interface ContributionRow {
  payment_id: string | null;
}

export interface BillRow {
  id: string;
  payment_status: string | null;
}

export interface RefundRow {
  refund_id: string;
  status: string;
  reversal_applied: boolean;
  payment_id: string;
}

export interface LedgerData {
  orders: OrderRow[];
  ledger: LedgerRow[];
  contributions: ContributionRow[];
  bills: BillRow[];
  refunds: RefundRow[];
  /** Ledger sum per user, computed over ALL of the user's rows. */
  balances: Array<{ user_id: string; balance_minor: number }>;
}

/**
 * A short, non-identifying reference to a user for the report: enough
 * to tell two users apart in one run, not enough to look anyone up.
 */
export function userRef(userId: string): string {
  let hash = 2166136261;
  for (let i = 0; i < userId.length; i++) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `u${(hash >>> 0).toString(36).slice(0, 6)}`;
}

/**
 * Payments with a successful refund: their effect was reversed on
 * purpose (bill unfunded, goal contribution removed).
 */
function refundedPaymentIds(refunds: RefundRow[]): Set<string> {
  return new Set(
    refunds.filter((r) => r.status === 'SUCCESS').map((r) => r.payment_id),
  );
}

export function checkLedger(data: LedgerData): ReconciliationIssue[] {
  const issues: ReconciliationIssue[] = [];
  const refunded = refundedPaymentIds(data.refunds);
  const successPaymentIds = new Set<string>();
  const topUpsByPayment = new Map<string, LedgerRow[]>();
  for (const row of data.ledger) {
    if (row.kind !== 'TOP_UP' || !row.payment_id) continue;
    const list = topUpsByPayment.get(row.payment_id) ?? [];
    list.push(row);
    topUpsByPayment.set(row.payment_id, list);
  }
  const contributionsByPayment = new Map<string, ContributionRow[]>();
  for (const row of data.contributions) {
    if (!row.payment_id) continue;
    const list = contributionsByPayment.get(row.payment_id) ?? [];
    list.push(row);
    contributionsByPayment.set(row.payment_id, list);
  }
  const bills = new Map(data.bills.map((b) => [b.id, b]));

  for (const order of data.orders) {
    if (order.status !== 'PAID') continue;
    const success = order.payments.filter((p) => p.status === 'SUCCESS');
    for (const payment of success) successPaymentIds.add(payment.id);
    const payment = success[0];
    if (!payment) {
      issues.push({
        code: 'paid_without_payment',
        orderId: order.order_id,
        detail: 'Order is PAID but has no successful payment recorded.',
      });
      continue;
    }
    if (payment.amount_minor !== order.amount_minor) {
      issues.push({
        code: 'amount_mismatch',
        orderId: order.order_id,
        expectedMinor: order.amount_minor,
        actualMinor: payment.amount_minor,
        detail: 'Payment amount differs from the order amount.',
      });
    }
    if (order.purpose === 'wallet_topup') {
      const credits = topUpsByPayment.get(payment.id) ?? [];
      if (credits.length === 0) {
        issues.push({
          code: 'missing_effect',
          orderId: order.order_id,
          expectedMinor: payment.amount_minor,
          detail: 'Paid top-up was never credited to the wallet.',
        });
      } else if (credits.length > 1) {
        issues.push({
          code: 'duplicate_effect',
          orderId: order.order_id,
          detail: `Paid top-up was credited ${credits.length} times.`,
        });
      } else if (credits[0]?.amount_minor !== payment.amount_minor) {
        issues.push({
          code: 'effect_amount_mismatch',
          orderId: order.order_id,
          expectedMinor: payment.amount_minor,
          actualMinor: credits[0]?.amount_minor,
          detail: 'Wallet credit differs from the payment amount.',
        });
      }
    }
    if (order.purpose === 'goal_contribution' && order.reference_id) {
      const funded = contributionsByPayment.get(payment.id) ?? [];
      if (funded.length === 0 && !refunded.has(payment.id)) {
        issues.push({
          code: 'missing_effect',
          orderId: order.order_id,
          detail: 'Paid goal contribution was never added to the goal.',
        });
      } else if (funded.length > 1) {
        issues.push({
          code: 'duplicate_effect',
          orderId: order.order_id,
          detail: `Paid goal contribution was added ${funded.length} times.`,
        });
      }
    }
    if (order.purpose === 'bill_fund' && order.reference_id) {
      const bill = bills.get(order.reference_id);
      if (
        bill &&
        bill.payment_status !== 'FUNDED' &&
        !refunded.has(payment.id)
      ) {
        issues.push({
          code: 'missing_effect',
          orderId: order.order_id,
          detail: 'Paid bill funding did not mark the bill FUNDED.',
        });
      }
    }
  }

  for (const [paymentId, credits] of topUpsByPayment) {
    if (!successPaymentIds.has(paymentId)) {
      issues.push({
        code: 'orphan_credit',
        userRef: userRef(credits[0]?.user_id ?? ''),
        actualMinor: credits.reduce((sum, c) => sum + c.amount_minor, 0),
        detail: 'Wallet credit without a successful payment of a paid order.',
      });
    }
  }

  for (const refund of data.refunds) {
    if (refund.status === 'SUCCESS' && !refund.reversal_applied) {
      issues.push({
        code: 'refund_not_reversed',
        refundId: refund.refund_id,
        detail: 'Successful refund whose ledger reversal was never applied.',
      });
    }
  }

  for (const row of data.balances) {
    if (row.balance_minor < 0) {
      issues.push({
        code: 'negative_balance',
        userRef: userRef(row.user_id),
        actualMinor: row.balance_minor,
        detail: 'Wallet ledger sums to a negative balance.',
      });
    }
  }
  return issues;
}

/**
 * The gateway side: a stored final status must agree with Cashfree's.
 * Stored PENDING/ACTIVE orders are the sweeper's job, not an issue here.
 */
export function checkGatewayStatus(
  orderId: string,
  stored: string,
  live: string,
): ReconciliationIssue | null {
  if (stored === 'PENDING' || stored === 'ACTIVE') return null;
  const agrees =
    (stored === 'PAID' && live === 'PAID') ||
    (stored === 'EXPIRED' && (live === 'EXPIRED' || live === 'TERMINATED')) ||
    (stored === 'FAILED' && live !== 'PAID');
  if (agrees) return null;
  return {
    code: 'gateway_status_mismatch',
    orderId,
    detail: `Stored ${stored}, Cashfree reports ${live}.`,
  };
}
