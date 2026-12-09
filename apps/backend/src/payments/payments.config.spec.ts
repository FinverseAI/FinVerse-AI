import { PaymentsService } from './payments.service';
import type { CashfreeClient, CashfreePlan } from './cashfree.client';

/**
 * paymentConfig() — the public payment configuration (Phase B price
 * wiring). The Pro price reaches the UI only through a live fetch of
 * the Cashfree Plan: FinVerse Pro is ₹99/month (decided by Vivek,
 * 5 Dec 2026) and the plan holds that ₹99. These tests pin the three
 * honest states — configured with a live plan (₹99 → 9900 paise),
 * configured but unreachable (price null, never guessed), and
 * unconfigured (no plan at all).
 */
describe('PaymentsService.paymentConfig', () => {
  const proPlan: CashfreePlan = {
    planId: 'finverse_pro_monthly',
    planName: 'FinVerse Pro',
    planType: 'PERIODIC',
    currency: 'INR',
    recurringAmountMinor: 9900,
    intervalType: 'MONTH',
    intervals: 1,
    status: 'ACTIVE',
  };

  const buildService = (cashfree: Partial<CashfreeClient>) =>
    new PaymentsService(
      {} as never,
      cashfree as CashfreeClient,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { get: () => undefined } as never,
    );

  it('returns the live plan price when a Pro plan is configured', async () => {
    const service = buildService({
      configured: true,
      environment: 'production',
      proConfigured: true,
      proPlanId: 'finverse_pro_monthly',
      payoutsConfigured: false,
      fetchPlan: jest.fn().mockResolvedValue(proPlan),
    });
    const config = await service.paymentConfig();
    expect(config.configured).toBe(true);
    expect(config.environment).toBe('production');
    expect(config.proConfigured).toBe(true);
    expect(config.proPlan).toEqual(proPlan);
    // The UI formats this as ₹99/month — the 9900 comes from the
    // Cashfree plan's recurring amount, never from this code.
    expect(config.proPlan?.recurringAmountMinor).toBe(9900);
    expect(config.proPlan?.intervalType).toBe('MONTH');
    // Mock (demo) gateway stays off unless explicitly enabled.
    expect(config.mockPaymentsEnabled).toBe(false);
    expect(config.demoProPlan).toBeNull();
  });

  it('returns a null plan — never a guessed price — when the plan cannot be fetched', async () => {
    const service = buildService({
      configured: true,
      environment: 'production',
      proConfigured: true,
      proPlanId: 'finverse_pro_monthly',
      payoutsConfigured: false,
      fetchPlan: jest.fn().mockRejectedValue(new Error('Cashfree is down')),
    });
    const config = await service.paymentConfig();
    expect(config.proConfigured).toBe(true);
    expect(config.proPlan).toBeNull();
  });

  it('returns no plan and never calls Cashfree when Pro is unconfigured', async () => {
    const fetchPlan = jest.fn();
    const service = buildService({
      configured: true,
      environment: 'production',
      proConfigured: false,
      proPlanId: undefined,
      payoutsConfigured: false,
      fetchPlan,
    });
    const config = await service.paymentConfig();
    expect(config.proConfigured).toBe(false);
    expect(config.proPlan).toBeNull();
    expect(fetchPlan).not.toHaveBeenCalled();
  });
});
