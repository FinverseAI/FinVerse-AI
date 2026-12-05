import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createServerlessHandler } from '../serverless-handler';
import { SessionGuard } from '../auth/session.guard';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';

describe('protected financial profile HTTP endpoints', () => {
  let app: INestApplication;
  const originalFetch = global.fetch;
  const tx = {
    $queryRaw: jest.fn(),
    userFinancialProfile: { findUnique: jest.fn(), upsert: jest.fn() },
    userGoal: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    userGoalContribution: { findMany: jest.fn() },
    // Goal milestone events (item 5) and monthly plan rows (item 3).
    goalMilestoneEvent: { findMany: jest.fn() },
    monthlyPlanAllocation: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    user: { findUnique: jest.fn() },
  };
  const payload = {
    employment_type: 'salaried',
    monthly_income: '1000',
    fixed_expenses: '300',
    variable_expenses: '200',
    current_savings: '100',
    monthly_savings_target: '100',
    investment_experience: 'none',
    risk_tolerance: 'low',
    already_investing: false,
    emergency_fund_months: '0',
    goals: [
      {
        name: 'Savings',
        target_amount: '100',
        target_date: '2027-12-31',
        priority: 'low',
      },
    ],
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ProfileController],
      providers: [
        ProfileService,
        SessionGuard,
        {
          provide: ConfigService,
          useValue: { get: () => 'http://localhost:3000' },
        },
        {
          provide: PrismaService,
          useValue: {
            ...tx,
            $transaction: async (
              callback: (db: typeof tx) => Promise<unknown>,
            ) => callback(tx),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => {
    global.fetch = originalFetch;
    await app.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    tx.user.findUnique.mockResolvedValue(null);
    tx.userFinancialProfile.findUnique.mockResolvedValue(null);
    tx.userGoal.findMany.mockResolvedValue([]);
    tx.userGoal.findFirst.mockResolvedValue(null);
    tx.userGoal.updateMany.mockResolvedValue({ count: 1 });
    tx.userGoalContribution.findMany.mockResolvedValue([]);
    tx.goalMilestoneEvent.findMany.mockResolvedValue([]);
    tx.monthlyPlanAllocation.findMany.mockResolvedValue([]);
    tx.monthlyPlanAllocation.deleteMany.mockResolvedValue({ count: 0 });
    tx.monthlyPlanAllocation.createMany.mockResolvedValue({ count: 0 });
    global.fetch = jest.fn(() =>
      Promise.resolve(
        Response.json({
          user: { id: 'authenticated-owner' },
          session: { expiresAt: new Date(Date.now() + 60000).toISOString() },
        }),
      ),
    );
  });

  it('protects GET, POST, and PUT with the session guard', async () => {
    await request(app.getHttpServer()).get('/api/profile').expect(401);
    await request(app.getHttpServer())
      .post('/api/onboarding')
      .send(payload)
      .expect(401);
    await request(app.getHttpServer())
      .put('/api/profile')
      .send(payload)
      .expect(401);
    expect(tx.user.findUnique).not.toHaveBeenCalled();
  });

  it('ignores a query-string user ID and returns the authenticated user state without caching', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/profile?user_id=someone-else')
      .set('Cookie', 'session=signed')
      .expect(200);
    expect(response.body).toEqual({
      profile: null,
      goals: [],
      onboarding_completed: false,
      onboardingData: null,
      onboardingStep: 0,
      preferences: null,
    });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(tx.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'authenticated-owner' } }),
    );
  });

  it('rejects a body user ID before writing anything', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/onboarding')
      .set('Cookie', 'session=signed')
      .set('Origin', 'http://localhost:3000')
      .send({ ...payload, user_id: 'someone-else' })
      .expect(400);
    expect(response.body.errors.user_id).toBeDefined();
    expect(tx.userFinancialProfile.upsert).not.toHaveBeenCalled();
  });

  it('returns 201 on onboarding and scopes every write to the authenticated user', async () => {
    await request(app.getHttpServer())
      .post('/api/onboarding')
      .set('Cookie', 'session=signed')
      .set('Origin', 'http://localhost:3000')
      .send(payload)
      .expect(201);
    expect(tx.userFinancialProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { user_id: 'authenticated-owner' } }),
    );
    expect(tx.userGoal.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'authenticated-owner' },
    });
  });

  it.each([false, true])(
    'parses onboarding goals through the Netlify serverless transport (base64: %s)',
    async (isBase64Encoded) => {
      const handler = createServerlessHandler(app);
      const response = (await handler(
        {
          httpMethod: 'POST',
          path: '/api/onboarding',
          headers: {
            'content-type': 'application/json',
            cookie: 'session=signed',
            origin: 'http://localhost:3000',
          },
          body: isBase64Encoded
            ? Buffer.from(JSON.stringify(payload)).toString('base64')
            : JSON.stringify(payload),
          isBase64Encoded,
          requestContext: { identity: { sourceIp: '127.0.0.1' } },
        },
        {},
      )) as { statusCode: number; body: string };

      expect(JSON.parse(response.body)).not.toHaveProperty('errors');
      expect(response.statusCode).toBe(201);
      expect(tx.userGoal.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Savings',
          target_date: new Date('2027-12-31T00:00:00Z'),
          user_id: 'authenticated-owner',
        }),
      });
    },
  );

  it.each([
    ['invalid JSON', '{"goals":', 400],
    ['oversized JSON', JSON.stringify({ padding: 'x'.repeat(102401) }), 413],
  ])(
    'rejects %s through the Netlify transport before writing',
    async (_label, body, status) => {
      const handler = createServerlessHandler(app);
      const response = (await handler(
        {
          httpMethod: 'POST',
          path: '/api/onboarding',
          headers: {
            'content-type': 'application/json',
            cookie: 'session=signed',
            origin: 'http://localhost:3000',
          },
          body,
          isBase64Encoded: false,
          requestContext: { identity: { sourceIp: '127.0.0.1' } },
        },
        {},
      )) as { statusCode: number };

      expect(response.statusCode).toBe(status);
      expect(tx.userFinancialProfile.upsert).not.toHaveBeenCalled();
      expect(tx.userGoal.create).not.toHaveBeenCalled();
    },
  );

  it('keeps goal identities across profile updates', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    await request(app.getHttpServer())
      .put('/api/profile')
      .set('Cookie', 'session=signed')
      .set('Origin', 'http://localhost:3000')
      .send({
        ...payload,
        goals: [
          {
            id: 'goal-1',
            name: 'Savings',
            target_amount: '100',
            target_date: '2027-12-31',
            priority: 'low',
          },
          {
            name: 'Holiday',
            target_amount: '50',
            target_date: '2027-06-30',
            priority: 'medium',
          },
        ],
      })
      .expect(200);
    expect(tx.userGoal.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'authenticated-owner', id: { notIn: ['goal-1'] } },
    });
    expect(tx.userGoal.updateMany).toHaveBeenCalledWith({
      where: { id: 'goal-1', user_id: 'authenticated-owner' },
      data: {
        name: 'Savings',
        target_amount: expect.anything(),
        target_date: new Date('2027-12-31T00:00:00Z'),
        priority: 'low',
      },
    });
    expect(tx.userGoal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Holiday',
          user_id: 'authenticated-owner',
        }),
      }),
    );
  });

  it('returns 409 for repeated onboarding and 200 for a subsequent update', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    await request(app.getHttpServer())
      .post('/api/onboarding')
      .set('Cookie', 'session=signed')
      .set('Origin', 'http://localhost:3000')
      .send(payload)
      .expect(409);
    expect(tx.userFinancialProfile.upsert).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .put('/api/profile')
      .set('Cookie', 'session=signed')
      .set('Origin', 'http://localhost:3000')
      .send(payload)
      .expect(200);
  });

  it('rejects cross-origin writes before database access', async () => {
    await request(app.getHttpServer())
      .post('/api/onboarding')
      .set('Cookie', 'session=signed')
      .set('Origin', 'https://attacker.example')
      .send(payload)
      .expect(403);
    expect(tx.userFinancialProfile.upsert).not.toHaveBeenCalled();
  });

  // Standalone goal create (POST /api/goals) + goal detail (GET
  // /api/goals/:id) + monthly plan (GET/PUT /api/planning/plan) —
  // missing-functionality audit, 4 Dec 2026.
  it('creates one goal through the standalone endpoint', async () => {
    tx.userFinancialProfile.findUnique.mockResolvedValue({
      onboarding_completed: true,
    });
    tx.userGoal.create.mockResolvedValue({
      id: 'goal-1',
      user_id: 'authenticated-owner',
      name: 'Goa trip',
      target_amount: '60000.00',
      target_date: new Date('2027-06-30T00:00:00Z'),
      start_date: new Date('2026-12-01T00:00:00Z'),
      priority: 'medium',
    });
    const response = await request(app.getHttpServer())
      .post('/api/goals')
      .set('Cookie', 'session=signed')
      .set('Origin', 'http://localhost:3000')
      .send({
        name: 'Goa trip',
        target_amount: '60000',
        target_date: '2027-06-30',
        start_date: '2026-12-01',
      })
      .expect(201);
    expect(response.body).toEqual({
      id: 'goal-1',
      name: 'Goa trip',
      target_amount: '60000.00',
      target_date: '2027-06-30',
      start_date: '2026-12-01',
      priority: 'medium',
      saved_amount: '0.00',
      milestones: [],
    });
    expect(tx.userGoal.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'Goa trip',
        user_id: 'authenticated-owner',
      }),
    });
  });

  it('rejects a standalone goal without a session and with bad fields', async () => {
    await request(app.getHttpServer())
      .post('/api/goals')
      .send({ name: 'Goa trip', target_amount: '60000' })
      .expect(401);
    expect(tx.userGoal.create).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .post('/api/goals')
      .set('Cookie', 'session=signed')
      .set('Origin', 'http://localhost:3000')
      .send({ name: 'Goa trip', target_amount: '60000' })
      .expect(400);
    expect(tx.userGoal.create).not.toHaveBeenCalled();
  });

  it('returns one goal with its saved total and milestone events', async () => {
    tx.userGoal.findFirst.mockResolvedValue({
      id: 'goal-1',
      user_id: 'authenticated-owner',
      name: 'Emergency fund',
      target_amount: '100000.00',
      target_date: new Date('2027-12-31T00:00:00Z'),
      start_date: new Date('2026-12-01T00:00:00Z'),
      priority: 'high',
    });
    tx.userGoalContribution.findMany.mockResolvedValue([
      { amount: '50000.00' },
    ]);
    tx.goalMilestoneEvent.findMany.mockResolvedValue([
      { milestone: 25, crossed_at: new Date('2026-11-17T10:00:00Z') },
      { milestone: 50, crossed_at: new Date('2026-12-02T10:00:00Z') },
    ]);
    const response = await request(app.getHttpServer())
      .get('/api/goals/goal-1')
      .set('Cookie', 'session=signed')
      .expect(200);
    expect(response.body).toEqual({
      id: 'goal-1',
      name: 'Emergency fund',
      target_amount: '100000.00',
      target_date: '2027-12-31',
      start_date: '2026-12-01',
      priority: 'high',
      saved_amount: '50000.00',
      milestones: [
        { milestone: 25, crossed_at: '2026-11-17T10:00:00.000Z' },
        { milestone: 50, crossed_at: '2026-12-02T10:00:00.000Z' },
      ],
    });
    tx.userGoal.findFirst.mockResolvedValue(null);
    await request(app.getHttpServer())
      .get('/api/goals/other-users-goal')
      .set('Cookie', 'session=signed')
      .expect(404);
  });

  it('reads and replaces a monthly plan', async () => {
    tx.monthlyPlanAllocation.findMany.mockResolvedValue([
      {
        key: 'emergency',
        label: 'Emergency fund',
        amount: '10000.00',
      },
    ]);
    const read = await request(app.getHttpServer())
      .get('/api/planning/plan?month=2026-12')
      .set('Cookie', 'session=signed')
      .expect(200);
    expect(read.body).toEqual({
      month: '2026-12',
      allocations: [
        { key: 'emergency', label: 'Emergency fund', amount: 10000 },
      ],
    });
    const saved = await request(app.getHttpServer())
      .put('/api/planning/plan?month=2026-12')
      .set('Cookie', 'session=signed')
      .set('Origin', 'http://localhost:3000')
      .send({
        allocations: [
          { key: 'emergency', label: 'Emergency fund', amount: 10000 },
        ],
      })
      .expect(200);
    expect(saved.body.month).toBe('2026-12');
    expect(tx.monthlyPlanAllocation.deleteMany).toHaveBeenCalledWith({
      where: { user_id: 'authenticated-owner', month: '2026-12' },
    });
    expect(tx.monthlyPlanAllocation.createMany).toHaveBeenCalledTimes(1);
    await request(app.getHttpServer())
      .put('/api/planning/plan?month=2026-13')
      .set('Cookie', 'session=signed')
      .set('Origin', 'http://localhost:3000')
      .send({ allocations: [] })
      .expect(400);
  });
});
