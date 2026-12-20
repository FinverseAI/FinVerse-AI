import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ActivityService } from '../activity/activity.service';
import { resolveAiConfig, type AiConfig } from '../ai/ai.config';
import { GuardrailService } from '../ai/ai.guardrail.service';
import {
  LLM_CLIENT,
  type ChatMessage,
  type LlmClient,
} from '../ai/ai.provider';
import { AiService } from '../ai/ai.service';
import { AiTools, istDateKey } from '../ai/ai.tools';
import { parseStructuredJson } from '../ai/ai.validation';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileService } from '../profile/profile.service';
import {
  buildCandidates,
  type Candidate,
  type RuleBudget,
  type RuleInput,
} from './companion.rules';

/** How long the model may take to rewrite one day's updates. */
export const POLISH_TIMEOUT_MS = 15_000;
/** Updates older than this drop out of the feed. */
export const FEED_DAYS = 30;
export const FEED_LIMIT = 50;
export const MAX_MEMORIES = 50;
/** Turns of conversation sent to the model as context. */
export const HISTORY_TURNS = 12;
export const HISTORY_LIMIT = 60;
/** Transactions older than this cannot affect any rule. */
const RULE_LOOKBACK_DAYS = 130;

const PolishSchema = z.object({
  updates: z.array(
    z.object({
      key: z.string(),
      title: z.string().min(1).max(120),
      body: z.string().min(1).max(600),
    }),
  ),
});

const MemorySchema = z.object({
  fact: z
    .string()
    .trim()
    .min(3, 'A memory needs at least 3 characters.')
    .max(200, 'A memory can be at most 200 characters.'),
});

const ChatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Type a message first.')
    .max(1000, 'Messages can be at most 1000 characters.'),
});

export const POLISH_PROMPT = `You are FinVerse's money companion for young people in India.
Rewrite each update below in a warm, brief, encouraging voice.
Rules:
- Use ONLY the numbers in that update's "facts", written as given: rupees as ₹ with Indian digit grouping, percentages as given.
- Do not add dates, new numbers, predictions, or advice to buy or sell any stock.
- Keep the meaning. Title at most 60 characters; body at most 2 short sentences.
Reply with JSON only: {"updates":[{"key":"<same key>","title":"...","body":"..."}]}, one entry per input key.`;

export const COMPANION_CHAT_PROMPT = `Companion mode: you are the user's FinVerse money companion, an ongoing conversation, not a one-off answer. Be warm and brief, and refer back to what the user told you when it helps.
Every number you state must come from a tool call in THIS turn. To restate a figure from a memory or an earlier message, call the matching tool to check it first.`;

export interface CompanionUpdateView {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  source: 'model' | 'template';
  createdAt: string;
  read: boolean;
}

/**
 * The AI companion (16 Dec 2026): proactive updates, an ongoing
 * conversation and user-approved memories.
 *
 * Updates are built once per user per IST day — by the scheduled job
 * (runDaily) or, when no job ran, on the user's first visit of the
 * day (ensureToday). The rules in companion.rules.ts compute every
 * figure; the companion model (Nemotron by default) only rewrites the
 * wording, and each rewrite must pass the guardrail against that
 * update's facts or the code-built template is stored instead.
 */
@Injectable()
export class CompanionService {
  private readonly logger = new Logger(CompanionService.name);
  private readonly config: AiConfig;
  /** One generation per user at a time (feed and bell load together). */
  private readonly running = new Map<string, Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    configService: ConfigService,
    @Inject(LLM_CLIENT) private readonly client: LlmClient,
    private readonly guardrail: GuardrailService,
    private readonly tools: AiTools,
    private readonly activity: ActivityService,
    private readonly profile: ProfileService,
    private readonly ai: AiService,
  ) {
    this.config = resolveAiConfig((key) => configService.get<string>(key));
  }

  // ---------------------------------------------------------------- updates

  async updates(userId: string, now = new Date()) {
    await this.ensureToday(userId, now);
    const since = new Date(now.getTime() - FEED_DAYS * 86_400_000);
    const rows = await this.prisma.companionUpdate.findMany({
      where: {
        user_id: userId,
        dismissed_at: null,
        created_at: { gte: since },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
      take: FEED_LIMIT,
    });
    const updates: CompanionUpdateView[] = rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      link: row.link,
      source: row.source === 'model' ? 'model' : 'template',
      createdAt: row.created_at.toISOString(),
      read: row.read_at !== null,
    }));
    return { updates, unread: updates.filter((u) => !u.read).length };
  }

  async markRead(userId: string, id: string) {
    const { count } = await this.prisma.companionUpdate.updateMany({
      where: { id, user_id: userId, read_at: null },
      data: { read_at: new Date() },
    });
    if (count === 0) await this.assertUpdateExists(userId, id);
    return { read: true };
  }

  async markAllRead(userId: string) {
    const { count } = await this.prisma.companionUpdate.updateMany({
      where: { user_id: userId, read_at: null },
      data: { read_at: new Date() },
    });
    return { read: count };
  }

  async dismiss(userId: string, id: string) {
    const { count } = await this.prisma.companionUpdate.updateMany({
      where: { id, user_id: userId },
      data: { dismissed_at: new Date() },
    });
    if (count === 0)
      throw new NotFoundException('This update no longer exists.');
    return { dismissed: true };
  }

  private async assertUpdateExists(userId: string, id: string) {
    const found = await this.prisma.companionUpdate.findFirst({
      where: { id, user_id: userId },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('This update no longer exists.');
  }

  /** Build today's updates unless today's run already happened. */
  async ensureToday(userId: string, now = new Date()): Promise<void> {
    const today = istDateKey(now);
    const pending = this.running.get(userId);
    if (pending) return pending;
    const run = (async () => {
      const done = await this.prisma.companionRun.findUnique({
        where: { user_id_day: { user_id: userId, day: new Date(today) } },
        select: { id: true },
      });
      if (done) return;
      await this.generate(userId, today, now);
    })().finally(() => this.running.delete(userId));
    this.running.set(userId, run);
    return run;
  }

  /**
   * One day's run for one user. Duplicates are impossible: each event
   * has a unique dedupe key per user, inserts skip existing keys, and
   * the run marker itself is unique per user and day.
   */
  async generate(userId: string, today: string, now = new Date()) {
    const input = await this.ruleInput(userId, today, now);
    const candidates = buildCandidates(input);
    const existing = new Set(
      (
        await this.prisma.companionUpdate.findMany({
          where: {
            user_id: userId,
            dedupe_key: { in: candidates.map((c) => c.dedupeKey) },
          },
          select: { dedupe_key: true },
        })
      ).map((row) => row.dedupe_key),
    );
    const fresh = candidates.filter((c) => !existing.has(c.dedupeKey));
    const polished = await this.polish(userId, fresh);
    if (fresh.length > 0) {
      await this.prisma.companionUpdate.createMany({
        data: fresh.map((candidate, index) => {
          const rewrite = polished.get(candidate.dedupeKey);
          return {
            user_id: userId,
            kind: candidate.kind,
            dedupe_key: candidate.dedupeKey,
            title: rewrite?.title ?? candidate.title,
            body: rewrite?.body ?? candidate.body,
            link: candidate.link,
            facts: candidate.facts,
            source: rewrite ? 'model' : 'template',
            model: rewrite ? this.config.companionModel : null,
            // The first candidate is the newest, so the feed keeps the
            // rules' order (briefing first, then most urgent).
            created_at: new Date(now.getTime() - index),
          };
        }),
        skipDuplicates: true,
      });
    }
    await this.prisma.companionRun.createMany({
      data: [{ user_id: userId, day: new Date(today) }],
      skipDuplicates: true,
    });
    return { created: fresh.length, rewritten: polished.size };
  }

  private async ruleInput(
    userId: string,
    today: string,
    now: Date,
  ): Promise<RuleInput> {
    const cutoff = istDateKey(
      new Date(now.getTime() - RULE_LOOKBACK_DAYS * 86_400_000),
    );
    const [transactions, bills, profile, budget, holdings, watchlist] =
      await Promise.all([
        this.activity.transactions(userId),
        this.activity.bills(userId),
        this.profile.get(userId),
        this.tools.execute(userId, 'getBudgetStatus', {}),
        this.prisma.userHolding.findMany({
          where: { user_id: userId },
          select: { symbol: true },
        }),
        this.prisma.watchlistItem.findMany({
          where: { user_id: userId },
          select: { symbol: true },
        }),
      ]);
    const held = new Set(holdings.map((h) => h.symbol));
    const symbols = [...new Set([...held, ...watchlist.map((w) => w.symbol)])];
    const quotes =
      symbols.length === 0
        ? []
        : await this.prisma.marketQuote.findMany({
            where: { symbol: { in: symbols } },
          });
    return {
      today,
      transactions: transactions
        .filter((t) => t.date >= cutoff)
        .map((t) => ({ amount: t.amount, category: t.category, date: t.date })),
      bills: bills.map((b) => ({
        id: b.id,
        name: b.name,
        amount: b.amount,
        paidTotal: b.paidTotal,
        dueDate: b.dueDate,
      })),
      goals: profile.goals.map((goal) => ({
        id: goal.id,
        name: goal.name,
        target: Number(goal.target_amount),
        saved: Number(goal.saved_amount),
        // profile.get serialises both dates as YYYY-MM-DD; goals from
        // before start_date existed plan from their creation day.
        startDate: goal.start_date ?? istDateKey(goal.created_at),
        targetDate: goal.target_date,
      })),
      quotes: quotes.map((q) => ({
        symbol: q.symbol,
        name: q.name,
        price: Number(q.price),
        previousClose:
          q.previous_close === null ? null : Number(q.previous_close),
        ageHours: (now.getTime() - q.fetched_at.getTime()) / 3_600_000,
        held: held.has(q.symbol),
      })),
      budget: toRuleBudget(budget),
    };
  }

  /**
   * Ask the companion model to rewrite the day's updates in one call,
   * then keep only rewrites that pass the guardrail against their own
   * update's facts. Any failure — no key, provider error, bad JSON, a
   * number the facts don't contain — leaves the template in place.
   */
  async polish(
    userId: string,
    candidates: Candidate[],
  ): Promise<Map<string, { title: string; body: string }>> {
    const out = new Map<string, { title: string; body: string }>();
    if (candidates.length === 0 || this.config.apiKey === undefined) return out;
    let raw: string | null;
    try {
      const completion = await this.client.chat({
        model: this.config.companionModel,
        messages: [
          { role: 'system', content: POLISH_PROMPT },
          {
            role: 'user',
            content: JSON.stringify(
              candidates.map((c) => ({
                key: c.dedupeKey,
                kind: c.kind,
                title: c.title,
                body: c.body,
                facts: c.facts,
              })),
            ),
          },
        ],
        responseFormatJson: true,
        maxTokens: 1500,
        timeoutMs: POLISH_TIMEOUT_MS,
      });
      raw = completion.content;
    } catch (error) {
      this.logger.warn(
        `Companion rewrite failed; using templates (${error instanceof Error ? error.message : 'unknown error'}).`,
      );
      return out;
    }
    const parsed = parseStructuredJson(raw, PolishSchema);
    if (!parsed.ok) return out;
    const byKey = new Map(candidates.map((c) => [c.dedupeKey, c]));
    for (const rewrite of parsed.value.updates) {
      const candidate = byKey.get(rewrite.key);
      if (!candidate || out.has(rewrite.key)) continue;
      const result = await this.guardrail.verify(
        {
          answer: rewrite.body,
          claims: [
            {
              text: `${rewrite.title}. ${rewrite.body}`,
              source: { tool: 'companionFacts', values: candidate.facts },
            },
          ],
          refused: false,
        },
        {
          requestId: randomUUID(),
          userId,
          feature: 'companion',
          toolResults: new Map([['companionFacts', [candidate.facts]]]),
          chunks: [],
        },
        1,
      );
      if (result.passed) {
        out.set(rewrite.key, { title: rewrite.title, body: rewrite.body });
      }
    }
    return out;
  }

  /**
   * The scheduled job: today's run for every user signed in within the
   * last 14 days. Users are processed one at a time so a large batch
   * cannot flood the model provider; one user's failure is logged and
   * skipped, never fatal to the batch.
   */
  async runDaily(now = new Date()) {
    const cutoff = new Date(now.getTime() - 14 * 86_400_000);
    const users = await this.prisma.user.findMany({
      where: { sessions: { some: { updatedAt: { gte: cutoff } } } },
      select: { id: true },
      take: 1000,
    });
    let failed = 0;
    for (const user of users) {
      try {
        await this.ensureToday(user.id, now);
      } catch (error) {
        failed += 1;
        this.logger.warn(
          `Companion run failed for one user (${error instanceof Error ? error.message : 'unknown error'}).`,
        );
      }
    }
    return { users: users.length, failed };
  }

  // --------------------------------------------------------------- memories

  async memories(userId: string) {
    const rows = await this.prisma.companionMemory.findMany({
      where: { user_id: userId },
      orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
    });
    return {
      memories: rows.map((row) => ({
        id: row.id,
        fact: row.fact,
        createdAt: row.created_at.toISOString(),
      })),
    };
  }

  async addMemory(userId: string, input: unknown) {
    const parsed = MemorySchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message);
    }
    const count = await this.prisma.companionMemory.count({
      where: { user_id: userId },
    });
    if (count >= MAX_MEMORIES) {
      throw new BadRequestException(
        `The companion can remember up to ${MAX_MEMORIES} things. Delete one first.`,
      );
    }
    const row = await this.prisma.companionMemory.create({
      data: { user_id: userId, fact: parsed.data.fact },
    });
    return {
      id: row.id,
      fact: row.fact,
      createdAt: row.created_at.toISOString(),
    };
  }

  async deleteMemory(userId: string, id: string) {
    const { count } = await this.prisma.companionMemory.deleteMany({
      where: { id, user_id: userId },
    });
    if (count === 0)
      throw new NotFoundException('This memory no longer exists.');
    return { deleted: true };
  }

  // ------------------------------------------------------------------- chat

  async messages(userId: string) {
    const rows = await this.prisma.companionMessage.findMany({
      where: { user_id: userId },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: HISTORY_LIMIT,
    });
    return {
      messages: rows.reverse().map((row) => ({
        id: row.id,
        role: row.role,
        content: row.content,
        source: row.source,
        createdAt: row.created_at.toISOString(),
      })),
    };
  }

  async clearMessages(userId: string) {
    const { count } = await this.prisma.companionMessage.deleteMany({
      where: { user_id: userId },
    });
    return { deleted: count };
  }

  /**
   * One companion turn: the saved memories and the recent turns go to
   * the model as context, the answer goes through AiService (same tools
   * and guardrail as the main chat), and both sides of the turn are
   * saved. A fallback answer (no narrative) is saved as such so the
   * history never shows it as something the companion said.
   */
  async chat(userId: string, input: unknown) {
    const parsed = ChatSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message);
    }
    const message = parsed.data.message;
    const [memories, recent] = await Promise.all([
      this.prisma.companionMemory.findMany({
        where: { user_id: userId },
        orderBy: { created_at: 'asc' },
        select: { fact: true },
      }),
      this.prisma.companionMessage.findMany({
        where: { user_id: userId },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: HISTORY_TURNS * 2,
        select: { role: true, content: true },
      }),
    ]);
    const reply = await this.ai.companionChat(
      userId,
      message,
      companionPreamble(
        memories.map((m) => m.fact),
        recent.reverse(),
      ),
    );
    const answer = reply.answer?.trim();
    // A code-built refusal (the advice boundary) has no model: label it
    // as template, never as the model's words.
    const source = reply.fallback
      ? 'fallback'
      : reply.verification?.status === 'template' || reply.model === null
        ? 'template'
        : 'model';
    await this.prisma.companionMessage.createMany({
      data: [
        { user_id: userId, role: 'user', content: message },
        ...(answer
          ? [
              {
                user_id: userId,
                role: 'assistant',
                content: answer.slice(0, 4000),
                source,
              },
            ]
          : []),
      ],
    });
    return reply;
  }
}

/** The budget tool's result, when the user has a budget at all. */
export function toRuleBudget(result: unknown): RuleBudget | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as Record<string, unknown>;
  if (r.available !== true) return null;
  const { totalBudgeted, totalSpent, totalRemaining } = r;
  if (
    typeof totalBudgeted !== 'number' ||
    typeof totalSpent !== 'number' ||
    typeof totalRemaining !== 'number'
  ) {
    return null;
  }
  return { totalBudgeted, totalSpent, totalRemaining };
}

/** Context messages for one companion turn. */
export function companionPreamble(
  memories: string[],
  recent: Array<{ role: string; content: string }>,
): ChatMessage[] {
  const memoryText =
    memories.length > 0
      ? `Things the user asked you to remember:\n${memories.map((m) => `- ${m}`).join('\n')}`
      : 'The user has not asked you to remember anything yet.';
  return [
    { role: 'system', content: `${COMPANION_CHAT_PROMPT}\n\n${memoryText}` },
    ...recent
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content.slice(0, 1000),
      })),
  ];
}
