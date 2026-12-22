import { BadRequestException } from '@nestjs/common';
import { WalletService } from './wallet.service';

/**
 * Week 9: property tests for the wallet ledger. Thousands of random
 * sequences of top-ups, webhook retries, spends, payouts and refunds
 * run through the REAL WalletService against an in-memory ledger.
 * After every step:
 *  - the balance equals the sum of the ledger rows,
 *  - it equals an independent model of what the user should have,
 *  - it is never negative,
 *  - every payment is credited once, and its reversals add up to
 *    exactly what was refunded (several partial refunds included).
 * A seeded generator (mulberry32) makes every run repeatable: a
 * failure prints its seed and step so it can be replayed exactly.
 * No property-testing package is needed.
 */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Entry = {
  id: string;
  user_id: string;
  kind: string;
  amount_minor: number;
  payment_id: string | null;
};

const USER = 'user-1';
const SEQUENCES = 2000;
const STEPS = 40;

function makeService(entries: Entry[]) {
  let next = 0;
  const findMany = async (args: { where?: Partial<Entry> }) => {
    const where = args?.where ?? {};
    return entries.filter(
      (e) =>
        (!where.user_id || e.user_id === where.user_id) &&
        (!where.kind || e.kind === where.kind) &&
        (!where.payment_id || e.payment_id === where.payment_id),
    );
  };
  const tx = {
    $queryRaw: async () => [],
    walletLedger: {
      findMany,
      findFirst: async (args: { where?: Partial<Entry> }) =>
        (await findMany(args))[0] ?? null,
      create: async ({ data }: { data: Omit<Entry, 'id'> }) => {
        const row = {
          id: `l${next++}`,
          ...data,
          payment_id: data.payment_id ?? null,
        } as Entry;
        entries.push(row);
        return row;
      },
    },
    userTransaction: {
      create: async () => ({}),
      deleteMany: async () => ({ count: 0 }),
      updateMany: async () => ({ count: 0 }),
    },
  };
  return { service: new WalletService(tx as never), tx };
}

/**
 * The refund rule from PaymentsService.assertWalletCoversRefund: a
 * top-up is refundable only while its money is still in the wallet.
 */
async function refundTopUp(
  service: WalletService,
  tx: unknown,
  paymentId: string,
  amount: number,
): Promise<'refunded' | 'refused' | 'nothing'> {
  const balance = await service.balanceMinorTx(tx as never, USER);
  if (balance < amount) return 'refused';
  const reversed = await service.reverseTopUpTx(
    tx as never,
    USER,
    paymentId,
    amount,
  );
  return reversed ? 'refunded' : 'nothing';
}

describe('wallet ledger properties (week 9)', () => {
  it(`keeps balance = sum of entries = model, never negative (${SEQUENCES} random sequences)`, async () => {
    let refusedRefunds = 0;
    let refusedDebits = 0;
    let partialRefunds = 0;
    for (let seed = 1; seed <= SEQUENCES; seed++) {
      const random = mulberry32(seed);
      const pick = (n: number) => Math.floor(random() * n);
      const entries: Entry[] = [];
      const { service, tx } = makeService(entries);
      // Independent model: payment id -> amount, credited/reversed flags.
      const payments: Array<{ id: string; amount: number; refunded: number }> =
        [];
      let model = 0;

      for (let step = 0; step < STEPS; step++) {
        const where = `seed ${seed}, step ${step}`;
        const action = pick(5);
        if (action === 0 || payments.length === 0) {
          // A confirmed top-up from ₹1 to ₹5,000.
          const amount = 100 * (1 + pick(5000));
          const id = `pay_${seed}_${step}`;
          await service.creditTopUpTx(
            tx as never,
            USER,
            id,
            amount,
            new Date(),
          );
          payments.push({ id, amount, refunded: 0 });
          model += amount;
        } else if (action === 1) {
          // A webhook retry for an earlier payment: must credit nothing.
          const payment = payments[pick(payments.length)]!;
          await service.creditTopUpTx(
            tx as never,
            USER,
            payment.id,
            payment.amount,
            new Date(),
          );
        } else if (action === 2 || action === 3) {
          // Spend on a goal, a bill or a payout; sometimes more than held.
          const kinds = ['GOAL_CONTRIBUTION', 'BILL_FUND', 'PAYOUT'] as const;
          const amount = 100 * (1 + pick(6000));
          try {
            await service.debitTx(
              tx as never,
              USER,
              kinds[pick(3)]!,
              amount,
              {},
            );
            model -= amount;
          } catch (error) {
            expect(error).toBeInstanceOf(BadRequestException);
            expect(model).toBeLessThan(amount);
            refusedDebits += 1;
          }
        } else {
          // Refund all or part of what is left of a payment (the
          // refund request never allows more than was paid).
          const payment = payments[pick(payments.length)]!;
          const left = payment.amount - payment.refunded;
          if (left === 0) continue;
          const amount = random() < 0.5 ? left : 100 * (1 + pick(left / 100));
          const result = await refundTopUp(service, tx, payment.id, amount);
          if (result === 'refunded') {
            payment.refunded += amount;
            model -= amount;
            partialRefunds += payment.refunded < payment.amount ? 1 : 0;
          } else if (result === 'refused') {
            refusedRefunds += 1;
          } else {
            throw new Error(`${where}: refund of ${amount} reversed nothing`);
          }
        }

        const sum = entries.reduce((total, e) => total + e.amount_minor, 0);
        const balance = await service.balanceMinor(USER);
        if (balance !== sum || balance !== model || balance < 0) {
          throw new Error(
            `${where}: balance ${balance}, ledger sum ${sum}, model ${model}`,
          );
        }
      }

      for (const payment of payments) {
        const rows = entries.filter((e) => e.payment_id === payment.id);
        const credits = rows.filter((e) => e.kind === 'TOP_UP');
        const reversed = rows
          .filter((e) => e.kind === 'REFUND_REVERSAL')
          .reduce((sum, e) => sum - e.amount_minor, 0);
        if (
          credits.length !== 1 ||
          reversed !== payment.refunded ||
          reversed > payment.amount
        ) {
          throw new Error(
            `seed ${seed}: ${payment.id} credited ${credits.length}x, reversed ${reversed} of ${payment.amount}, refunded ${payment.refunded}`,
          );
        }
      }
    }
    // The generator really reached the edge cases it is meant to test.
    expect(refusedDebits).toBeGreaterThan(100);
    expect(refusedRefunds).toBeGreaterThan(100);
    expect(partialRefunds).toBeGreaterThan(100);
  });

  it('shows why the refund rule is needed: without it the balance goes negative', async () => {
    const entries: Entry[] = [];
    const { service, tx } = makeService(entries);
    await service.creditTopUpTx(tx as never, USER, 'pay_1', 50000, new Date());
    await service.debitTx(tx as never, USER, 'GOAL_CONTRIBUTION', 50000, {});
    // The guard refuses...
    expect(await refundTopUp(service, tx, 'pay_1', 50000)).toBe('refused');
    // ...and the bare reversal (what used to happen) would overdraw.
    await service.reverseTopUpTx(tx as never, USER, 'pay_1', 50000);
    expect(await service.balanceMinor(USER)).toBe(-50000);
  });
});
