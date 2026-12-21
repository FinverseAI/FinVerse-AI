import type { PrismaService } from '../prisma/prisma.service';

/**
 * Week 5 (21 Dec 2026): the per-user daily AI cost cap.
 *
 * The plan's rule is "cost cap ships before any beta invite": one heavy
 * tester must not be able to spend the shared OpenRouter credit. Each
 * user gets a daily allowance of model CALLS and TOKENS, counted per
 * India-time day in ai_usage_daily. Past either limit the metered client
 * refuses the call, and every caller falls back to the checked template
 * or the plain numbers, exactly as when the provider is down.
 *
 * A "call" is one request to the model, not one question: a question
 * can take a tool round and a correction retry, so ~3 calls each.
 *
 * The cap is soft under concurrency (two calls can both pass the check
 * at the limit); the overshoot is at most a few calls, which is fine
 * for a cost guard. Database errors fail OPEN, because a failing usage
 * table must not take the whole AI feature down.
 */
export interface AiBudgetCaps {
  /** Model calls per user per day; 0 turns the cap off. */
  callsPerDay: number;
  /** Tokens per user per day; 0 turns the cap off. */
  tokensPerDay: number;
}

export const DEFAULT_AI_BUDGET: AiBudgetCaps = {
  callsPerDay: 90,
  tokensPerDay: 200_000,
};

function cap(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

/** Read AI_DAILY_CALL_CAP and AI_DAILY_TOKEN_CAP (bad values use defaults). */
export function readAiBudgetCaps(
  get: (key: string) => string | undefined,
): AiBudgetCaps {
  return {
    callsPerDay: cap(get('AI_DAILY_CALL_CAP'), DEFAULT_AI_BUDGET.callsPerDay),
    tokensPerDay: cap(
      get('AI_DAILY_TOKEN_CAP'),
      DEFAULT_AI_BUDGET.tokensPerDay,
    ),
  };
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Today's date in India time, as a UTC-midnight Date for a DATE column. */
export function istDay(now: Date = new Date()): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()),
  );
}

export class AiBudget {
  constructor(
    private readonly prisma: Pick<PrismaService, 'aiUsageDaily'>,
    readonly caps: AiBudgetCaps,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** True while the user is under both daily limits. */
  async allows(userId: string): Promise<boolean> {
    const { callsPerDay, tokensPerDay } = this.caps;
    if (callsPerDay === 0 && tokensPerDay === 0) return true;
    try {
      const row = await this.prisma.aiUsageDaily.findUnique({
        where: { user_id_day: { user_id: userId, day: istDay(this.now()) } },
        select: { calls: true, tokens: true },
      });
      if (!row) return true;
      if (callsPerDay > 0 && row.calls >= callsPerDay) return false;
      if (tokensPerDay > 0 && row.tokens >= tokensPerDay) return false;
      return true;
    } catch {
      return true;
    }
  }

  /** Count one finished model call and the tokens it used. */
  async record(userId: string, tokens: number): Promise<void> {
    await this.bump(userId, { calls: 1, tokens: Math.max(0, tokens) });
  }

  /** Count one call refused by the cap (for the beta numbers). */
  async recordRefusal(userId: string): Promise<void> {
    await this.bump(userId, { capped: 1 });
  }

  private async bump(
    userId: string,
    by: { calls?: number; tokens?: number; capped?: number },
  ): Promise<void> {
    const day = istDay(this.now());
    try {
      await this.prisma.aiUsageDaily.upsert({
        where: { user_id_day: { user_id: userId, day } },
        create: { user_id: userId, day, ...by },
        update: Object.fromEntries(
          Object.entries(by).map(([key, value]) => [key, { increment: value }]),
        ),
      });
    } catch {
      // Fail open: a usage-table error must not break the answer.
    }
  }
}
