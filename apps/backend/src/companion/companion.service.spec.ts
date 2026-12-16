import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { GuardrailService } from '../ai/ai.guardrail.service';
import { LlmProviderError, type LlmClient } from '../ai/ai.provider';
import type { AiChatResponse, AiService } from '../ai/ai.service';
import type { AiTools } from '../ai/ai.tools';
import type { ActivityService } from '../activity/activity.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { ProfileService } from '../profile/profile.service';
import type { Candidate } from './companion.rules';
import {
  MAX_MEMORIES,
  CompanionService,
  companionPreamble,
  toRuleBudget,
} from './companion.service';

const NOW = new Date('2026-12-16T04:00:00Z'); // 09:30 IST

const BILL_CANDIDATE: Candidate = {
  kind: 'BILL_DUE',
  dedupeKey: 'bill:b1:2026-12-18:soon',
  title: 'Electricity is due soon',
  body: '₹2,400 for Electricity is due in 2 days.',
  link: '/bills',
  facts: {
    billName: 'Electricity',
    amountDue: 2400,
    daysLeft: 2,
    daysOverdue: 0,
  },
};

function prismaMock() {
  return {
    companionRun: {
      findUnique: jest.fn().mockResolvedValue(null),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    companionUpdate: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    companionMemory: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(async ({ data }) => ({
        id: 'm1',
        fact: data.fact,
        created_at: NOW,
      })),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    companionMessage: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 2 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
    },
    userHolding: { findMany: jest.fn().mockResolvedValue([]) },
    watchlistItem: { findMany: jest.fn().mockResolvedValue([]) },
    marketQuote: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
  };
}

function setup(
  options: {
    env?: Record<string, string>;
    reply?: string | Error;
    chatReply?: Partial<AiChatResponse>;
  } = {},
) {
  const env = options.env ?? { OPENROUTER_API_KEY: 'k' };
  const prisma = prismaMock();
  const client: LlmClient = {
    chat: jest.fn(async () => {
      if (options.reply instanceof Error) throw options.reply;
      return {
        content: options.reply ?? '{"updates":[]}',
        toolCalls: [],
        model: 'nvidia/nemotron-3-super-120b-a12b',
        usage: null,
      } as never;
    }),
  };
  const logChecks = jest.fn().mockResolvedValue(undefined);
  const guardrail = new GuardrailService({ logChecks } as never);
  const activity = {
    transactions: jest
      .fn()
      .mockResolvedValue([
        {
          id: 't',
          name: 'Lunch',
          amount: -350,
          category: 'Food',
          date: '2026-12-15',
        },
      ]),
    bills: jest
      .fn()
      .mockResolvedValue([
        {
          id: 'b1',
          name: 'Electricity',
          amount: 2400,
          paidTotal: 0,
          dueDate: '2026-12-18',
        },
      ]),
  };
  const profile = { get: jest.fn().mockResolvedValue({ goals: [] }) };
  const tools = {
    execute: jest.fn().mockResolvedValue({ available: false }),
  };
  const ai = {
    companionChat: jest.fn().mockResolvedValue({
      answer: 'You have ₹2,400 due.',
      fallback: false,
      verification: { status: 'verified', checksPassed: 2, checksFailed: 0 },
      ...options.chatReply,
    }),
  };
  const service = new CompanionService(
    prisma as unknown as PrismaService,
    { get: (key: string) => env[key] } as unknown as ConfigService,
    client,
    guardrail,
    tools as unknown as AiTools,
    activity as unknown as ActivityService,
    profile as unknown as ProfileService,
    ai as unknown as AiService,
  );
  return { service, prisma, client, logChecks, ai };
}

describe('CompanionService.polish', () => {
  it('keeps a rewrite whose numbers all come from the facts', async () => {
    const { service, logChecks } = setup({
      reply: JSON.stringify({
        updates: [
          {
            key: BILL_CANDIDATE.dedupeKey,
            title: 'Electricity bill coming up',
            body: 'Heads up! ₹2,400 for Electricity is due in 2 days.',
          },
        ],
      }),
    });
    const out = await service.polish('u1', [BILL_CANDIDATE]);
    expect(out.get(BILL_CANDIDATE.dedupeKey)?.title).toBe(
      'Electricity bill coming up',
    );
    // Every check is logged under the companion feature.
    expect(logChecks.mock.calls[0][0].feature).toBe('companion');
  });

  it('drops a rewrite that changes a number', async () => {
    const { service } = setup({
      reply: JSON.stringify({
        updates: [
          {
            key: BILL_CANDIDATE.dedupeKey,
            title: 'Electricity bill',
            body: '₹2,450 for Electricity is due in 2 days.',
          },
        ],
      }),
    });
    expect((await service.polish('u1', [BILL_CANDIDATE])).size).toBe(0);
  });

  it('ignores keys it did not ask about', async () => {
    const { service } = setup({
      reply: JSON.stringify({
        updates: [{ key: 'made-up', title: 'x', body: 'y' }],
      }),
    });
    expect((await service.polish('u1', [BILL_CANDIDATE])).size).toBe(0);
  });

  it('uses templates on a provider error, bad JSON or no key', async () => {
    const errored = setup({ reply: new LlmProviderError('down', 503) });
    expect((await errored.service.polish('u1', [BILL_CANDIDATE])).size).toBe(0);
    const garbled = setup({ reply: 'not json' });
    expect((await garbled.service.polish('u1', [BILL_CANDIDATE])).size).toBe(0);
    const noKey = setup({ env: {} });
    expect((await noKey.service.polish('u1', [BILL_CANDIDATE])).size).toBe(0);
    expect((noKey.client.chat as jest.Mock).mock.calls).toHaveLength(0);
  });

  it('asks the companion model (Nemotron by default)', async () => {
    const { service, client } = setup();
    await service.polish('u1', [BILL_CANDIDATE]);
    expect((client.chat as jest.Mock).mock.calls[0][0].model).toBe(
      'nvidia/nemotron-3-super-120b-a12b',
    );
  });
});

describe('CompanionService daily run', () => {
  it('builds the day once, stores templates without a key, and marks the run', async () => {
    const { service, prisma } = setup({ env: {} });
    await service.ensureToday('u1', NOW);
    const rows = prisma.companionUpdate.createMany.mock.calls[0][0].data;
    expect(rows.map((r: { kind: string }) => r.kind)).toEqual([
      'DAILY_BRIEFING',
      'BILL_DUE',
    ]);
    expect(rows.every((r: { source: string }) => r.source === 'template')).toBe(
      true,
    );
    expect(prisma.companionRun.createMany).toHaveBeenCalledWith({
      data: [{ user_id: 'u1', day: new Date('2026-12-16') }],
      skipDuplicates: true,
    });
  });

  it('does nothing when today already ran', async () => {
    const { service, prisma } = setup();
    prisma.companionRun.findUnique.mockResolvedValue({ id: 'run' });
    await service.ensureToday('u1', NOW);
    expect(prisma.companionUpdate.createMany).not.toHaveBeenCalled();
  });

  it('shares one run between concurrent requests', async () => {
    const { service, prisma } = setup({ env: {} });
    await Promise.all([
      service.ensureToday('u1', NOW),
      service.ensureToday('u1', NOW),
    ]);
    expect(prisma.companionRun.findUnique).toHaveBeenCalledTimes(1);
  });

  it('never re-creates an event that already has an update', async () => {
    const { service, prisma } = setup({ env: {} });
    prisma.companionUpdate.findMany.mockResolvedValueOnce([
      { dedupe_key: 'bill:b1:2026-12-18:soon' },
    ]);
    await service.generate('u1', '2026-12-16', NOW);
    const rows = prisma.companionUpdate.createMany.mock.calls[0][0].data;
    expect(rows.map((r: { kind: string }) => r.kind)).toEqual([
      'DAILY_BRIEFING',
    ]);
  });
});

describe('CompanionService memories', () => {
  it('saves a trimmed fact', async () => {
    const { service, prisma } = setup();
    await service.addMemory('u1', { fact: '  Saving for a laptop  ' });
    expect(prisma.companionMemory.create).toHaveBeenCalledWith({
      data: { user_id: 'u1', fact: 'Saving for a laptop' },
    });
  });

  it('refuses empty, too long, and past the limit', async () => {
    const { service, prisma } = setup();
    await expect(service.addMemory('u1', { fact: ' ' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.addMemory('u1', { fact: 'x'.repeat(201) }),
    ).rejects.toThrow(BadRequestException);
    prisma.companionMemory.count.mockResolvedValue(MAX_MEMORIES);
    await expect(service.addMemory('u1', { fact: 'ok fact' })).rejects.toThrow(
      `up to ${MAX_MEMORIES}`,
    );
  });

  it('only deletes the user’s own memory', async () => {
    const { service, prisma } = setup();
    prisma.companionMemory.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.deleteMemory('u1', 'm9')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.companionMemory.deleteMany).toHaveBeenCalledWith({
      where: { id: 'm9', user_id: 'u1' },
    });
  });
});

describe('CompanionService.chat', () => {
  it('sends memories and history as context and saves both sides', async () => {
    const { service, prisma, ai } = setup();
    prisma.companionMemory.findMany.mockResolvedValue([
      { fact: 'Saving for a laptop by June' },
    ]);
    prisma.companionMessage.findMany.mockResolvedValue([
      { role: 'assistant', content: 'Hi!' },
      { role: 'user', content: 'Hello' },
    ]);
    await service.chat('u1', { message: 'How am I doing?' });
    const preamble = ai.companionChat.mock.calls[0][2];
    expect(preamble[0].content).toContain('Saving for a laptop by June');
    // History goes oldest first.
    expect(
      preamble.slice(1).map((m: { content: string }) => m.content),
    ).toEqual(['Hello', 'Hi!']);
    expect(prisma.companionMessage.createMany.mock.calls[0][0].data).toEqual([
      { user_id: 'u1', role: 'user', content: 'How am I doing?' },
      {
        user_id: 'u1',
        role: 'assistant',
        content: 'You have ₹2,400 due.',
        source: 'model',
      },
    ]);
  });

  it('labels a fallback answer as fallback in the history', async () => {
    const { service, prisma } = setup({
      chatReply: { answer: 'Here are your numbers.', fallback: true },
    });
    await service.chat('u1', { message: 'Hi' });
    expect(
      prisma.companionMessage.createMany.mock.calls[0][0].data[1].source,
    ).toBe('fallback');
  });

  it('rejects an empty message', async () => {
    const { service } = setup();
    await expect(service.chat('u1', { message: '   ' })).rejects.toThrow(
      'Type a message first.',
    );
  });
});

describe('helpers', () => {
  it('reads the budget only when the user has one', () => {
    expect(toRuleBudget({ available: false })).toBeNull();
    expect(
      toRuleBudget({
        available: true,
        totalBudgeted: 10,
        totalSpent: 4,
        totalRemaining: 6,
      }),
    ).toEqual({ totalBudgeted: 10, totalSpent: 4, totalRemaining: 6 });
  });

  it('tells the model to verify remembered figures with a tool', () => {
    const [system] = companionPreamble([], []);
    expect(system?.content).toContain('must come from a tool call');
    expect(system?.content).toContain('not asked you to remember anything');
  });
});
