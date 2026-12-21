import { paymentDetail } from './payments.service';

describe('paymentDetail (week 7 activity log)', () => {
  it('summarises amount and purpose in rupees, marking demo orders', () => {
    expect(
      paymentDetail({
        amount_minor: 50000,
        purpose: 'wallet_topup',
        order_id: 'demo_abc',
      }),
    ).toBe('₹500.00 wallet top-up (demo)');
    expect(
      paymentDetail({
        amount_minor: 12345678,
        purpose: 'bill_fund',
        order_id: 'fv_123',
      }),
    ).toBe('₹1,23,456.78 bill payment');
    expect(
      paymentDetail({ amount_minor: 100, purpose: 'other', order_id: 'fv_1' }),
    ).toBe('₹1.00 payment');
  });
});
