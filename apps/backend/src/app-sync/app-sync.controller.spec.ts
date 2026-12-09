import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AppSyncModule } from './app-sync.module';
import { hashDeviceSecret } from './device-secret';

const TX_ID = '550e8400-e29b-41d4-a716-446655440000';

/**
 * Route-level checks for the app-sync controller with a mocked
 * PrismaService: the register route is public, sync/delete go
 * through the real DeviceGuard (bad secret → 401), and the service
 * runs against the mocked delegates.
 */
describe('AppSyncController', () => {
  let app: INestApplication;
  const deviceRow = {
    device_id: 'dev_abc123',
    secret_hash: hashDeviceSecret('phone-secret'),
    owner_user_id: 'owner-1',
    device_name: 'Pixel',
    app_version: '1.5.0',
    platform: 'android',
    revision: 0,
    created_at: new Date('2026-12-09T00:00:00.000Z'),
    updated_at: new Date('2026-12-09T00:00:00.000Z'),
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    device: {
      findUnique: jest.fn().mockResolvedValue(deviceRow),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn().mockResolvedValue({}),
    },
    user: {
      create: jest.fn(),
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
    },
    userFinancialProfile: {
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
    },
    userTransaction: {
      upsert: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    appSyncIdempotencyKey: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn(),
    },
  };
  const prisma = {
    ...tx,
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [PrismaModule, AppSyncModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('POST /api/app/devices registers a device and returns the secret once', async () => {
    tx.user.create.mockResolvedValue({ id: 'owner-9' });
    tx.device.create.mockImplementation(async ({ data }: any) => ({
      ...data,
      created_at: new Date('2026-12-09T00:00:00.000Z'),
    }));
    const response = await request(app.getHttpServer())
      .post('/api/app/devices')
      .send({ deviceName: 'Pixel', appVersion: '1.5.0', platform: 'android' })
      .expect(201);
    expect(response.body.deviceId).toMatch(/^dev_/);
    expect(typeof response.body.deviceSecret).toBe('string');
    expect(response.body.createdAt).toBeDefined();
  });

  it('POST /api/app/sync without device headers is 401', async () => {
    await request(app.getHttpServer())
      .post('/api/app/sync')
      .send({ baseRevision: 0 })
      .expect(401);
  });

  it('POST /api/app/sync with a bad secret is 401', async () => {
    await request(app.getHttpServer())
      .post('/api/app/sync')
      .set('X-Device-Id', 'dev_abc123')
      .set('X-Device-Secret', 'wrong-secret')
      .send({ baseRevision: 0 })
      .expect(401);
  });

  it('POST /api/app/sync with a valid token applies the delta', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/app/sync')
      .set('X-Device-Id', 'dev_abc123')
      .set('X-Device-Secret', 'phone-secret')
      .set('X-Idempotency-Key', 'key-http-1')
      .send({
        baseRevision: 0,
        profile: { monthlyIncome: 90000 },
        upsertedTransactions: [
          {
            clientId: TX_ID,
            name: 'Dinner with friends',
            category: 'Food & Dining',
            amount: -950,
            date: '2026-12-05',
          },
        ],
      })
      .expect(200);
    expect(response.body.revision).toBe(1);
    expect(response.body.applied).toEqual({
      profile: true,
      upserted: 1,
      deleted: 0,
    });
  });

  it('DELETE /api/app/devices/:deviceId revokes only the authed device', async () => {
    await request(app.getHttpServer())
      .delete('/api/app/devices/dev_someone-else')
      .set('X-Device-Id', 'dev_abc123')
      .set('X-Device-Secret', 'phone-secret')
      .expect(403);
    const response = await request(app.getHttpServer())
      .delete('/api/app/devices/dev_abc123')
      .set('X-Device-Id', 'dev_abc123')
      .set('X-Device-Secret', 'phone-secret')
      .expect(200);
    expect(response.body).toEqual({ deleted: true });
  });
});
