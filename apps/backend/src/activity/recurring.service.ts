import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { RecurringTransaction } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { validateTransaction } from './activity.validation';
import {
  FREQUENCIES,
  firstOnOrAfter,
  occurrencesBetween,
  todayIstKey,
  type Frequency,
} from './recurring.dates';

/** Most rules one account may have (active or paused). */
export const MAX_RECURRING_RULES = 50;
/** How far back a start date may be, so a backfill stays small. */
const MAX_BACKFILL_DAYS = 366;
/** How far ahead a start date may be. */
const MAX_FUTURE_DAYS = 366;

const keyOf = (date: Date) => date.toISOString().slice(0, 10);
const dateOf = (key: string) => new Date(`${key}T00:00:00.000Z`);
const shift = (key: string, days: number) =>
  keyOf(new Date(dateOf(key).getTime() + days * 86_400_000));

function record(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}

function dateKey(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    keyOf(dateOf(value)) !== value
  )
    throw new BadRequestException(`Enter a valid ${label}.`);
  return value;
}

function frequencyOf(value: unknown): Frequency {
  if (!FREQUENCIES.includes(value as Frequency))
    throw new BadRequestException('Choose weekly, monthly or yearly.');
  return value as Frequency;
}

function ruleResponse(rule: RecurringTransaction) {
  return {
    id: rule.id,
    name: rule.name,
    amount: Number(rule.amount),
    category: rule.category,
    frequency: rule.frequency as Frequency,
    startDate: keyOf(rule.start_date),
    nextDate: rule.active ? keyOf(rule.next_date) : null,
    endDate: rule.end_date ? keyOf(rule.end_date) : null,
    active: rule.active,
  };
}

/**
 * Week 6 (21 Dec 2026): recurring transactions. A rule adds one
 * transaction per occurrence once it falls due. catchUp() runs before
 * the transactions list loads, so "the next time you open the app" is
 * when missed occurrences appear. The unique (recurring_id, date) index
 * makes every insert idempotent, so concurrent catch-ups cannot double
 * a transaction.
 */
@Injectable()
export class RecurringService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, today = todayIstKey()) {
    await this.catchUp(userId, today);
    const rules = await this.prisma.recurringTransaction.findMany({
      where: { user_id: userId },
      orderBy: [{ active: 'desc' }, { next_date: 'asc' }, { id: 'asc' }],
    });
    return rules.map(ruleResponse);
  }

  async create(userId: string, input: unknown, today = todayIstKey()) {
    const body = record(input);
    // Name, amount, category and the income/spending sign use exactly
    // the rules of a normal transaction.
    const base = validateTransaction({ ...body, date: today });
    const frequency = frequencyOf(body.frequency);
    const start = dateKey(body.startDate, 'start date');
    if (start < shift(today, -MAX_BACKFILL_DAYS))
      throw new BadRequestException(
        'The start date can be at most a year ago.',
      );
    if (start > shift(today, MAX_FUTURE_DAYS))
      throw new BadRequestException(
        'The start date can be at most a year ahead.',
      );
    const end =
      body.endDate === undefined || body.endDate === null || body.endDate === ''
        ? null
        : dateKey(body.endDate, 'end date');
    if (end && end < start)
      throw new BadRequestException(
        'The end date must be on or after the start date.',
      );
    const count = await this.prisma.recurringTransaction.count({
      where: { user_id: userId },
    });
    if (count >= MAX_RECURRING_RULES)
      throw new BadRequestException(
        `You can have up to ${MAX_RECURRING_RULES} recurring transactions.`,
      );
    const rule = await this.prisma.recurringTransaction.create({
      data: {
        user_id: userId,
        name: base.name,
        amount: base.amount,
        category: base.category,
        frequency,
        start_date: dateOf(start),
        next_date: dateOf(start),
        end_date: end ? dateOf(end) : null,
      },
    });
    const added = await this.catchUp(userId, today);
    const fresh = await this.prisma.recurringTransaction.findUniqueOrThrow({
      where: { id: rule.id },
    });
    return { ...ruleResponse(fresh), added };
  }

  /** Pause, resume, or change name, amount, category or end date. */
  async update(
    userId: string,
    id: string,
    input: unknown,
    today = todayIstKey(),
  ) {
    const rule = await this.owned(userId, id);
    const body = record(input);
    const data: Record<string, unknown> = {};
    if (
      body.name !== undefined ||
      body.amount !== undefined ||
      body.category !== undefined
    ) {
      const base = validateTransaction({
        name: body.name ?? rule.name,
        amount: body.amount ?? Number(rule.amount),
        category: body.category ?? rule.category,
        customCategory: body.customCategory,
        date: today,
      });
      Object.assign(data, {
        name: base.name,
        amount: base.amount,
        category: base.category,
      });
    }
    if (body.endDate !== undefined) {
      const end =
        body.endDate === null || body.endDate === ''
          ? null
          : dateKey(body.endDate, 'end date');
      if (end && end < keyOf(rule.start_date))
        throw new BadRequestException(
          'The end date must be on or after the start date.',
        );
      data.end_date = end ? dateOf(end) : null;
    }
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean')
        throw new BadRequestException('Choose pause or resume.');
      data.active = body.active;
      // Resuming does not backfill the paused weeks: the next
      // occurrence is the first one from today.
      if (body.active && !rule.active)
        data.next_date = dateOf(
          firstOnOrAfter(
            keyOf(rule.start_date),
            rule.frequency as Frequency,
            today > keyOf(rule.start_date) ? today : keyOf(rule.start_date),
          ),
        );
    }
    const updated = await this.prisma.recurringTransaction.update({
      where: { id: rule.id },
      data,
    });
    return ruleResponse(updated);
  }

  /** Delete the rule. Transactions it already added are kept. */
  async remove(userId: string, id: string) {
    const rule = await this.owned(userId, id);
    await this.prisma.recurringTransaction.delete({ where: { id: rule.id } });
    return { id: rule.id, deleted: true };
  }

  /**
   * Add every occurrence that is due (on or before today, and not past
   * the end date). Returns how many transactions were added.
   */
  async catchUp(userId: string, today = todayIstKey()): Promise<number> {
    const due = await this.prisma.recurringTransaction.findMany({
      where: {
        user_id: userId,
        active: true,
        next_date: { lte: dateOf(today) },
      },
    });
    let added = 0;
    for (const rule of due) {
      const end = rule.end_date ? keyOf(rule.end_date) : null;
      const until = end && end < today ? end : today;
      const { dates, next } = occurrencesBetween(
        keyOf(rule.start_date),
        rule.frequency as Frequency,
        keyOf(rule.next_date),
        until,
      );
      if (dates.length > 0) {
        const result = await this.prisma.userTransaction.createMany({
          data: dates.map((date) => ({
            user_id: userId,
            name: rule.name,
            category: rule.category,
            amount: rule.amount,
            date: dateOf(date),
            recurring_id: rule.id,
          })),
          skipDuplicates: true,
        });
        added += result.count;
      }
      // Only move the rule on from where this run found it, so two
      // overlapping catch-ups cannot move it twice.
      await this.prisma.recurringTransaction.updateMany({
        where: { id: rule.id, next_date: rule.next_date },
        data: {
          next_date: dateOf(next),
          active: !(end && next > end),
        },
      });
    }
    return added;
  }

  private async owned(userId: string, id: string) {
    const rule = await this.prisma.recurringTransaction.findFirst({
      where: { id, user_id: userId },
    });
    if (!rule) throw new NotFoundException('Recurring transaction not found.');
    return rule;
  }
}
