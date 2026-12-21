import {
  checkGatewayStatus,
  checkLedger,
  type LedgerData,
  type OrderRow,
  userRef,
} from './reconciliation.checks';

function order(overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id: 'o1',
    order_id: 'fv_1',
    user_id: 'user-1',
    amount_minor: 50000,
    purpose: 'wallet_topup',
    reference_id: null,
    status: 'PAID',
    payments: [{ id: 'p1', status: 'SUCCESS', amount_minor: 50000 }],
    ...overrides,
  };
}

function data(overrides: Partial<LedgerData> = {}): LedgerData {
  return {
    orders: [order()],
    ledger: [
      {
        user_id: 'user-1',
        kind: 'TOP_UP',
        amount_minor: 50000,
        payment_id: 'p1',
      },
    ],
    contributions: [],
    bills: [],
    refunds: [],
    balances: [{ user_id: 'user-1', balance_minor: 50000 }],
    ...overrides,
  };
}

const codes = (d: LedgerData) => checkLedger(d).map((i) => i.code);

describe('payments reconciliation rules (week 8)', () => {
  it('a paid, credited top-up is clean', () => {
    expect(checkLedger(data())).toEqual([]);
  });

  it('flags a paid order with no successful payment', () => {
    expect(
      codes(data({ orders: [order({ payments: [] })], ledger: [] })),
    ).toEqual(['paid_without_payment']);
  });

  it('flags a payment amount that differs from the order', () => {
    const d = data({
      orders: [
        order({
          payments: [{ id: 'p1', status: 'SUCCESS', amount_minor: 40000 }],
        }),
      ],
      ledger: [
        {
          user_id: 'user-1',
          kind: 'TOP_UP',
          amount_minor: 40000,
          payment_id: 'p1',
        },
      ],
    });
    expect(checkLedger(d)).toEqual([
      expect.objectContaining({
        code: 'amount_mismatch',
        orderId: 'fv_1',
        expectedMinor: 50000,
        actualMinor: 40000,
      }),
    ]);
  });

  it('flags a top-up never credited, credited twice, or for the wrong amount', () => {
    expect(codes(data({ ledger: [] }))).toEqual(['missing_effect']);
    const credit = {
      user_id: 'user-1',
      kind: 'TOP_UP',
      amount_minor: 50000,
      payment_id: 'p1',
    };
    expect(codes(data({ ledger: [credit, credit] }))).toEqual([
      'duplicate_effect',
    ]);
    expect(codes(data({ ledger: [{ ...credit, amount_minor: 5000 }] }))).toEqual(
      ['effect_amount_mismatch'],
    );
  });

  it('flags a goal contribution missing or doubled, unless refunded', () => {
    const goal = order({ purpose: 'goal_contribution', reference_id: 'g1' });
    expect(codes(data({ orders: [goal], ledger: [], balances: [] }))).toEqual([
      'missing_effect',
    ]);
    expect(
      codes(
        data({
          orders: [goal],
          ledger: [],
          balances: [],
          contributions: [{ payment_id: 'p1' }, { payment_id: 'p1' }],
        }),
      ),
    ).toEqual(['duplicate_effect']);
    // A refund removes the contribution on purpose.
    expect(
      codes(
        data({
          orders: [goal],
          ledger: [],
          balances: [],
          refunds: [
            {
              refund_id: 'r1',
              status: 'SUCCESS',
              reversal_applied: true,
              payment_id: 'p1',
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it('flags a paid bill that is not FUNDED, unless refunded', () => {
    const bill = order({ purpose: 'bill_fund', reference_id: 'b1' });
    const base = { orders: [bill], ledger: [], balances: [] };
    expect(
      codes(data({ ...base, bills: [{ id: 'b1', payment_status: 'FUNDED' }] })),
    ).toEqual([]);
    expect(
      codes(
        data({ ...base, bills: [{ id: 'b1', payment_status: 'UNFUNDED' }] }),
      ),
    ).toEqual(['missing_effect']);
  });

  it('flags a wallet credit without a successful payment', () => {
    expect(
      codes(
        data({
          orders: [],
          ledger: [
            {
              user_id: 'user-1',
              kind: 'TOP_UP',
              amount_minor: 900,
              payment_id: 'p-unknown',
            },
          ],
        }),
      ),
    ).toEqual(['orphan_credit']);
  });

  it('flags a successful refund that was never reversed', () => {
    expect(
      codes(
        data({
          refunds: [
            {
              refund_id: 'r1',
              status: 'SUCCESS',
              reversal_applied: false,
              payment_id: 'p1',
            },
          ],
        }),
      ),
    ).toEqual(['refund_not_reversed']);
  });

  it('flags a negative wallet balance without naming the user', () => {
    const issues = checkLedger(
      data({ balances: [{ user_id: 'user-1', balance_minor: -100 }] }),
    );
    expect(issues).toEqual([
      expect.objectContaining({ code: 'negative_balance', actualMinor: -100 }),
    ]);
    expect(JSON.stringify(issues)).not.toContain('user-1');
    expect(issues[0]?.userRef).toBe(userRef('user-1'));
  });

  it('compares final statuses with Cashfree and ignores open orders', () => {
    expect(checkGatewayStatus('fv_1', 'PAID', 'PAID')).toBeNull();
    expect(checkGatewayStatus('fv_1', 'EXPIRED', 'TERMINATED')).toBeNull();
    expect(checkGatewayStatus('fv_1', 'FAILED', 'ACTIVE')).toBeNull();
    expect(checkGatewayStatus('fv_1', 'ACTIVE', 'PAID')).toBeNull();
    expect(checkGatewayStatus('fv_1', 'FAILED', 'PAID')).toEqual(
      expect.objectContaining({ code: 'gateway_status_mismatch' }),
    );
    expect(checkGatewayStatus('fv_1', 'PAID', 'ACTIVE')).toEqual(
      expect.objectContaining({ code: 'gateway_status_mismatch' }),
    );
  });
});
