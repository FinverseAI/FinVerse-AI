/**
 * Real-database proof that two simultaneous wallet debits cannot
 * overspend (P3, Dec 2026). The P1 fix locks the user's row
 * (SELECT … FOR UPDATE) before reading the balance; the mock-based
 * specs can only show the lock is requested. This one runs two
 * transactions at the same moment against real Postgres, where the
 * second must wait for the first to commit and then see its debit.
 *
 * Runs only when TEST_DATABASE_URL is set (CI provides a disposable
 * Postgres service with the migrations applied). Locally it is skipped,
 * so the suite never touches a developer's real database by accident.
 */
import { BadRequestException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { WalletService } from './wallet.service';
import type { PrismaService } from '../prisma/prisma.service';

const url = process.env.TEST_DATABASE_URL;
const describeWithDb = url ? describe : describe.skip;

describeWithDb('wallet debits against real Postgres', () => {
  let prisma: PrismaClient;
  let wallet: WalletService;
  let userId: string;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: url });
    await prisma.$connect();
    wallet = new WalletService(prisma as unknown as PrismaService);
  });

  beforeEach(async () => {
    const user = await prisma.user.create({
      data: { email: `wallet-race-${Date.now()}-${Math.random()}@test.local` },
    });
    userId = user.id;
    // ₹100.00 in the wallet.
    await prisma.walletLedger.create({
      data: { user_id: userId, kind: 'TOP_UP', amount_minor: 10_000 },
    });
  });

  afterEach(async () => {
    // Cascade removes the ledger rows with the user.
    await prisma.user.delete({ where: { id: userId } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const debit = (amountMinor: number) =>
    prisma.$transaction(
      (tx) => wallet.debitTx(tx, userId, 'PAYOUT', amountMinor, {}),
      // Ten transactions queue on one row lock and a small CI pool;
      // give them room so a wait is never mistaken for a failure.
      { maxWait: 15_000, timeout: 15_000 },
    );

  it('lets exactly one of two simultaneous ₹70 debits through', async () => {
    const results = await Promise.allSettled([debit(7_000), debit(7_000)]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(BadRequestException);
    expect(await wallet.balanceMinor(userId)).toBe(3_000);
  });

  it('never goes below zero under ten simultaneous ₹20 debits', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => debit(2_000)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect(await wallet.balanceMinor(userId)).toBe(0);
  });
});
