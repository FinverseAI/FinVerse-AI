import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppSyncService } from './app-sync.service';
import { hashDeviceSecret, verifyDeviceSecret } from './device-secret';

const TX_ID = '550e8400-e29b-41d4-a716-446655440000';
const TX_ID_2 = '550e8400-e29b-41d4-a716-446655440001';

function buildPrisma() {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    device: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    user: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    userFinancialProfile: {
      findUnique: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    userTransaction: {
      upsert: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn(),
    },
    appSyncIdempotencyKey: {
      findFirst: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const prisma = {
    ...tx,
    // Runs the callback against this same mock, so both writes in a
    // service transaction hit the mocked delegates.
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) =>
      fn(tx),
    ),
  };
  return { tx, prisma };
}

describe('AppSyncService', () => {
  let tx: ReturnType<typeof buildPrisma>['tx'];
  let prisma: ReturnType<typeof buildPrisma>['prisma'];
  let service: AppSyncService;

  const deviceRow = (revision = 0) => ({
    device_id: 'dev_abc123',
    secret_hash: hashDeviceSecret('phone-secret'),
    owner_user_id: 'owner-1',
    device_name: 'Pixel',
    app_version: '1.5.0',
    platform: 'android',
    revision,
    created_at: new Date('2026-12-09T00:00:00.000Z'),
    updated_at: new Date('2026-12-09T00:00:00.000Z'),
  });

  beforeEach(() => {
    ({ tx, prisma } = buildPrisma());
    service = new AppSyncService(prisma as unknown as PrismaService);
    jest.clearAllMocks();
    tx.userFinancialProfile.findUnique.mockResolvedValue(null);
    tx.user.findUnique.mockResolvedValue(null);
    tx.userTransaction.updateMany.mockResolvedValue({ count: 0 });
    tx.userTransaction.findMany.mockResolvedValue([]);
    tx.appSyncIdempotencyKey.findFirst.mockResolvedValue(null);
    tx.appSyncIdempotencyKey.create.mockResolvedValue({});
  });

  describe('registerDevice', () => {
    it('creates a device-scoped owner and returns the secret once, hashed at rest', async () => {
      tx.user.create.mockResolvedValue({ id: 'owner-9' });
      tx.device.create.mockImplementation(async ({ data }: any) => ({
        ...data,
        created_at: new Date('2026-12-09T00:00:00.000Z'),
      }));
      const result = await service.registerDevice(
        { deviceName: 'Pixel', appVersion: '1.5.0', platform: 'android' },
        '203.0.113.7',
      );
      expect(result.deviceId).toMatch(/^dev_[0-9a-f]{32}$/);
      expect(typeof result.deviceSecret).toBe('string');
      expect(result.deviceSecret.length).toBeGreaterThan(20);
      expect(tx.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            email: `device-${result.deviceId}@devices.finverse.local`,
          }),
        }),
      );
      const stored = tx.device.create.mock.calls[0][0].data;
      expect(stored.device_id).toBe(result.deviceId);
      expect(stored.secret_hash).not.toBe(result.deviceSecret);
      expect(stored.secret_hash).toMatch(/^scrypt\$/);
      expect(verifyDeviceSecret(result.deviceSecret, stored.secret_hash)).toBe(
        true,
      );
    });

    it('rate-limits registration to 5/hour per IP', async () => {
      tx.user.create.mockResolvedValue({ id: 'owner-9' });
      tx.device.create.mockImplementation(async ({ data }: any) => ({
        ...data,
        created_at: new Date(),
      }));
      for (let attempt = 0; attempt < 5; attempt++) {
        await service.registerDevice({ deviceName: 'Pixel' }, '203.0.113.7');
      }
      let rateLimitError: unknown;
      try {
        await service.registerDevice({ deviceName: 'Pixel' }, '203.0.113.7');
      } catch (error) {
        rateLimitError = error;
      }
      expect(rateLimitError).toBeInstanceOf(HttpException);
      expect((rateLimitError as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
      expect(tx.user.create).toHaveBeenCalledTimes(5);
    });
  });

  describe('sync', () => {
    const syncTx = {
      clientId: TX_ID,
      name: 'Dinner with friends',
      category: 'Food & Dining',
      amount: -950,
      date: '2026-12-05',
    };

    it('applies a first sync, derives amounts from the split, and bumps the revision once', async () => {
      const device = deviceRow(0);
      tx.device.findUnique.mockResolvedValue(device);
      tx.userFinancialProfile.create.mockResolvedValue({});
      tx.userTransaction.upsert.mockResolvedValue({});

      const result = await service.sync(
        device as never,
        {
          baseRevision: 0,
          profile: {
            monthlyIncome: 90000,
            budgetSplit: { needs: 50, wants: 30, savings: 20 },
          },
          upsertedTransactions: [syncTx],
        },
        'key-1',
      );

      expect(result.revision).toBe(1);
      expect(result.applied).toEqual({
        profile: true,
        upserted: 1,
        deleted: 0,
      });
      expect(result.serverTransactions).toEqual([]);
      const created = tx.userFinancialProfile.create.mock.calls[0][0].data;
      expect(String(created.monthly_income)).toBe('90000');
      expect(String(created.fixed_expenses)).toBe('45000');
      expect(String(created.variable_expenses)).toBe('27000');
      expect(String(created.monthly_savings_target)).toBe('18000');
      expect(tx.userTransaction.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            user_id_client_id: { user_id: 'owner-1', client_id: TX_ID },
          },
        }),
      );
      expect(tx.device.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { device_id: 'dev_abc123' },
          data: { revision: 1 },
        }),
      );
      expect(tx.appSyncIdempotencyKey.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ key: 'key-1', status: 200 }),
        }),
      );
    });

    it('replays an idempotency key with the stored response and applies nothing twice', async () => {
      const device = deviceRow(0);
      tx.device.findUnique.mockResolvedValue(device);
      tx.userFinancialProfile.create.mockResolvedValue({});
      tx.userTransaction.upsert.mockResolvedValue({});

      const first = await service.sync(
        device as never,
        { baseRevision: 0, upsertedTransactions: [syncTx] },
        'key-replay',
      );
      expect(first.revision).toBe(1);
      expect(tx.userTransaction.upsert).toHaveBeenCalledTimes(1);

      tx.appSyncIdempotencyKey.findFirst.mockResolvedValue({
        device_id: 'dev_abc123',
        key: 'key-replay',
        endpoint: 'POST /api/app/sync',
        response: first,
        status: 200,
        created_at: new Date(),
      });
      const second = await service.sync(
        device as never,
        { baseRevision: 0, upsertedTransactions: [syncTx] },
        'key-replay',
      );
      expect(second).toEqual(first);
      expect(tx.userTransaction.upsert).toHaveBeenCalledTimes(1);
      expect(tx.appSyncIdempotencyKey.create).toHaveBeenCalledTimes(1);
    });

    it('rejects a conflicting baseRevision with the full server snapshot and applies zero rows', async () => {
      const device = deviceRow(45);
      tx.device.findUnique.mockResolvedValue(device);
      tx.userFinancialProfile.findUnique.mockResolvedValue({
        user_id: 'owner-1',
        monthly_income: new Prisma.Decimal(95000),
        other_monthly_income: null,
        fixed_expenses: new Prisma.Decimal(47500),
        variable_expenses: new Prisma.Decimal(28500),
        monthly_savings_target: new Prisma.Decimal(19000),
        employment_type: 'salaried',
        risk_tolerance: 'medium',
        already_investing: false,
        emergency_fund_months: 'one_to_three',
        payday: 1,
        updated_at: new Date('2026-12-05T09:02:00.000Z'),
      });
      tx.user.findUnique.mockResolvedValue({ name: 'Vidish' });
      tx.userTransaction.findMany.mockResolvedValue([
        {
          id: 'tx-1',
          user_id: 'owner-1',
          client_id: TX_ID,
          name: 'Dinner with friends',
          category: 'Food & Dining',
          amount: new Prisma.Decimal(-950),
          date: new Date('2026-12-05T00:00:00.000Z'),
          created_at: new Date('2026-12-05T09:02:00.000Z'),
          updated_at: new Date('2026-12-05T09:02:00.000Z'),
          deleted_at: null,
        },
      ]);

      let thrown: unknown;
      try {
        await service.sync(
          device as never,
          {
            baseRevision: 42,
            profile: { monthlyIncome: 90000 },
            upsertedTransactions: [syncTx],
            deletedTransactionIds: [TX_ID_2],
          },
          'key-conflict',
        );
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ConflictException);
      const body = (thrown as ConflictException).getResponse() as Record<
        string,
        any
      >;
      expect(body.code).toBe('SYNC_CONFLICT');
      expect(body.serverRevision).toBe(45);
      expect(body.serverProfile.monthlyIncome).toBe(95000);
      expect(body.serverProfile.budgetSplit).toEqual({
        needs: 50,
        wants: 30,
        savings: 20,
      });
      expect(body.serverProfile.riskTolerance).toBe('moderate');
      expect(body.serverTransactions).toHaveLength(1);
      expect(body.serverTransactions[0].clientId).toBe(TX_ID);
      expect(body.serverTransactions[0].amount).toBe(-950);
      // Zero rows applied.
      expect(tx.userFinancialProfile.update).not.toHaveBeenCalled();
      expect(tx.userFinancialProfile.create).not.toHaveBeenCalled();
      expect(tx.userTransaction.upsert).not.toHaveBeenCalled();
      expect(tx.userTransaction.updateMany).not.toHaveBeenCalled();
      expect(tx.device.update).not.toHaveBeenCalled();
      // The conflict itself is stored, so a replay returns it.
      expect(tx.appSyncIdempotencyKey.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ key: 'key-conflict', status: 409 }),
        }),
      );
    });

    it('soft-deletes tombstones and excludes them from later snapshots', async () => {
      const device = deviceRow(3);
      tx.device.findUnique.mockResolvedValue(device);
      tx.userTransaction.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.sync(
        device as never,
        { baseRevision: 3, deletedTransactionIds: [TX_ID] },
        'key-tombstone',
      );
      expect(result.applied).toEqual({
        profile: false,
        upserted: 0,
        deleted: 1,
      });
      expect(tx.userTransaction.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            user_id: 'owner-1',
            client_id: { in: [TX_ID] },
            deleted_at: null,
          }),
          data: { deleted_at: expect.any(Date) },
        }),
      );

      // A later conflict snapshot must not resurrect the tombstone:
      // the query filters deleted_at and only returns clientId rows.
      tx.device.findUnique.mockResolvedValue(deviceRow(4));
      tx.userTransaction.findMany.mockResolvedValue([]);
      let thrown: unknown;
      try {
        await service.sync(device as never, { baseRevision: 3 }, 'key-2');
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ConflictException);
      expect(tx.userTransaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            user_id: 'owner-1',
            deleted_at: null,
            client_id: { not: null },
          }),
        }),
      );
    });

    it('leaves omitted profile fields untouched on a partial update', async () => {
      const device = deviceRow(7);
      tx.device.findUnique.mockResolvedValue(device);
      tx.userFinancialProfile.findUnique.mockResolvedValue({
        user_id: 'owner-1',
        monthly_income: new Prisma.Decimal(90000),
        other_monthly_income: null,
        fixed_expenses: new Prisma.Decimal(45000),
        variable_expenses: new Prisma.Decimal(27000),
        monthly_savings_target: new Prisma.Decimal(18000),
        employment_type: 'salaried',
        risk_tolerance: 'medium',
        already_investing: false,
        emergency_fund_months: 'one_to_three',
        payday: 1,
        updated_at: new Date('2026-12-05T09:02:00.000Z'),
      });
      tx.userFinancialProfile.update.mockResolvedValue({});

      const result = await service.sync(device as never, {
        baseRevision: 7,
        profile: { payday: 15 },
      });
      expect(result.revision).toBe(8);
      expect(tx.userFinancialProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user_id: 'owner-1' },
          data: { payday: 15 },
        }),
      );
      const data = tx.userFinancialProfile.update.mock.calls[0][0].data;
      expect(data).not.toHaveProperty('monthly_income');
      expect(data).not.toHaveProperty('fixed_expenses');
    });

    it('rejects a first profile sync with no monthly income', async () => {
      const device = deviceRow(0);
      tx.device.findUnique.mockResolvedValue(device);
      await expect(
        service.sync(device as never, {
          baseRevision: 0,
          profile: { payday: 1 },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.userFinancialProfile.create).not.toHaveBeenCalled();
    });

    it('rejects a body deviceId that does not match the authed device', async () => {
      const device = deviceRow(0);
      await expect(
        service.sync(device as never, {
          baseRevision: 0,
          deviceId: 'dev_someone-else',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.$queryRaw).not.toHaveBeenCalled();
    });

    it('does not burn the idempotency key on a validation failure', async () => {
      const device = deviceRow(0);
      tx.device.findUnique.mockResolvedValue(device);
      await expect(
        service.sync(
          device as never,
          {
            baseRevision: 0,
            upsertedTransactions: [
              { ...syncTx, amount: 950 },
            ],
          },
          'key-bad',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.appSyncIdempotencyKey.create).not.toHaveBeenCalled();
    });
  });

  describe('deleteDevice', () => {
    it('deletes only the device row, keeping the owner data', async () => {
      tx.device.delete.mockResolvedValue({});
      await expect(
        service.deleteDevice(deviceRow(2) as never),
      ).resolves.toEqual({ deleted: true });
      expect(tx.device.delete).toHaveBeenCalledWith({
        where: { device_id: 'dev_abc123' },
      });
      // No user delete: revoking a phone must not wipe its data.
      expect(tx.user.create).not.toHaveBeenCalled();
    });
  });
});
