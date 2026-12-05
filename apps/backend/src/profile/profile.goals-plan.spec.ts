import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileService } from './profile.service';
import {
  validatePlanAllocations,
  validateProfile,
  validateSingleGoal,
} from './profile.validation';

/**
 * Standalone goal create (POST /api/goals), goal detail with
 * milestones (GET /api/goals/:id) and monthly plan persistence
 * (GET/PUT /api/planning/plan) — missing-functionality audit, 4 Dec
 * 2026. Service-level tests with a mocked Prisma client, mirroring
 * profile.service.spec.ts.
 */
describe('ProfileService goals and monthly plan', () => {
  const prisma = {
    userFinancialProfile: { findUnique: jest.fn() },
    userGoal: { findFirst: jest.fn(), create: jest.fn() },
    userGoalContribution: { findMany: jest.fn() },
    goalMilestoneEvent: { findMany: jest.fn() },
    monthlyPlanAllocation: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    // Runs the callback against this same mock, so both writes in a
    // service transaction hit the mocked delegates.
    $transaction: jest.fn((fn: (tx: unknown) => unknown): unknown =>
      fn(prisma),
    ),
  };
  const service = new ProfileService(prisma as unknown as PrismaService);
  const todayIst = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const storedGoal = {
    id: 'goal-1',
    user_id: 'owner',
    name: 'Emergency fund',
    target_amount: new Prisma.Decimal('100000.00'),
    target_date: new Date('2027-12-31T00:00:00Z'),
    start_date: new Date('2026-12-01T00:00:00Z'),
    priority: 'high',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    prisma.userGoal.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 'goal-1', ...data }),
    );
    prisma.userGoal.findFirst.mockResolvedValue(storedGoal);
    prisma.userGoalContribution.findMany.mockResolvedValue([]);
    prisma.goalMilestoneEvent.findMany.mockResolvedValue([]);
    prisma.monthlyPlanAllocation.findMany.mockResolvedValue([]);
    prisma.monthlyPlanAllocation.deleteMany.mockResolvedValue({ count: 0 });
    prisma.monthlyPlanAllocation.createMany.mockResolvedValue({ count: 0 });
  });

  it('creates a goal with an explicit start date and priority', async () => {
    const created = await service.createGoal('owner', {
      name: ' Emergency fund ',
      target_amount: '100000',
      target_date: '2027-12-31',
      priority: 'high',
      start_date: '2026-12-01',
    });
    expect(prisma.userGoal.create).toHaveBeenCalledWith({
      data: {
        name: 'Emergency fund',
        target_amount: new Prisma.Decimal('100000'),
        target_date: new Date('2027-12-31T00:00:00Z'),
        priority: 'high',
        start_date: new Date('2026-12-01T00:00:00Z'),
        user_id: 'owner',
      },
    });
    expect(created).toEqual({
      id: 'goal-1',
      name: 'Emergency fund',
      target_amount: '100000',
      target_date: '2027-12-31',
      start_date: '2026-12-01',
      priority: 'high',
      saved_amount: '0.00',
      milestones: [],
    });
  });

  it('defaults the start date to today and the priority to medium', async () => {
    await service.createGoal('owner', {
      name: 'Goa trip',
      target_amount: '60000',
      target_date: '2027-06-30',
    });
    expect(prisma.userGoal.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        priority: 'medium',
        start_date: new Date(`${todayIst}T00:00:00.000Z`),
      }),
    });
  });

  it('refuses a standalone goal before onboarding completes', async () => {
    prisma.userFinancialProfile.findUnique.mockResolvedValue(null);
    await expect(
      service.createGoal('owner', {
        name: 'Goa trip',
        target_amount: '60000',
        target_date: '2027-06-30',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.userGoal.create).not.toHaveBeenCalled();
  });

  it('rejects an invalid standalone goal before any write', async () => {
    await expect(
      service.createGoal('owner', {
        name: 'Goa trip',
        target_amount: '60000',
        target_date: '2020-01-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.userGoal.create).not.toHaveBeenCalled();
  });

  it('returns one goal with its saved total and recorded milestones', async () => {
    prisma.userGoalContribution.findMany.mockResolvedValue([
      { amount: new Prisma.Decimal('40000.00') },
      { amount: new Prisma.Decimal('10000.00') },
    ]);
    prisma.goalMilestoneEvent.findMany.mockResolvedValue([
      { milestone: 25, crossed_at: new Date('2026-11-17T10:00:00Z') },
      { milestone: 50, crossed_at: new Date('2026-12-02T10:00:00Z') },
    ]);
    const goal = await service.getGoal('owner', 'goal-1');
    expect(goal.saved_amount).toBe('50000.00');
    expect(goal.start_date).toBe('2026-12-01');
    expect(goal.milestones).toEqual([
      { milestone: 25, crossed_at: '2026-11-17T10:00:00.000Z' },
      { milestone: 50, crossed_at: '2026-12-02T10:00:00.000Z' },
    ]);
    expect(prisma.userGoal.findFirst).toHaveBeenCalledWith({
      where: { id: 'goal-1', user_id: 'owner' },
    });
  });

  it('reports a missing goal on detail', async () => {
    prisma.userGoal.findFirst.mockResolvedValue(null);
    await expect(service.getGoal('owner', 'gone')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('reads a saved monthly plan', async () => {
    prisma.monthlyPlanAllocation.findMany.mockResolvedValue([
      {
        key: 'emergency',
        label: 'Emergency fund',
        amount: new Prisma.Decimal('10000.00'),
      },
      {
        key: 'goal',
        label: 'Goa trip (goal)',
        amount: new Prisma.Decimal('12000.00'),
      },
    ]);
    await expect(service.getPlan('owner', '2026-12')).resolves.toEqual({
      month: '2026-12',
      allocations: [
        { key: 'emergency', label: 'Emergency fund', amount: 10000 },
        { key: 'goal', label: 'Goa trip (goal)', amount: 12000 },
      ],
    });
    expect(prisma.monthlyPlanAllocation.findMany).toHaveBeenCalledWith({
      where: { user_id: 'owner', month: '2026-12' },
      orderBy: [{ key: 'asc' }],
    });
  });

  it('replaces a month plan in one transaction and returns it', async () => {
    prisma.monthlyPlanAllocation.findMany.mockResolvedValue([
      {
        key: 'emergency',
        label: 'Emergency fund',
        amount: new Prisma.Decimal('10000.00'),
      },
    ]);
    const saved = await service.savePlan('owner', '2026-12', {
      allocations: [
        { key: 'emergency', label: 'Emergency fund', amount: 10000 },
      ],
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.monthlyPlanAllocation.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'owner', month: '2026-12' },
    });
    expect(prisma.monthlyPlanAllocation.createMany).toHaveBeenCalledWith({
      data: [
        {
          key: 'emergency',
          label: 'Emergency fund',
          amount: new Prisma.Decimal('10000.00'),
          user_id: 'owner',
          month: '2026-12',
        },
      ],
    });
    expect(saved.month).toBe('2026-12');
    expect(saved.allocations).toEqual([
      { key: 'emergency', label: 'Emergency fund', amount: 10000 },
    ]);
  });

  it('clears a month plan on an empty save', async () => {
    await service.savePlan('owner', '2026-12', { allocations: [] });
    expect(prisma.monthlyPlanAllocation.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.monthlyPlanAllocation.createMany).not.toHaveBeenCalled();
  });

  it('rejects a bad month and a bad allocation list', async () => {
    await expect(service.getPlan('owner', '2026-13')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.savePlan('owner', '2026-12', { allocations: 'nope' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.savePlan('owner', '2026-12', {
        allocations: [
          { key: 'emergency', label: 'Emergency fund', amount: 10000 },
          { key: 'emergency', label: 'Emergency fund', amount: 5000 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.monthlyPlanAllocation.deleteMany).not.toHaveBeenCalled();
  });
});

describe('standalone goal and plan validation', () => {
  it('rejects unknown fields, a past target date and a start after the target', () => {
    const errorsOf = (body: unknown) => {
      try {
        validateSingleGoal(body);
      } catch (error) {
        return (error as BadRequestException).getResponse() as {
          errors: Record<string, string>;
        };
      }
      throw new Error('expected validateSingleGoal to throw');
    };
    expect(
      errorsOf({
        name: 'Goa',
        target_amount: '100',
        target_date: '2027-01-01',
        user_id: 'someone-else',
      }).errors.user_id,
    ).toBe('This field is not accepted.');
    expect(
      errorsOf({
        name: 'Goa',
        target_amount: '100',
        target_date: '2020-01-01',
      }).errors.target_date,
    ).toMatch(/future/);
    expect(
      errorsOf({
        name: 'Goa',
        target_amount: '100',
        target_date: '2027-01-01',
        start_date: '2027-02-01',
      }).errors.start_date,
    ).toMatch(/no later than today/);
  });

  it('rejects a start date after the target date on an existing goal', () => {
    // A start after the target is only reachable for an existing goal
    // whose (past) target date is kept: a new goal's target must be
    // in the future, so any start after it is also in the future and
    // the "no later than today" error fires first.
    const errorsOf = (body: unknown) => {
      try {
        validateProfile(body, new Map([['goal-1', '2026-01-01']]));
      } catch (error) {
        return (error as BadRequestException).getResponse() as {
          errors: Record<string, string>;
        };
      }
      throw new Error('expected validateProfile to throw');
    };
    expect(
      errorsOf({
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
            id: 'goal-1',
            name: 'Goa',
            target_amount: '100',
            target_date: '2026-01-01',
            priority: 'low',
            start_date: '2026-02-01',
          },
        ],
      }).errors['goals.0.start_date'],
    ).toMatch(/no later than the target date/);
  });

  it('rejects a non-list plan and an amount with three decimals', () => {
    expect(() => validatePlanAllocations({})).toThrow(BadRequestException);
    expect(() =>
      validatePlanAllocations({
        allocations: [{ key: 'goal', label: 'Goal', amount: 10.005 }],
      }),
    ).toThrow(BadRequestException);
    expect(
      validatePlanAllocations({
        allocations: [{ key: 'goal', label: 'Goal', amount: 10.5 }],
      }),
    ).toEqual([
      {
        key: 'goal',
        label: 'Goal',
        amount: new Prisma.Decimal('10.50'),
      },
    ]);
  });
});
