import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { validateTransaction } from './activity.validation';

/** Most rows one import may carry. */
export const MAX_IMPORT_ROWS = 1000;

const keyOf = (date: Date) => date.toISOString().slice(0, 10);

/** The validation message of a rejected row, as plain text. */
function rowMessage(error: unknown): string {
  if (!(error instanceof BadRequestException))
    return 'This row could not be read.';
  const message = (error.getResponse() as { message?: unknown }).message;
  return typeof message === 'string' ? message : error.message;
}

/** Same day, same amount, same description (case-insensitive). */
function fingerprint(date: string, amount: number, name: string): string {
  return `${date}|${amount.toFixed(2)}|${name.trim().toLowerCase()}`;
}

/**
 * Week 6 (21 Dec 2026): bulk import of transactions from a bank CSV.
 *
 * The browser reads the file and maps its columns; only the rows come
 * here. Every row passes the same validation as a transaction typed in
 * by hand. A row with no category becomes Income (money in) or Others
 * (money out), and the user's categorisation rules then apply, as they
 * do for new transactions. Rows already present (same date, amount and
 * description) or repeated within the file are skipped, so importing
 * the same statement twice adds nothing.
 *
 * All-or-nothing: if any row is invalid, nothing is imported and every
 * bad row is reported, so the user fixes the mapping and retries.
 */
@Injectable()
export class ImportService {
  constructor(private readonly prisma: PrismaService) {}

  async importTransactions(userId: string, input: unknown) {
    const rows =
      input &&
      typeof input === 'object' &&
      Array.isArray((input as { rows?: unknown }).rows)
        ? (input as { rows: unknown[] }).rows
        : null;
    if (!rows || rows.length === 0)
      throw new BadRequestException('There are no rows to import.');
    if (rows.length > MAX_IMPORT_ROWS)
      throw new BadRequestException(
        `Import at most ${MAX_IMPORT_ROWS} rows at a time.`,
      );

    const rules = await this.prisma.categorisationRule.findMany({
      where: { user_id: userId },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    const ruleFor = (name: string) => {
      const lower = name.toLowerCase();
      return rules.find((rule) =>
        lower.includes(rule.merchant_pattern.toLowerCase()),
      );
    };

    const errors: { row: number; message: string }[] = [];
    const valid: ReturnType<typeof validateTransaction>[] = [];
    let rulesApplied = 0;
    rows.forEach((raw, index) => {
      const row =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : {};
      const amount = typeof row.amount === 'number' ? row.amount : NaN;
      const explicit =
        typeof row.category === 'string' && row.category.trim() !== '';
      try {
        let category = explicit
          ? (row.category as string)
          : amount > 0
            ? 'Income'
            : 'Others';
        const rule =
          !explicit && typeof row.name === 'string'
            ? ruleFor(row.name)
            : undefined;
        // A rule only re-categorises in the same direction (spending
        // stays spending), so it can never flip the sign check.
        if (rule && amount > 0 === (rule.category === 'Income')) {
          category = rule.category;
          rulesApplied += 1;
        }
        valid.push(
          validateTransaction({
            name: row.name,
            amount: row.amount,
            date: row.date,
            category,
          }),
        );
      } catch (error) {
        errors.push({
          row: index + 1,
          message: rowMessage(error),
        });
      }
    });
    if (errors.length > 0)
      throw new BadRequestException({
        message: `${errors.length} row${errors.length === 1 ? '' : 's'} could not be imported. Nothing was imported.`,
        errors: errors.slice(0, 50),
      });

    const dates = valid.map((row) => row.date.getTime());
    const existing = await this.prisma.userTransaction.findMany({
      where: {
        user_id: userId,
        deleted_at: null,
        date: {
          gte: new Date(Math.min(...dates)),
          lte: new Date(Math.max(...dates)),
        },
      },
      select: { date: true, amount: true, name: true },
    });
    const seen = new Set(
      existing.map((t) => fingerprint(keyOf(t.date), Number(t.amount), t.name)),
    );
    const fresh = valid.filter((row) => {
      const key = fingerprint(keyOf(row.date), Number(row.amount), row.name);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (fresh.length > 0)
      await this.prisma.userTransaction.createMany({
        data: fresh.map((row) => ({ ...row, user_id: userId })),
      });
    return {
      imported: fresh.length,
      duplicates: valid.length - fresh.length,
      rulesApplied,
    };
  }
}
