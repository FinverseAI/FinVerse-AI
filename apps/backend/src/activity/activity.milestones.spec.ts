import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ActivityService } from './activity.service';

/**
 * Goal milestones (missing-functionality audit, 4 Dec 2026): when a
 * goal contribution pushes progress across a 25/50/75% tick, the
 * backend records a GoalMilestoneEvent — in the same transaction as
 * the contribution, only for newly-crossed ticks. Service-level
 * tests with a mocked Prisma client.
 */
describe('ActivityService goal milestones', () => {
  const prisma = {
    userGoal: { findFirst: jest.fn() },
    userGoalContribution: { findMany: jest.fn(), create: jest.fn() },
    goalMilestoneEvent: { createMany: jest.fn() },
    idempotencyKey: {
      findFirst: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    // Runs the callback against this same mock, so the reads and
    // writes inside the contribution transaction hit the mocked
    // delegates.
    $transaction: jest.fn((fn: (tx: unknown) => unknown): unknown =>
      fn(prisma),
    ),
  };
  const service = new ActivityService(prisma as unknown as PrismaService);
  const storedGoal = {
    id: 'goal-1',
    user_id: 'owner',
    name: 'Emergency fund',
    target_amount: '100000.00',
    target_date: new Date('2027-12-31T00:00:00Z'),
    priority: 'high',
  };
  const storedContribution = {
    id: 'contribution-1',
    goal_id: 'goal-1',
    user_id: 'owner',
    amount: '15000.00',
    date: new Date('2026-11-17T00:00:00Z'),
    note: null,
  };

  function priorContributions(amounts: string[]) {
    return amounts.map((amount, index) => ({
      id: `prior-${index}`,
      goal_id: 'goal-1',
      user_id: 'owner',
      amount,
      date: new Date('2026-11-01T00:00:00Z'),
      note: null,
    }));
  }

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.userGoal.findFirst.mockResolvedValue(storedGoal);
    prisma.userGoalContribution.findMany.mockResolvedValue([]);
    prisma.userGoalContribution.create.mockResolvedValue(storedContribution);
    prisma.goalMilestoneEvent.createMany.mockResolvedValue({ count: 1 });
    prisma.idempotencyKey.findFirst.mockResolvedValue(null);
    prisma.idempotencyKey.create.mockResolvedValue({});
  });

  it('records exactly one event when a contribution crosses 50%', async () => {
    // ₹40,000 saved (40%) + ₹15,000 = ₹55,000 (55%): only the 50%
    // tick is newly crossed.
    prisma.userGoalContribution.findMany.mockResolvedValue(
      priorContributions(['40000.00']),
    );
    const result = await service.addGoalContribution('owner', 'goal-1', {
      amount: 15000,
      date: '2026-11-17',
    });
    expect(result.milestonesCrossed).toEqual([50]);
    expect(prisma.goalMilestoneEvent.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.goalMilestoneEvent.createMany).toHaveBeenCalledWith({
      data: [{ goal_id: 'goal-1', milestone: 50 }],
      skipDuplicates: true,
    });
  });

  it('records every newly-crossed tick when one contribution jumps several', async () => {
    // ₹20,000 (20%) + ₹60,000 = ₹80,000 (80%): 25, 50 and 75 all
    // cross in this one contribution.
    prisma.userGoalContribution.findMany.mockResolvedValue(
      priorContributions(['20000.00']),
    );
    const result = await service.addGoalContribution('owner', 'goal-1', {
      amount: 60000,
      date: '2026-11-17',
    });
    expect(result.milestonesCrossed).toEqual([25, 50, 75]);
    expect(prisma.goalMilestoneEvent.createMany).toHaveBeenCalledWith({
      data: [
        { goal_id: 'goal-1', milestone: 25 },
        { goal_id: 'goal-1', milestone: 50 },
        { goal_id: 'goal-1', milestone: 75 },
      ],
      skipDuplicates: true,
    });
  });

  it('records nothing new when a second contribution passes the same tick', async () => {
    // ₹60,000 saved (60%) + ₹5,000 = ₹65,000 (65%): the 50% tick
    // was already crossed before this contribution.
    prisma.userGoalContribution.findMany.mockResolvedValue(
      priorContributions(['60000.00']),
    );
    const result = await service.addGoalContribution('owner', 'goal-1', {
      amount: 5000,
      date: '2026-11-17',
    });
    expect(result.milestonesCrossed).toEqual([]);
    expect(prisma.goalMilestoneEvent.createMany).not.toHaveBeenCalled();
  });

  it('records nothing when no tick is crossed', async () => {
    prisma.userGoalContribution.findMany.mockResolvedValue(
      priorContributions(['10000.00']),
    );
    const result = await service.addGoalContribution('owner', 'goal-1', {
      amount: 5000,
      date: '2026-11-17',
    });
    expect(result.milestonesCrossed).toEqual([]);
    expect(prisma.goalMilestoneEvent.createMany).not.toHaveBeenCalled();
  });

  it('records nothing for a goal that does not belong to the owner', async () => {
    prisma.userGoal.findFirst.mockResolvedValue(null);
    await expect(
      service.addGoalContribution('owner', 'other-users-goal', {
        amount: 50000,
        date: '2026-11-17',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.userGoalContribution.create).not.toHaveBeenCalled();
    expect(prisma.goalMilestoneEvent.createMany).not.toHaveBeenCalled();
  });
});
