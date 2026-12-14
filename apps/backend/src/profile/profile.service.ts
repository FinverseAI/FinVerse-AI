import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  validatePlanAllocations,
  validatePlanMonth,
  validateProfile,
  validateSingleGoal,
} from './profile.validation';

/** One goal in API shape: dates as YYYY-MM-DD, saved as an exact-paise string. */
function goalResponse(
  goal: {
    id: string;
    name: string;
    target_amount: Prisma.Decimal | string | number;
    target_date: Date;
    start_date: Date | null;
    priority: string;
  },
  savedCents: number,
  milestones: { milestone: number; crossed_at: Date }[],
) {
  return {
    id: goal.id,
    name: goal.name,
    target_amount: goal.target_amount.toString(),
    target_date: goal.target_date.toISOString().slice(0, 10),
    start_date: goal.start_date
      ? goal.start_date.toISOString().slice(0, 10)
      : null,
    priority: goal.priority,
    saved_amount: (savedCents / 100).toFixed(2),
    milestones: milestones.map((event) => ({
      milestone: event.milestone,
      crossed_at: event.crossed_at.toISOString(),
    })),
  };
}

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string, db: Prisma.TransactionClient = this.prisma) {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        financialProfile: true,
        goals: { orderBy: [{ created_at: 'asc' }, { id: 'asc' }] },
        onboardingProgress: true,
      },
    });
    const profile = user?.financialProfile;
    if (!profile)
      return {
        profile: null,
        goals: [],
        onboarding_completed: false,
        preferences: null,
        onboardingStep: user?.onboardingProgress?.step ?? 0,
        onboardingData: user?.onboardingProgress?.data ?? null,
      };
    const contributions = await db.userGoalContribution.findMany({
      where: { user_id: userId },
    });
    const savedByGoal = new Map<string, number>();
    for (const contribution of contributions) {
      savedByGoal.set(
        contribution.goal_id,
        (savedByGoal.get(contribution.goal_id) ?? 0) +
          Math.round(Number(contribution.amount) * 100),
      );
    }
    const emergency = {
      zero: '0',
      one_to_three: '1-3',
      three_to_six: '3-6',
      six_plus: '6+',
    };
    return {
      profile: {
        ...profile,
        employment_type:
          profile.employment_type === 'self_employed'
            ? 'self-employed'
            : profile.employment_type,
        // B47: NULL stays NULL (unknown / not asked) — it must never
        // be mapped to a default band.
        emergency_fund_months: profile.emergency_fund_months
          ? emergency[profile.emergency_fund_months]
          : null,
      },
      goals: user.goals.map((goal) => ({
        ...goal,
        target_date: goal.target_date.toISOString().slice(0, 10),
        // start_date serialises like target_date (YYYY-MM-DD); null
        // for goals created before the field existed.
        start_date: goal.start_date
          ? goal.start_date.toISOString().slice(0, 10)
          : null,
        saved_amount: ((savedByGoal.get(goal.id) ?? 0) / 100).toFixed(2),
      })),
      onboarding_completed: profile.onboarding_completed,
      preferences: profile.preferences ?? null,
      onboardingStep: user?.onboardingProgress?.step ?? 0,
      onboardingData: user?.onboardingProgress?.data ?? null,
    };
  }

  /**
   * Standalone goal create (POST /api/goals — missing-functionality
   * audit, 4 Dec 2026): before this, a goal could only be created
   * bundled inside a full PUT /api/profile goals array. Same
   * onboarding gate as a profile save — the goals page only exists
   * behind a completed profile.
   */
  async createGoal(userId: string, body: unknown) {
    const goal = validateSingleGoal(body);
    const existing = await this.prisma.userFinancialProfile.findUnique({
      where: { user_id: userId },
    });
    if (!existing?.onboarding_completed)
      throw new NotFoundException('Complete onboarding before adding a goal.');
    const created = await this.prisma.userGoal.create({
      data: { ...goal, user_id: userId },
    });
    return goalResponse(created, 0, []);
  }

  /**
   * One goal with its saved total and its recorded milestone events
   * (GET /api/goals/:id): the goal detail page reads its milestones
   * from here — "Milestone reached — 50% on <date>" is rendered from
   * these rows, never re-derived from the current percent.
   */
  async getGoal(userId: string, goalId: string) {
    const goal = await this.prisma.userGoal.findFirst({
      where: { id: goalId, user_id: userId },
    });
    if (!goal) throw new NotFoundException('This goal no longer exists.');
    const [contributions, events] = await Promise.all([
      this.prisma.userGoalContribution.findMany({
        where: { goal_id: goalId, user_id: userId },
      }),
      this.prisma.goalMilestoneEvent.findMany({
        where: { goal_id: goalId },
        orderBy: [{ crossed_at: 'asc' }, { milestone: 'asc' }],
      }),
    ]);
    const savedCents = contributions.reduce(
      (sum, contribution) =>
        sum + Math.round(Number(contribution.amount) * 100),
      0,
    );
    return goalResponse(goal, savedCents, events);
  }

  /** Monthly plan read (GET /api/planning/plan?month=YYYY-MM). */
  async getPlan(userId: string, month: string | undefined) {
    const key = validatePlanMonth(month);
    const rows = await this.prisma.monthlyPlanAllocation.findMany({
      where: { user_id: userId, month: key },
      orderBy: [{ key: 'asc' }],
    });
    return {
      month: key,
      allocations: rows.map((row) => ({
        key: row.key,
        label: row.label,
        amount: Number(row.amount),
      })),
    };
  }

  /**
   * Monthly plan save (PUT /api/planning/plan?month=YYYY-MM): the
   * whole month's allocations replace the stored ones in one
   * transaction, so a failed save never leaves half a plan behind.
   * An empty list clears the month — the next load falls back to the
   * default split.
   */
  async savePlan(userId: string, month: string | undefined, body: unknown) {
    const key = validatePlanMonth(month);
    const allocations = validatePlanAllocations(body);
    await this.prisma.$transaction(async (tx) => {
      await tx.monthlyPlanAllocation.deleteMany({
        where: { user_id: userId, month: key },
      });
      if (allocations.length) {
        await tx.monthlyPlanAllocation.createMany({
          data: allocations.map((item) => ({
            ...item,
            user_id: userId,
            month: key,
          })),
        });
      }
    });
    return this.getPlan(userId, key);
  }

  /**
   * Display/notification preferences (revamp items 23/83): stored on
   * the financial profile as JSON. Known keys are validated and unknown
   * keys are dropped, so a newer client never breaks an older server.
   * The settings page falls back to localStorage when no profile
   * exists yet; this endpoint needs a completed profile.
   */
  async savePreferences(userId: string, body: unknown) {
    const input =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const preferences: Record<string, unknown> = {};
    if (input.density === 'comfortable' || input.density === 'compact')
      preferences.density = input.density;
    if (
      input.theme === 'dark' ||
      input.theme === 'light' ||
      input.theme === 'system'
    )
      preferences.theme = input.theme;
    if (input.currencyFormat === 'full' || input.currencyFormat === 'compact')
      preferences.currencyFormat = input.currencyFormat;
    if (typeof input.clock24h === 'boolean')
      preferences.clock24h = input.clock24h;
    if (input.notifications && typeof input.notifications === 'object') {
      const notes: Record<string, boolean> = {};
      for (const [key, value] of Object.entries(
        input.notifications as Record<string, unknown>,
      )) {
        if (typeof value === 'boolean') notes[key] = value;
      }
      preferences.notifications = notes;
    }
    if (Array.isArray(input.pinnedNav)) {
      preferences.pinnedNav = input.pinnedNav.filter(
        (item): item is string => typeof item === 'string',
      );
    }
    const existing = await this.prisma.userFinancialProfile.findUnique({
      where: { user_id: userId },
    });
    if (!existing)
      throw new NotFoundException(
        'Complete onboarding before updating your profile.',
      );
    await this.prisma.userFinancialProfile.update({
      where: { user_id: userId },
      data: { preferences: preferences as never },
    });
    return this.get(userId);
  }

  /**
   * Per-step onboarding persistence (revamp item 80): step 0–4 plus
   * the step's answers so far. Saved after each wizard step; the
   * wizard resumes at the stored step. No profile validation runs
   * here — the answers are not a complete profile yet.
   */
  async saveOnboardingStep(userId: string, body: unknown) {
    const input =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const step =
      typeof input.step === 'number' && Number.isInteger(input.step)
        ? Math.max(0, Math.min(4, input.step))
        : 0;
    const data =
      input.data && typeof input.data === 'object' && !Array.isArray(input.data)
        ? input.data
        : {};
    await this.prisma.onboardingProgress.upsert({
      where: { user_id: userId },
      create: { user_id: userId, step, data: data as never },
      update: { step, data: data as never },
    });
    return { step, saved: true };
  }

  async getOnboardingStep(userId: string) {
    const progress = await this.prisma.onboardingProgress.findUnique({
      where: { user_id: userId },
    });
    return { step: progress?.step ?? 0, data: progress?.data ?? null };
  }

  async save(userId: string, body: unknown, onboarding: boolean) {
    // The budget split is the single source of truth for the derived
    // amounts (fixed expenses, variable expenses, savings target):
    // whenever a split exists, validation recomputes those amounts
    // from income × split, so the totals can never silently diverge
    // from the allocation. A save that omits the split inherits the
    // stored one, so an older editor (or any API client) cannot
    // overwrite the amounts while leaving a stale split behind.
    const incoming =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
        const existing = await tx.userFinancialProfile.findUnique({
          where: { user_id: userId },
        });
        if (onboarding && existing?.onboarding_completed)
          throw new ConflictException(
            'Onboarding is already complete. Use PUT /api/profile to make changes.',
          );
        if (!onboarding && !existing?.onboarding_completed)
          throw new NotFoundException(
            'Complete onboarding before updating your profile.',
          );
        const existingGoals = await tx.userGoal.findMany({
          where: { user_id: userId },
          select: { id: true, target_date: true },
        });
        const effectiveBody =
          incoming.budget_split === undefined && existing?.budget_split
            ? { ...incoming, budget_split: existing.budget_split }
            : body;
        const { profile, goals, displayName } = validateProfile(
          effectiveBody,
          new Map(
            existingGoals.map((goal) => [
              goal.id,
              goal.target_date?.toISOString().slice(0, 10) ?? '',
            ]),
          ),
        );
        // Goals are upserted by id so a profile save never wipes their
        // contributions: only goals absent from the incoming list are
        // removed (their contributions cascade), known goals are updated
        // in place, and new ones are created.
        const incomingIds = goals
          .map((goal) => goal.id)
          .filter((id): id is string => Boolean(id));
        // B38: never delete a goal that has contributions. The old
        // code trusted the client to echo every goal id — any client
        // that omitted ids silently wiped all contribution history.
        // A save that would drop a goal with saved contributions is
        // rejected (400) instead; remove the contributions first, or
        // keep the goal. This runs before any write, so a rejected
        // save leaves the stored profile and goals untouched.
        const doomedIds = existingGoals
          .map((goal) => goal.id)
          .filter((id) => !incomingIds.includes(id));
        if (doomedIds.length) {
          const doomedContributions = await tx.userGoalContribution.findMany({
            where: { user_id: userId, goal_id: { in: doomedIds } },
            select: { goal_id: true },
          });
          if (doomedContributions.length) {
            throw new BadRequestException(
              'One of the goals you removed still has saved contributions. Remove those contributions first, or keep the goal.',
            );
          }
        }
        if (displayName !== undefined)
          await tx.user.update({
            where: { id: userId },
            data: { name: displayName },
          });
        await tx.userFinancialProfile.upsert({
          where: { user_id: userId },
          create: { ...profile, user_id: userId, onboarding_completed: true },
          update: { ...profile, onboarding_completed: true },
        });
        await tx.userGoal.deleteMany({
          where: {
            user_id: userId,
            ...(incomingIds.length ? { id: { notIn: incomingIds } } : {}),
          },
        });
        for (const goal of goals) {
          const { id, ...data } = goal;
          if (id) {
            // Scoped to the owner: an id belonging to another user (or a
            // goal deleted elsewhere) matches nothing, so the goal is
            // recreated fresh below instead of being dropped or hijacked.
            const updated = await tx.userGoal.updateMany({
              where: { id, user_id: userId },
              data,
            });
            if (updated.count) continue;
          }
          await tx.userGoal.create({ data: { ...data, user_id: userId } });
        }
        return this.get(userId, tx);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Your profile was already saved. Reload to see the latest data.',
        );
      }
      throw error;
    }
  }

  /**
   * Account deletion (audit P0: the settings page offered it, but no
   * endpoint existed). Deleting the User row removes the profile,
   * goals, bills, transactions, holdings, watchlist, payments, ledger,
   * sessions and accounts through the schema's ON DELETE CASCADE.
   * A positive wallet balance blocks it: that money must be withdrawn
   * first, never silently discarded.
   */
  async deleteAccount(userId: string) {
    const ledger = await this.prisma.walletLedger.aggregate({
      where: { user_id: userId },
      _sum: { amount_minor: true },
    });
    const balanceMinor = ledger._sum.amount_minor ?? 0;
    if (balanceMinor > 0) {
      throw new ConflictException(
        `Your wallet still holds ₹${(balanceMinor / 100).toFixed(2)}. Withdraw it before deleting your account. Nothing was deleted.`,
      );
    }
    await this.prisma.user.delete({ where: { id: userId } });
    return { deleted: true };
  }
}
