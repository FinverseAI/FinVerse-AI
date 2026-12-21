import { recordAudit } from './audit';
import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';
import { POLICY_VERSION, RETENTION_DAYS } from './privacy.constants';
import { MaintenanceController } from './privacy.controller';
import { PrivacyService } from './privacy.service';

/** A Prisma stand-in: every model gets findMany/findUnique/upsert/deleteMany. */
function fakePrisma(overrides: Record<string, Record<string, jest.Mock>> = {}) {
  const models = [
    'user',
    'session',
    'account',
    'consentRecord',
    'userFinancialProfile',
    'onboardingProgress',
    'readinessScoreHistory',
    'categorisationRule',
    'userGoal',
    'userGoalContribution',
    'userBill',
    'monthlyPlanAllocation',
    'userBillPayment',
    'userTransaction',
    'device',
    'userHolding',
    'watchlistItem',
    'paymentOrder',
    'walletLedger',
    'subscription',
    'refund',
    'payout',
    'guardrailCheck',
    'companionRun',
    'companionUpdate',
    'companionMessage',
    'aiUsageDaily',
    'feedback',
    'recurringTransaction',
    'auditEvent',
    'reconciliationRun',
    'companionMemory',
    'idempotencyKey',
    'appSyncIdempotencyKey',
    'verification',
    'twoFactor',
  ];
  const prisma: Record<string, Record<string, jest.Mock>> = {};
  for (const m of models) {
    prisma[m] = {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      ...overrides[m],
    };
  }
  return prisma;
}

const service = (prisma: ReturnType<typeof fakePrisma>) =>
  new PrivacyService(prisma as unknown as PrismaService);

describe('PrivacyService consent (week 3)', () => {
  it('reports no consent for the current version until one is recorded', async () => {
    const prisma = fakePrisma();
    await expect(service(prisma).consentStatus('u1')).resolves.toEqual({
      policyVersion: POLICY_VERSION,
      accepted: false,
      acceptedAt: null,
    });
    expect(prisma.consentRecord.findUnique).toHaveBeenCalledWith({
      where: {
        user_id_policy_version: {
          user_id: 'u1',
          policy_version: POLICY_VERSION,
        },
      },
    });
  });

  it('refuses consent to any version but the current one', async () => {
    const prisma = fakePrisma();
    for (const v of ['2020-01-01', undefined, 42, '']) {
      await expect(service(prisma).acceptConsent('u1', v)).rejects.toThrow(
        BadRequestException,
      );
    }
    expect(prisma.consentRecord.upsert).not.toHaveBeenCalled();
  });

  it('records the current version once and keeps the first timestamp', async () => {
    const acceptedAt = new Date('2026-12-20T10:00:00Z');
    const prisma = fakePrisma({
      consentRecord: {
        findUnique: jest.fn().mockResolvedValue({ accepted_at: acceptedAt }),
      },
    });
    const result = await service(prisma).acceptConsent('u1', POLICY_VERSION);
    expect(prisma.consentRecord.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { user_id: 'u1', policy_version: POLICY_VERSION },
        update: {},
      }),
    );
    expect(result).toEqual({
      policyVersion: POLICY_VERSION,
      accepted: true,
      acceptedAt: acceptedAt.toISOString(),
    });
  });
});

describe('PrivacyService export (week 3)', () => {
  it('scopes every query to the user and leaves secrets out', async () => {
    const prisma = fakePrisma();
    const data = await service(prisma).exportData('u1');

    const userArgs = prisma.user.findUnique.mock.calls[0][0];
    expect(userArgs.where).toEqual({ id: 'u1' });
    expect(Object.keys(userArgs.select)).not.toContain('password');

    const sessionSelect = prisma.session.findMany.mock.calls[0][0].select;
    expect(Object.keys(sessionSelect)).not.toContain('token');

    const accountSelect = prisma.account.findMany.mock.calls[0][0].select;
    for (const secret of [
      'password',
      'accessToken',
      'refreshToken',
      'idToken',
    ]) {
      expect(Object.keys(accountSelect)).not.toContain(secret);
    }
    expect(prisma.twoFactor.findMany).not.toHaveBeenCalled();
    expect(prisma.device.findMany.mock.calls[0][0]).toEqual({
      where: { owner_user_id: 'u1' },
      omit: { secret_hash: true },
    });

    for (const model of [
      'userTransaction',
      'companionMessage',
      'consentRecord',
      'paymentOrder',
      'aiUsageDaily',
      'feedback',
      'auditEvent',
    ]) {
      expect(prisma[model].findMany.mock.calls[0][0].where).toEqual({
        user_id: 'u1',
      });
    }
    expect(data.format).toBe('finverse-export/1');
    expect(data).toHaveProperty('companionMemories');
    expect(data).toHaveProperty('aiUsageDays');
    expect(data).toHaveProperty('feedback');
    expect(data).toHaveProperty('recurringTransactions');
    expect(data).toHaveProperty('accountActivity');
    // Week 7: the export itself is logged for the user to see.
    expect(prisma.auditEvent.create).toHaveBeenCalledWith({
      data: { user_id: 'u1', type: 'data_exported', detail: null },
    });
  });
});

describe('PrivacyService retention (week 3)', () => {
  it('deletes only rows older than each retention period', async () => {
    const prisma = fakePrisma({
      guardrailCheck: { deleteMany: jest.fn().mockResolvedValue({ count: 4 }) },
    });
    const now = new Date('2026-12-20T00:00:00Z');
    const result = await service(prisma).runRetention(now);
    const cutoff = (days: number) =>
      new Date(now.getTime() - days * 86_400_000);

    expect(prisma.guardrailCheck.deleteMany).toHaveBeenCalledWith({
      where: { created_at: { lt: cutoff(RETENTION_DAYS.guardrailChecks) } },
    });
    expect(prisma.companionMessage.deleteMany).toHaveBeenCalledWith({
      where: { created_at: { lt: cutoff(RETENTION_DAYS.companionMessages) } },
    });
    expect(prisma.verification.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lt: now } },
    });
    expect(prisma.aiUsageDaily.deleteMany).toHaveBeenCalledWith({
      where: { day: { lt: cutoff(RETENTION_DAYS.aiUsageDays) } },
    });
    expect(prisma.auditEvent.deleteMany).toHaveBeenCalledWith({
      where: { created_at: { lt: cutoff(RETENTION_DAYS.auditEvents) } },
    });
    expect(prisma.reconciliationRun.deleteMany).toHaveBeenCalledWith({
      where: { ran_at: { lt: cutoff(RETENTION_DAYS.reconciliationRuns) } },
    });
    // Account data is never touched by the job.
    expect(prisma.userTransaction.deleteMany).not.toHaveBeenCalled();
    expect(prisma.feedback.deleteMany).not.toHaveBeenCalled();
    expect(prisma.consentRecord.deleteMany).not.toHaveBeenCalled();
    expect(result.deleted.guardrailChecks).toBe(4);
  });
});

describe('MaintenanceController (week 3)', () => {
  function controller(secret?: string) {
    const runRetention = jest.fn().mockResolvedValue({ deleted: {} });
    const ctl = new MaintenanceController(
      { runRetention } as unknown as PrivacyService,
      {
        get: (key: string) =>
          key === 'MAINTENANCE_CRON_SECRET' ? secret : undefined,
      } as unknown as ConfigService,
    );
    return { ctl, runRetention };
  }

  it('is off without a configured secret', () => {
    const { ctl, runRetention } = controller(undefined);
    expect(() => ctl.retention('x')).toThrow(ServiceUnavailableException);
    expect(runRetention).not.toHaveBeenCalled();
  });

  it('refuses a wrong secret and runs with the right one', async () => {
    const { ctl, runRetention } = controller('maint-secret-1');
    expect(() => ctl.retention(undefined)).toThrow(UnauthorizedException);
    expect(() => ctl.retention('maint-secret-2')).toThrow(
      UnauthorizedException,
    );
    expect(runRetention).not.toHaveBeenCalled();
    await expect(ctl.retention('maint-secret-1')).resolves.toEqual({
      deleted: {},
    });
  });
});

describe('PrivacyService feedback (week 5)', () => {
  const created = new Date('2026-12-21T10:00:00Z');
  const withCreate = () =>
    fakePrisma({
      feedback: {
        create: jest.fn().mockResolvedValue({ id: 'f1', created_at: created }),
      },
    });

  it('saves trimmed feedback with a rating and a bare page path', async () => {
    const prisma = withCreate();
    const result = await service(prisma).saveFeedback('u1', {
      message: '  The budget chart is confusing \u0007 ',
      rating: 3,
      page: '/transactions?search=rent#top',
    });
    expect(prisma.feedback.create).toHaveBeenCalledWith({
      data: {
        user_id: 'u1',
        message: 'The budget chart is confusing',
        rating: 3,
        page: '/transactions',
      },
      select: { id: true, created_at: true },
    });
    expect(result).toEqual({ id: 'f1', createdAt: created.toISOString() });
  });

  it('allows no rating and replaces an odd page with /', async () => {
    const prisma = withCreate();
    await service(prisma).saveFeedback('u1', {
      message: 'Nice',
      page: 'https://evil.example/x',
    });
    expect(prisma.feedback.create.mock.calls[0][0].data).toMatchObject({
      rating: null,
      page: '/',
    });
  });

  it.each([
    [{ message: '   ' }],
    [{ message: 'x'.repeat(2001) }],
    [{ message: 'ok', rating: 6 }],
    [{ message: 'ok', rating: 2.5 }],
    [null],
  ])('rejects bad input %#', async (body) => {
    const prisma = withCreate();
    await expect(
      service(prisma).saveFeedback('u1', body),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.feedback.create).not.toHaveBeenCalled();
  });
});

describe('Account activity (week 7)', () => {
  it("lists only the user's own events, newest first, capped", async () => {
    const prisma = fakePrisma({
      auditEvent: {
        findMany: jest.fn().mockResolvedValue([
          {
            type: 'sign_in',
            detail: 'Chrome on Windows',
            created_at: new Date('2026-12-21T10:00:00Z'),
          },
        ]),
      },
    });
    const rows = await service(prisma).activity('u1');
    expect(prisma.auditEvent.findMany).toHaveBeenCalledWith({
      where: { user_id: 'u1' },
      orderBy: { created_at: 'desc' },
      take: 50,
      select: { type: true, detail: true, created_at: true },
    });
    expect(rows).toEqual([
      {
        type: 'sign_in',
        detail: 'Chrome on Windows',
        at: '2026-12-21T10:00:00.000Z',
      },
    ]);
  });

  it('a failed log write never breaks the action it describes', async () => {
    const create = jest.fn().mockRejectedValue(new Error('db down'));
    await expect(
      recordAudit({ auditEvent: { create } }, 'u1', 'sign_in', 'x'.repeat(200)),
    ).resolves.toBeUndefined();
    expect(create.mock.calls[0][0].data.detail).toHaveLength(120);
  });
});
