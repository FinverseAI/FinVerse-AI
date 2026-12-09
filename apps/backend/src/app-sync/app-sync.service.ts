import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type {
  Device,
  UserFinancialProfile,
  UserTransaction,
} from '@prisma/client';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AiRateLimiter } from '../ai/ai.rate-limit';
import { createDeviceSecret } from './device-secret';
import {
  budgetSplitFromAmounts,
  validateSyncPayload,
  validateSyncProfile,
  type SyncBudgetSplit,
} from './app-sync.validation';

/** A replayed sync key is honoured for 24 hours after the first one. */
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

/** The phone's outbox caps at 500 entries; a sync never carries more. */
const DEVICE_REGISTER_LIMIT = 5;
const DEVICE_REGISTER_WINDOW_MS = 60 * 60 * 1000;

const SYNC_ENDPOINT = 'POST /api/app/sync';

interface ServerProfileShape {
  displayName: string | null;
  monthlyIncome: number | null;
  otherMonthlyIncome: number | null;
  budgetSplit: SyncBudgetSplit | null;
  employmentType: string | null;
  riskTolerance: string | null;
  alreadyInvesting: boolean | null;
  emergencyFundMonths: string | null;
  payday: number | null;
  updatedAt: string | null;
}

interface ServerTransactionShape {
  clientId: string;
  name: string;
  category: string;
  amount: number;
  date: string;
  updatedAt: string;
}

function serverProfileShape(
  profile: UserFinancialProfile | null,
  displayName: string | null,
): ServerProfileShape | null {
  if (!profile) return null;
  const emergency =
    profile.emergency_fund_months === 'zero'
      ? '0'
      : profile.emergency_fund_months === 'one_to_three'
        ? '1-3'
        : profile.emergency_fund_months === 'three_to_six'
          ? '3-6'
          : profile.emergency_fund_months === 'six_plus'
            ? '6+'
            : null;
  return {
    displayName,
    monthlyIncome: Number(profile.monthly_income),
    otherMonthlyIncome:
      profile.other_monthly_income === null
        ? null
        : Number(profile.other_monthly_income),
    budgetSplit: budgetSplitFromAmounts(
      profile.fixed_expenses,
      profile.variable_expenses,
      profile.monthly_savings_target,
    ),
    employmentType:
      profile.employment_type === 'self_employed'
        ? 'self-employed'
        : profile.employment_type,
    // The app sends "moderate"; the server enum is medium.
    riskTolerance:
      profile.risk_tolerance === 'medium' ? 'moderate' : profile.risk_tolerance,
    alreadyInvesting: profile.already_investing,
    emergencyFundMonths: emergency,
    payday: profile.payday,
    updatedAt: profile.updated_at.toISOString(),
  };
}

function serverTransactionShape(
  transaction: UserTransaction,
): ServerTransactionShape {
  return {
    clientId: transaction.client_id as string,
    name: transaction.name,
    category: transaction.category,
    amount: Number(transaction.amount),
    date: transaction.date.toISOString().slice(0, 10),
    updatedAt: transaction.updated_at.toISOString(),
  };
}

@Injectable()
export class AppSyncService {
  // Device registration is unauthenticated, so it is rate-limited
  // per IP: 5/hour. The AiRateLimiter's in-memory backend is correct
  // here — the backend runs as one long-lived process on Render —
  // and the web forwarder passes X-Forwarded-For through so the key
  // is the phone's address, not the web server's.
  private readonly registerLimiter = new AiRateLimiter(
    DEVICE_REGISTER_LIMIT,
    DEVICE_REGISTER_WINDOW_MS,
  );

  constructor(private readonly prisma: PrismaService) {}

  async registerDevice(input: unknown, clientIp: string) {
    if (!this.registerLimiter.allow(`device-register:${clientIp}`)) {
      throw new HttpException(
        {
          message:
            'Too many devices registered from this address. Try again in an hour.',
          code: 'RATE_LIMITED',
          retryAfterSeconds: 3600,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const body =
      input && typeof input === 'object' && !Array.isArray(input)
        ? (input as Record<string, unknown>)
        : {};
    const errors: Record<string, string> = {};
    const text = (value: unknown, max: number): string | null => {
      if (value === undefined || value === null || value === '') return null;
      if (typeof value !== 'string' || value.trim().length > max) return null;
      return value.trim();
    };
    const deviceName = text(body.deviceName, 80);
    if (
      body.deviceName !== undefined &&
      body.deviceName !== null &&
      body.deviceName !== '' &&
      deviceName === null
    )
      errors.deviceName = 'Enter a device name of at most 80 characters.';
    const appVersion = text(body.appVersion, 40);
    const platform = text(body.platform, 40);
    if (Object.keys(errors).length)
      throw new BadRequestException({
        message: 'Please correct the highlighted fields.',
        errors,
      });

    const deviceId = `dev_${randomUUID().replace(/-/g, '')}`;
    const { secret, hash } = createDeviceSecret();
    // The device-scoped owner record: a synthetic User row so the
    // profile/transactions keep their existing User FKs. The email
    // is deterministic from the device id (and therefore unique) and
    // uses a non-routable domain — it is never mailed or signed in
    // with. Until a web pairing links the device to a Google user,
    // the data lives under this owner alone.
    const ownerEmail = `device-${deviceId}@devices.finverse.local`;
    const created = await this.prisma.$transaction(async (tx) => {
      const owner = await tx.user.create({
        data: { email: ownerEmail, name: deviceName },
      });
      const device = await tx.device.create({
        data: {
          device_id: deviceId,
          secret_hash: hash,
          owner_user_id: owner.id,
          device_name: deviceName,
          app_version: appVersion,
          platform,
        },
      });
      return device;
    });
    // The plaintext secret is returned exactly once, here. It is
    // never stored and never returned again.
    return {
      deviceId: created.device_id,
      deviceSecret: secret,
      createdAt: created.created_at.toISOString(),
    };
  }

  /**
   * One sync attempt: revision check → all-or-nothing apply in a
   * single Prisma transaction → bump the revision once. A replayed
   * X-Idempotency-Key returns the stored response instead of
   * re-applying. A conflicting baseRevision applies nothing and
   * returns the full server snapshot with 409 SYNC_CONFLICT.
   */
  async sync(
    device: Device,
    body: unknown,
    idempotencyKey?: string,
  ): Promise<Record<string, unknown>> {
    const payload = validateSyncPayload(body);
    if (payload.deviceId && payload.deviceId !== device.device_id) {
      throw new BadRequestException({
        message: 'Please correct the highlighted fields.',
        errors: { deviceId: 'Send the device ID you registered with.' },
      });
    }
    if (
      idempotencyKey !== undefined &&
      (typeof idempotencyKey !== 'string' ||
        !idempotencyKey.trim() ||
        idempotencyKey.length > 128)
    ) {
      throw new BadRequestException({
        message: 'Please correct the highlighted fields.',
        errors: { idempotencyKey: 'Send a valid idempotency key.' },
      });
    }
    const key = idempotencyKey?.trim() || undefined;

    const outcome = await this.prisma.$transaction(async (tx) => {
      // Serialize concurrent syncs for this device: the row lock
      // makes the revision check and the bump atomic (same pattern
      // as profile.service.ts locking the User row).
      await tx.$queryRaw`SELECT "device_id" FROM "devices" WHERE "device_id" = ${device.device_id} FOR UPDATE`;
      const current = await tx.device.findUnique({
        where: { device_id: device.device_id },
      });
      if (!current)
        throw new UnauthorizedException('Unknown device. Register first.');
      const ownerUserId = current.owner_user_id;
      if (!ownerUserId)
        throw new NotFoundException('This device has no owner record.');
      const existing = await tx.userFinancialProfile.findUnique({
        where: { user_id: ownerUserId },
      });

      // Idempotency replay: the stored response wins, nothing is
      // re-applied. Expired keys (24h) are dropped and may be reused.
      if (key) {
        const stored = await tx.appSyncIdempotencyKey.findFirst({
          where: { device_id: device.device_id, key },
        });
        if (stored) {
          const ageMs = Date.now() - new Date(stored.created_at).getTime();
          if (ageMs < IDEMPOTENCY_TTL_MS) {
            return {
              kind: 'replay' as const,
              status: stored.status,
              body: stored.response as Record<string, unknown>,
            };
          }
          await tx.appSyncIdempotencyKey.deleteMany({
            where: { device_id: device.device_id, key },
          });
        }
      }

      // Conflict: the server moved since the phone last saw it.
      // Checked BEFORE profile validation so a stale phone always
      // learns the server moved (409 + snapshot) instead of getting a
      // 400 for a profile that is only invalid against the old server
      // state. Nothing from this push is applied (all-or-nothing).
      if (payload.baseRevision < current.revision) {
        const snapshot = await this.serverSnapshot(tx, ownerUserId);
        const conflictBody = {
          code: 'SYNC_CONFLICT',
          message: `Server copy is newer (revision ${current.revision}, you sent baseRevision ${payload.baseRevision}).`,
          serverRevision: current.revision,
          serverProfile: snapshot.profile,
          serverTransactions: snapshot.transactions,
        };
        await this.storeIdempotencyResponse(
          tx,
          device.device_id,
          key,
          409,
          conflictBody,
        );
        return { kind: 'conflict' as const, body: conflictBody };
      }

      // Validation runs before any write — and before the key is
      // claimed — so a 400 never burns the idempotency key.
      const validatedProfile =
        payload.rawProfile !== undefined
          ? validateSyncProfile(payload.rawProfile, existing)
          : null;
      if (
        validatedProfile &&
        !existing &&
        Object.keys(validatedProfile.data).length > 0 &&
        validatedProfile.data.monthly_income === undefined
      ) {
        throw new BadRequestException({
          message: 'Please correct the highlighted fields.',
          errors: {
            monthlyIncome: 'Send your monthly income on your first sync.',
          },
        });
      }

      // Apply: profile (partial — omitted fields stay as stored),
      // transaction upserts on (user_id, client_id), tombstones.
      let appliedProfile = false;
      if (validatedProfile) {
        const hasProfileWrites = Object.keys(validatedProfile.data).length > 0;
        appliedProfile =
          hasProfileWrites || validatedProfile.displayName !== undefined;
        if (existing) {
          // An empty profile object ({}) carries no change: Prisma
          // rejects update({ data: {} }), so skip the write.
          if (hasProfileWrites) {
            await tx.userFinancialProfile.update({
              where: { user_id: ownerUserId },
              data: validatedProfile.data as never,
            });
          }
        } else if (hasProfileWrites) {
          await tx.userFinancialProfile.create({
            data: {
              user_id: ownerUserId,
              monthly_income: validatedProfile.data.monthly_income as never,
              fixed_expenses:
                (validatedProfile.data.fixed_expenses as never) ??
                new Prisma.Decimal(0),
              variable_expenses:
                (validatedProfile.data.variable_expenses as never) ??
                new Prisma.Decimal(0),
              monthly_savings_target:
                (validatedProfile.data.monthly_savings_target as never) ??
                new Prisma.Decimal(0),
              already_investing:
                (validatedProfile.data.already_investing as boolean) ?? false,
              onboarding_completed: false,
              ...validatedProfile.data,
            } as never,
          });
        }
        if (validatedProfile.displayName !== undefined) {
          await tx.user.update({
            where: { id: ownerUserId },
            data: { name: validatedProfile.displayName },
          });
        }
      }

      for (const entry of payload.upsertedTransactions) {
        await tx.userTransaction.upsert({
          where: {
            user_id_client_id: {
              user_id: ownerUserId,
              client_id: entry.clientId,
            },
          },
          update: {
            name: entry.name,
            amount: entry.amount,
            date: entry.date,
            category: entry.category,
            // A re-sent record revives a tombstone.
            deleted_at: null,
          },
          create: {
            user_id: ownerUserId,
            client_id: entry.clientId,
            name: entry.name,
            amount: entry.amount,
            date: entry.date,
            category: entry.category,
          },
        });
      }

      let deleted = 0;
      if (payload.deletedTransactionIds.length) {
        const tombstoned = await tx.userTransaction.updateMany({
          where: {
            user_id: ownerUserId,
            client_id: { in: payload.deletedTransactionIds },
            deleted_at: null,
          },
          data: { deleted_at: new Date() },
        });
        deleted = tombstoned.count;
      }

      const revision = current.revision + 1;
      await tx.device.update({
        where: { device_id: device.device_id },
        data: { revision },
      });

      const refreshed = await tx.userFinancialProfile.findUnique({
        where: { user_id: ownerUserId },
      });
      const owner = await tx.user.findUnique({
        where: { id: ownerUserId },
        select: { name: true },
      });
      const successBody = {
        revision,
        applied: {
          profile: appliedProfile,
          upserted: payload.upsertedTransactions.length,
          deleted,
        },
        serverProfile: serverProfileShape(refreshed, owner?.name ?? null),
        serverTransactions: [],
      };
      await this.storeIdempotencyResponse(
        tx,
        device.device_id,
        key,
        200,
        successBody,
      );
      return { kind: 'applied' as const, body: successBody };
    });

    if (outcome.kind === 'replay') {
      if (outcome.status === 409) throw new ConflictException(outcome.body);
      return outcome.body;
    }
    if (outcome.kind === 'conflict') throw new ConflictException(outcome.body);
    return outcome.body;
  }

  async deleteDevice(device: Device) {
    await this.prisma.device.delete({
      where: { device_id: device.device_id },
    });
    // The owner User row and its data stay: revoking a lost phone
    // must not wipe the data a future pairing could recover.
    return { deleted: true };
  }

  private async serverSnapshot(
    tx: Prisma.TransactionClient,
    ownerUserId: string,
  ) {
    const [profile, owner, transactions] = await Promise.all([
      tx.userFinancialProfile.findUnique({
        where: { user_id: ownerUserId },
      }),
      tx.user.findUnique({
        where: { id: ownerUserId },
        select: { name: true },
      }),
      tx.userTransaction.findMany({
        where: {
          user_id: ownerUserId,
          deleted_at: null,
          client_id: { not: null },
        },
        orderBy: [{ date: 'asc' }, { created_at: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return {
      profile: serverProfileShape(profile, owner?.name ?? null),
      transactions: transactions.map(serverTransactionShape),
    };
  }

  private async storeIdempotencyResponse(
    tx: Prisma.TransactionClient,
    deviceId: string,
    key: string | undefined,
    status: number,
    body: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null> {
    if (!key) return null;
    try {
      await tx.appSyncIdempotencyKey.create({
        data: {
          device_id: deviceId,
          key,
          endpoint: SYNC_ENDPOINT,
          response: body as never,
          status,
        },
      });
      return null;
    } catch (error) {
      // Two replays raced the check: the UNIQUE(device_id, key)
      // backstop fired. Return the winner's stored response.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const stored = await tx.appSyncIdempotencyKey.findFirst({
          where: { device_id: deviceId, key },
        });
        if (stored)
          return {
            status: stored.status,
            body: stored.response as Record<string, unknown>,
          };
      }
      throw error;
    }
  }
}
