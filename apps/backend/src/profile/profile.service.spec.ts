import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileService } from './profile.service';

const input = {
  employment_type: 'salaried',
  monthly_income: '60000',
  fixed_expenses: '20000',
  variable_expenses: '10000',
  current_savings: '100000',
  monthly_savings_target: '10000',
  investment_experience: 'none',
  risk_tolerance: 'low',
  already_investing: false,
  emergency_fund_months: '0',
  goals: [
    {
      name: 'Home',
      target_amount: '1000000',
      target_date: '2030-01-01',
      priority: 'high',
    },
  ],
};

describe('ProfileService', () => {
  const tx = {
    $queryRaw: jest.fn(),
    userFinancialProfile: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    userGoal: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    userGoalContribution: { findMany: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn() },
  };
  const transaction = jest.fn(
    async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
  );
  const service = new ProfileService({
    ...tx,
    $transaction: transaction,
  } as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    tx.userFinancialProfile.findUnique.mockResolvedValue(null);
    tx.user.findUnique.mockResolvedValue(null);
    tx.userGoal.findMany.mockResolvedValue([]);
    tx.userGoal.updateMany.mockResolvedValue({ count: 1 });
    tx.userGoal.create.mockResolvedValue({});
    tx.userGoalContribution.findMany.mockResolvedValue([]);
  });

  it('returns an explicit incomplete state for a new user', async () => {
    await expect(service.get('new-user')).resolves.toEqual({
      profile: null,
      goals: [],
      onboarding_completed: false,
      // Server copy of the onboarding draft + preferences (items 23/83):
      // null / step 0 for a user who never started onboarding.
      onboardingData: null,
      onboardingStep: 0,
      preferences: null,
    });
    expect(tx.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'new-user' } }),
    );
  });

  it('locks the user and writes profile and goals in the same transaction, scoped to that user', async () => {
    await service.save('owner', input, true);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw).toHaveBeenCalledWith(expect.any(Array), 'owner');
    expect(tx.userFinancialProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { user_id: 'owner' },
        create: expect.objectContaining({
          user_id: 'owner',
          onboarding_completed: true,
        }),
      }),
    );
    expect(tx.userGoal.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'owner' },
    });
    expect(tx.userGoal.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ user_id: 'owner', name: 'Home' }),
    });
    expect(tx.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'owner' } }),
    );
  });

  it('does not overwrite completed onboarding', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    await expect(service.save('owner', input, true)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.userFinancialProfile.upsert).not.toHaveBeenCalled();
    expect(tx.userGoal.deleteMany).not.toHaveBeenCalled();
  });

  it('saves the display name and payday in the same transaction as the profile', async () => {
    await service.save(
      'owner',
      { ...input, display_name: ' Alex ', payday: 28 },
      true,
    );
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'owner' },
      data: { name: 'Alex' },
    });
    expect(tx.userFinancialProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ payday: 28 }),
      }),
    );
  });

  it('preserves onboarding details when the legacy financial editor omits them', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    await service.save('owner', input, false);
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.userFinancialProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          payday: undefined,
          budget_split: undefined,
        }),
      }),
    );
  });

  it('recomputes the derived amounts from the stored split when a save omits it', async () => {
    const split = {
      food: 10,
      groceries: 10,
      transport: 5,
      shopping: 5,
      bills: 10,
      rent: 30,
      health: 5,
      entertainment: 5,
      travel: 5,
      education: 5,
      investments: 5,
      others: 5,
    };
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
      budget_split: split,
    });
    // The amounts below deliberately disagree with the split: fixed
    // 20000 / variable 10000 / target 10000 on a 60000 income, while
    // the split implies fixed 24000 (rent 30% + bills 10%), target
    // 3000 (investments 5%) and variable 33000 (the rest).
    await service.save('owner', input, false);
    const update = (tx.userFinancialProfile.upsert as jest.Mock).mock
      .calls[0][0].update;
    expect(update.budget_split).toEqual(split);
    expect(update.fixed_expenses.toFixed(2)).toBe('24000.00');
    expect(update.variable_expenses.toFixed(2)).toBe('33000.00');
    expect(update.monthly_savings_target.toFixed(2)).toBe('3000.00');
  });

  it('lets a new split in the request win over the stored one', async () => {
    const stored = {
      food: 10,
      groceries: 10,
      transport: 5,
      shopping: 5,
      bills: 10,
      rent: 30,
      health: 5,
      entertainment: 5,
      travel: 5,
      education: 5,
      investments: 5,
      others: 5,
    };
    const replacement = { ...stored, rent: 20, food: 20 };
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
      budget_split: stored,
    });
    await service.save('owner', { ...input, budget_split: replacement }, false);
    const update = (tx.userFinancialProfile.upsert as jest.Mock).mock
      .calls[0][0].update;
    expect(update.budget_split).toEqual(replacement);
    // rent 20% + bills 10% of 60000.
    expect(update.fixed_expenses.toFixed(2)).toBe('18000.00');
  });

  it('requires onboarding before updates', async () => {
    await expect(service.save('owner', input, false)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(tx.userGoal.deleteMany).not.toHaveBeenCalled();
  });

  it('updates completed profiles and replaces goals atomically', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    await service.save('owner', input, false);
    expect(tx.userFinancialProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ onboarding_completed: true }),
      }),
    );
    expect(tx.userGoal.create).toHaveBeenCalledTimes(1);
  });

  it('updates goals with ids in place and only removes absent goals', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    await service.save(
      'owner',
      {
        ...input,
        goals: [
          {
            id: 'goal-1',
            name: 'Home',
            target_amount: '1000000',
            target_date: '2030-01-01',
            priority: 'high',
          },
          {
            name: 'Car',
            target_amount: '500000',
            target_date: '2029-01-01',
            priority: 'medium',
          },
        ],
      },
      false,
    );
    expect(tx.userGoal.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'owner', id: { notIn: ['goal-1'] } },
    });
    expect(tx.userGoal.updateMany).toHaveBeenCalledWith({
      where: { id: 'goal-1', user_id: 'owner' },
      data: expect.objectContaining({ name: 'Home' }),
    });
    expect(tx.userGoal.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ user_id: 'owner', name: 'Car' }),
    });
  });

  it('propagates goal insertion failures to abort the transaction', async () => {
    tx.userGoal.create.mockRejectedValueOnce(new Error('insert failed'));
    await expect(service.save('owner', input, true)).rejects.toThrow(
      'insert failed',
    );
    expect(tx.user.findUnique).not.toHaveBeenCalled();
  });

  it('refuses to delete a goal that still has contributions (B38)', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    tx.userGoal.findMany.mockResolvedValue([{ id: 'goal-1' }]);
    tx.userGoalContribution.findMany.mockResolvedValue([{ goal_id: 'goal-1' }]);
    // The incoming list omits goal-1, which would have deleted it
    // (and cascade-deleted its contributions) under the old code.
    await expect(service.save('owner', input, false)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(tx.userGoal.deleteMany).not.toHaveBeenCalled();
    expect(tx.userFinancialProfile.upsert).not.toHaveBeenCalled();
  });

  it('lets a contribution-free goal be removed by a save (B38)', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    tx.userGoal.findMany.mockResolvedValue([{ id: 'goal-1' }]);
    tx.userGoalContribution.findMany.mockResolvedValue([]);
    await service.save('owner', input, false);
    expect(tx.userGoal.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'owner' },
    });
  });

  it('returns the effective budget split and unknown fields as null (B42/B47)', async () => {
    const split = {
      food: 10,
      groceries: 10,
      transport: 5,
      shopping: 5,
      bills: 10,
      rent: 30,
      health: 5,
      entertainment: 5,
      travel: 5,
      education: 5,
      investments: 5,
      others: 5,
    };
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
      budget_split: split,
    });
    tx.user.findUnique.mockResolvedValue({
      financialProfile: {
        employment_type: null,
        monthly_income: '60000',
        other_monthly_income: null,
        fixed_expenses: '24000',
        variable_expenses: '33000',
        existing_debt_total: null,
        current_savings: null,
        monthly_savings_target: '3000',
        investment_experience: null,
        risk_tolerance: null,
        already_investing: false,
        invested_amount: null,
        emergency_fund_months: null,
        onboarding_completed: true,
        payday: null,
        budget_split: split,
      },
      goals: [],
    });
    const saved = await service.save('owner', input, false);
    // The save inherited the stored split (B42) and the response
    // carries it, so the caller can see which split produced the
    // amounts; unasked questions come back as null (B47), not as
    // invented defaults.
    expect(saved.profile).not.toBeNull();
    const returned = saved.profile!;
    expect(returned.budget_split).toEqual(split);
    expect(returned.employment_type).toBeNull();
    expect(returned.emergency_fund_months).toBeNull();
    expect(returned.current_savings).toBeNull();
  });

  it('persists bank-account fields with the server-derived masked number on save', async () => {
    await service.save(
      'owner',
      {
        ...input,
        bank_name: 'State Bank of India',
        account_number: '123456789012',
        ifsc: 'sbin0001234',
        upi_id: 'vivek@okhdfcbank',
      },
      true,
    );
    expect(tx.userFinancialProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          bank_name: 'State Bank of India',
          account_number: '123456789012',
          masked_account_number: '•••• 9012',
          ifsc: 'SBIN0001234',
          upi_id: 'vivek@okhdfcbank',
        }),
      }),
    );
  });

  it('saves display and notification preferences, mapping the 12/24h clock to clock24h', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      user_id: 'owner',
    });
    await service.savePreferences('owner', {
      density: 'compact',
      theme: 'dark',
      currencyFormat: 'compact',
      clock24h: true,
      notifications: { bills: true, alerts: false, weekly: true },
      pinnedNav: ['dashboard'],
      unknownKey: 'dropped',
    });
    expect(tx.userFinancialProfile.update).toHaveBeenCalledWith({
      where: { user_id: 'owner' },
      data: {
        preferences: {
          density: 'compact',
          theme: 'dark',
          currencyFormat: 'compact',
          clock24h: true,
          notifications: { bills: true, alerts: false, weekly: true },
          pinnedNav: ['dashboard'],
        },
      },
    });
  });

  it('refuses preference saves before onboarding completes', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue(null);
    await expect(
      service.savePreferences('owner', { density: 'compact' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.userFinancialProfile.update).not.toHaveBeenCalled();
  });
});
