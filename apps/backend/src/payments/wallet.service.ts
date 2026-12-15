import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * In-app wallet ledger (Cashfree Phase C).
 *
 * The wallet is a ledger, NOT a bank account: money a user tops up
 * sits in the merchant settlement account, and this table tracks how
 * much of it is still theirs to spend. The balance is ALWAYS the
 * derived sum of these rows — there is no stored balance column, so
 * it can never drift from the entries. Invariant (tested in
 * payments.wallet.spec.ts):
 *   balance = SUM(amount_minor)
 *           = settled top-ups − goal contributions − bill funds
 *             − payouts − refund reversals
 * Credits only ever come from a webhook-confirmed Cashfree payment
 * (TOP_UP); every debit is checked against the live balance inside
 * the same transaction that records it, so the balance can never go
 * negative. All amounts are minor units (paise).
 */
export type WalletLedgerKind =
  | 'TOP_UP'
  | 'GOAL_CONTRIBUTION'
  | 'BILL_FUND'
  | 'PAYOUT'
  | 'PAYOUT_REVERSAL'
  | 'REFUND_REVERSAL';

export interface WalletEntry {
  id: string;
  kind: string;
  amountMinor: number;
  currency: string;
  goalId: string | null;
  billId: string | null;
  note: string | null;
  createdAt: Date;
}

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  /** Sum of the user's ledger entries, in minor units (paise). */
  async balanceMinor(userId: string): Promise<number> {
    const entries = await this.prisma.walletLedger.findMany({
      where: { user_id: userId },
    });
    return entries.reduce((sum, entry) => sum + entry.amount_minor, 0);
  }

  /** Balance + recent entries for the wallet view. */
  async wallet(userId: string, limit = 20) {
    const [balanceMinor, entries] = await Promise.all([
      this.balanceMinor(userId),
      this.prisma.walletLedger.findMany({
        where: { user_id: userId },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: limit,
      }),
    ]);
    return {
      balanceMinor,
      currency: 'INR',
      entries: entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        amountMinor: entry.amount_minor,
        currency: entry.currency,
        goalId: entry.goal_id,
        billId: entry.bill_id,
        note: entry.note,
        createdAt: entry.created_at,
      })),
    };
  }

  /** Transaction-scoped balance sum (for checks inside a $transaction). */
  async balanceMinorTx(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<number> {
    const entries = await tx.walletLedger.findMany({
      where: { user_id: userId },
    });
    return entries.reduce((sum, entry) => sum + entry.amount_minor, 0);
  }

  /**
   * Credit a webhook-confirmed top-up. Also creates the visible
   * credit transaction row ("Wallet top-up", income category) so the
   * top-up appears in the transactions list. Called only from the
   * webhook handler, inside the same transaction that records the
   * Payment — a top-up can never be credited without its payment.
   * Deduped by payment: a second call for the same payment returns
   * the existing entry instead of crediting twice (the webhook
   * guard checks first; this is the second line of defence).
   */
  async creditTopUpTx(
    tx: Prisma.TransactionClient,
    userId: string,
    paymentId: string,
    amountMinor: number,
    date: Date,
  ) {
    const existing = await tx.walletLedger.findFirst({
      where: { user_id: userId, payment_id: paymentId, kind: 'TOP_UP' },
    });
    if (existing) return existing;
    const entry = await tx.walletLedger.create({
      data: {
        user_id: userId,
        kind: 'TOP_UP',
        amount_minor: amountMinor,
        currency: 'INR',
        payment_id: paymentId,
      },
    });
    await tx.userTransaction.create({
      data: {
        user_id: userId,
        name: 'Wallet top-up',
        category: 'Other income',
        amount: (amountMinor / 100).toFixed(2),
        date,
        payment_id: paymentId,
      },
    });
    return entry;
  }

  /**
   * Debit the wallet, checked against the live balance inside the
   * caller's transaction. Throws 400 when the balance is short —
   * the whole transaction (including the spend it pays for) rolls
   * back, so a debit can never overdraw.
   *
   * The user row is locked first (P1 audit, 15 Dec 2026). Without
   * the lock, two debits at the same moment could both read the same
   * balance, both pass the check and together overdraw it. With it,
   * the second debit waits until the first commits, then reads a
   * balance that already includes the first debit.
   */
  async debitTx(
    tx: Prisma.TransactionClient,
    userId: string,
    kind: Extract<
      WalletLedgerKind,
      'GOAL_CONTRIBUTION' | 'BILL_FUND' | 'PAYOUT'
    >,
    amountMinor: number,
    refs: { goalId?: string; billId?: string; note?: string },
  ) {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const balance = await this.balanceMinorTx(tx, userId);
    if (balance < amountMinor) {
      throw new BadRequestException(
        `Wallet balance is ₹${(balance / 100).toFixed(2)} — not enough for ₹${(amountMinor / 100).toFixed(2)}. Top up first.`,
      );
    }
    return tx.walletLedger.create({
      data: {
        user_id: userId,
        kind,
        amount_minor: -amountMinor,
        currency: 'INR',
        goal_id: refs.goalId ?? null,
        bill_id: refs.billId ?? null,
        note: refs.note ?? null,
      },
    });
  }

  /**
   * Reverse a credited top-up (refund). Creates the REFUND_REVERSAL
   * entry and removes the top-up's transaction row — money that was
   * returned is no longer shown as income. Returns false when the
   * payment never credited the wallet (nothing to reverse); the
   * caller then records the refund without a ledger effect.
   */
  async reverseTopUpTx(
    tx: Prisma.TransactionClient,
    userId: string,
    paymentId: string,
    amountMinor: number,
  ): Promise<boolean> {
    const credited = await tx.walletLedger.findFirst({
      where: { user_id: userId, payment_id: paymentId, kind: 'TOP_UP' },
    });
    if (!credited) return false;
    const already = await tx.walletLedger.findFirst({
      where: {
        user_id: userId,
        payment_id: paymentId,
        kind: 'REFUND_REVERSAL',
      },
    });
    if (already) return false;
    await tx.walletLedger.create({
      data: {
        user_id: userId,
        kind: 'REFUND_REVERSAL',
        amount_minor: -amountMinor,
        currency: 'INR',
        payment_id: paymentId,
        note: 'Top-up refunded',
      },
    });
    await tx.userTransaction.deleteMany({
      where: { user_id: userId, payment_id: paymentId },
    });
    return true;
  }
}
