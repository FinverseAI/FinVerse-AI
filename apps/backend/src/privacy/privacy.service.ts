import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AUDIT_LIST_LIMIT, recordAudit } from './audit';
import { POLICY_VERSION, RETENTION_DAYS } from './privacy.constants';

const DAY_MS = 24 * 60 * 60 * 1000;
const FEEDBACK_MAX_LENGTH = 2000;

/** Drop invisible control characters, keeping tabs and line breaks. */
function stripControlCharacters(text: string): string {
  // Walks UTF-16 code units: control characters are single units, and
  // both halves of an emoji's surrogate pair are kept untouched.
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 32 && code !== 127)
    )
      out += text[i];
  }
  return out;
}

/**
 * Week 3 (20 Dec 2026): consent records, "download my data", and the
 * retention job. See docs/data-map.md for what each table holds.
 */
@Injectable()
export class PrivacyService {
  constructor(private readonly prisma: PrismaService) {}

  async consentStatus(userId: string) {
    const record = await this.prisma.consentRecord.findUnique({
      where: {
        user_id_policy_version: {
          user_id: userId,
          policy_version: POLICY_VERSION,
        },
      },
    });
    return {
      policyVersion: POLICY_VERSION,
      accepted: record !== null,
      acceptedAt: record?.accepted_at.toISOString() ?? null,
    };
  }

  /**
   * Record acceptance of the CURRENT version only: accepting an old
   * version (a stale tab) would claim consent to text the user did not
   * see. Accepting twice keeps the first timestamp.
   */
  async acceptConsent(userId: string, policyVersion: unknown) {
    if (policyVersion !== POLICY_VERSION) {
      throw new BadRequestException(
        'That policy version is not current. Reload the page and review the latest version.',
      );
    }
    await this.prisma.consentRecord.upsert({
      where: {
        user_id_policy_version: {
          user_id: userId,
          policy_version: POLICY_VERSION,
        },
      },
      create: { user_id: userId, policy_version: POLICY_VERSION },
      update: {},
    });
    return this.consentStatus(userId);
  }

  /**
   * Everything FinVerse stores about the user, as one JSON document.
   * Secrets are left out on purpose: password hashes, session and OAuth
   * tokens, the 2FA secret and backup codes, and device secrets would
   * be dangerous in a downloaded file and are not "the user's data" in
   * any useful sense.
   */
  async exportData(userId: string) {
    const own = { where: { user_id: userId } };
    const [
      user,
      sessions,
      accounts,
      consents,
      financialProfile,
      onboarding,
      readinessHistory,
      categorisationRules,
      goals,
      goalContributions,
      bills,
      monthlyPlan,
      billPayments,
      transactions,
      devices,
      holdings,
      watchlist,
      paymentOrders,
      walletLedger,
      subscriptions,
      refunds,
      payouts,
      guardrailChecks,
      companionUpdates,
      companionMessages,
      companionMemories,
      aiUsageDays,
      feedback,
      recurringTransactions,
      auditEvents,
    ] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          emailVerified: true,
          image: true,
          twoFactorEnabled: true,
          createdAt: true,
        },
      }),
      this.prisma.session.findMany({
        where: { userId },
        select: {
          createdAt: true,
          expiresAt: true,
          ipAddress: true,
          userAgent: true,
        },
      }),
      this.prisma.account.findMany({
        where: { userId },
        select: { providerId: true, createdAt: true },
      }),
      this.prisma.consentRecord.findMany(own),
      this.prisma.userFinancialProfile.findMany(own),
      this.prisma.onboardingProgress.findMany(own),
      this.prisma.readinessScoreHistory.findMany(own),
      this.prisma.categorisationRule.findMany(own),
      this.prisma.userGoal.findMany({
        ...own,
        include: { milestoneEvents: true },
      }),
      this.prisma.userGoalContribution.findMany(own),
      this.prisma.userBill.findMany(own),
      this.prisma.monthlyPlanAllocation.findMany(own),
      this.prisma.userBillPayment.findMany(own),
      this.prisma.userTransaction.findMany(own),
      this.prisma.device.findMany({
        where: { owner_user_id: userId },
        omit: { secret_hash: true },
      }),
      this.prisma.userHolding.findMany(own),
      this.prisma.watchlistItem.findMany(own),
      this.prisma.paymentOrder.findMany({
        ...own,
        include: { payments: true },
      }),
      this.prisma.walletLedger.findMany(own),
      this.prisma.subscription.findMany({
        ...own,
        include: { payments: true },
      }),
      this.prisma.refund.findMany(own),
      this.prisma.payout.findMany(own),
      this.prisma.guardrailCheck.findMany(own),
      this.prisma.companionUpdate.findMany(own),
      this.prisma.companionMessage.findMany(own),
      this.prisma.companionMemory.findMany(own),
      this.prisma.aiUsageDaily.findMany(own),
      this.prisma.feedback.findMany(own),
      this.prisma.recurringTransaction.findMany(own),
      this.prisma.auditEvent.findMany({
        ...own,
        orderBy: { created_at: 'desc' },
      }),
    ]);
    await recordAudit(this.prisma, userId, 'data_exported');
    return {
      exportedAt: new Date().toISOString(),
      format: 'finverse-export/1',
      note: 'Everything FinVerse stores about you. Passwords, sign-in tokens and two-step secrets are left out for your safety.',
      user,
      sessions,
      signInMethods: accounts,
      consents,
      financialProfile,
      onboarding,
      readinessHistory,
      categorisationRules,
      goals,
      goalContributions,
      bills,
      monthlyPlan,
      billPayments,
      transactions,
      devices,
      holdings,
      watchlist,
      paymentOrders,
      walletLedger,
      subscriptions,
      refunds,
      payouts,
      aiAccuracyChecks: guardrailChecks,
      companionUpdates,
      companionMessages,
      companionMemories,
      aiUsageDays,
      feedback,
      recurringTransactions,
      accountActivity: auditEvents,
    };
  }

  /**
   * Week 5: save one piece of beta feedback. The message is required
   * (1-2000 characters after trimming), the rating optional (1-5), and
   * the page is kept as a bare app path so no query string (which could
   * hold search terms) is stored.
   */
  async saveFeedback(userId: string, body: unknown) {
    const input =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const message =
      typeof input.message === 'string'
        ? stripControlCharacters(input.message).trim()
        : '';
    if (message.length < 1 || message.length > FEEDBACK_MAX_LENGTH)
      throw new BadRequestException(
        `Write your feedback in 1 to ${FEEDBACK_MAX_LENGTH} characters.`,
      );
    let rating: number | null = null;
    if (input.rating !== undefined && input.rating !== null) {
      if (
        typeof input.rating !== 'number' ||
        !Number.isInteger(input.rating) ||
        input.rating < 1 ||
        input.rating > 5
      )
        throw new BadRequestException(
          'The rating must be a whole number from 1 to 5.',
        );
      rating = input.rating;
    }
    const path =
      typeof input.page === 'string' ? input.page.split(/[?#]/)[0] : '';
    const page = /^\/[A-Za-z0-9/_-]{0,199}$/.test(path) ? path : '/';
    const saved = await this.prisma.feedback.create({
      data: { user_id: userId, message, rating, page },
      select: { id: true, created_at: true },
    });
    return { id: saved.id, createdAt: saved.created_at.toISOString() };
  }

  /**
   * Week 7: the user's recent account activity for Settings, newest
   * first. Only type, summary and time; nothing about other users.
   */
  async activity(userId: string) {
    const rows = await this.prisma.auditEvent.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      take: AUDIT_LIST_LIMIT,
      select: { type: true, detail: true, created_at: true },
    });
    return rows.map((row) => ({
      type: row.type,
      detail: row.detail,
      at: row.created_at.toISOString(),
    }));
  }

  /** Delete rows past their retention period. Returns counts per table. */
  async runRetention(now: Date = new Date()) {
    const before = (days: number) => new Date(now.getTime() - days * DAY_MS);
    const [
      guardrailChecks,
      companionRuns,
      companionUpdates,
      companionMessages,
      idempotencyKeys,
      appSyncIdempotencyKeys,
      expiredVerifications,
      aiUsageDays,
      auditEvents,
      reconciliationRuns,
    ] = await Promise.all([
      this.prisma.guardrailCheck.deleteMany({
        where: { created_at: { lt: before(RETENTION_DAYS.guardrailChecks) } },
      }),
      this.prisma.companionRun.deleteMany({
        where: { created_at: { lt: before(RETENTION_DAYS.companionRuns) } },
      }),
      this.prisma.companionUpdate.deleteMany({
        where: {
          created_at: { lt: before(RETENTION_DAYS.companionUpdates) },
        },
      }),
      this.prisma.companionMessage.deleteMany({
        where: {
          created_at: { lt: before(RETENTION_DAYS.companionMessages) },
        },
      }),
      this.prisma.idempotencyKey.deleteMany({
        where: { created_at: { lt: before(RETENTION_DAYS.idempotencyKeys) } },
      }),
      this.prisma.appSyncIdempotencyKey.deleteMany({
        where: {
          created_at: { lt: before(RETENTION_DAYS.appSyncIdempotencyKeys) },
        },
      }),
      this.prisma.verification.deleteMany({
        where: { expiresAt: { lt: now } },
      }),
      this.prisma.aiUsageDaily.deleteMany({
        where: { day: { lt: before(RETENTION_DAYS.aiUsageDays) } },
      }),
      this.prisma.auditEvent.deleteMany({
        where: { created_at: { lt: before(RETENTION_DAYS.auditEvents) } },
      }),
      this.prisma.reconciliationRun.deleteMany({
        where: { ran_at: { lt: before(RETENTION_DAYS.reconciliationRuns) } },
      }),
    ]);
    return {
      ranAt: now.toISOString(),
      deleted: {
        guardrailChecks: guardrailChecks.count,
        companionRuns: companionRuns.count,
        companionUpdates: companionUpdates.count,
        companionMessages: companionMessages.count,
        idempotencyKeys: idempotencyKeys.count,
        appSyncIdempotencyKeys: appSyncIdempotencyKeys.count,
        expiredVerifications: expiredVerifications.count,
        aiUsageDays: aiUsageDays.count,
        auditEvents: auditEvents.count,
        reconciliationRuns: reconciliationRuns.count,
      },
    };
  }
}
