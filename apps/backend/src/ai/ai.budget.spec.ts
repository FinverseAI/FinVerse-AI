import { AiBudget, istDay, readAiBudgetCaps } from './ai.budget';
import {
  Body,
  Controller,
  Injectable,
  Post,
  UseGuards,
  type ExecutionContext,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  AiUsageInterceptor,
  aiUsageContext,
  currentAiUser,
} from './ai-usage.context';
import { AiBudgetExceededError, MeteredLlmClient } from './ai.metered-client';
import { LlmProviderError, type LlmClient } from './ai.provider';

/** An in-memory ai_usage_daily table. */
function fakeUsageTable() {
  const rows = new Map<
    string,
    { calls: number; tokens: number; capped: number }
  >();
  const key = (w: { user_id: string; day: Date }) =>
    `${w.user_id}|${w.day.toISOString()}`;
  return {
    rows,
    aiUsageDaily: {
      findUnique: jest.fn(
        async ({ where }) => rows.get(key(where.user_id_day)) ?? null,
      ),
      upsert: jest.fn(async ({ where, create, update }) => {
        const k = key(where.user_id_day);
        const row = rows.get(k);
        if (!row) {
          rows.set(k, {
            calls: 0,
            tokens: 0,
            capped: 0,
            ...create,
            user_id: undefined,
            day: undefined,
          });
          return;
        }
        for (const [field, op] of Object.entries(update) as [
          'calls' | 'tokens' | 'capped',
          { increment: number },
        ][])
          row[field] += op.increment;
      }),
    },
  };
}

const completion = (tokens: number) => ({
  content: 'ok',
  toolCalls: [],
  model: 'm',
  usage: { promptTokens: 0, completionTokens: tokens, totalTokens: tokens },
});

const options = { model: 'm', messages: [], timeoutMs: 1000 };

describe('AI daily cost cap (week 5)', () => {
  it('reads caps from the environment, with safe defaults', () => {
    expect(readAiBudgetCaps(() => undefined)).toEqual({
      callsPerDay: 90,
      tokensPerDay: 200_000,
    });
    const env: Record<string, string> = {
      AI_DAILY_CALL_CAP: '5',
      AI_DAILY_TOKEN_CAP: 'lots',
    };
    expect(readAiBudgetCaps((k) => env[k])).toEqual({
      callsPerDay: 5,
      tokensPerDay: 200_000,
    });
  });

  it('counts the day in India time', () => {
    // 20:00 UTC on 21 Dec is already 22 Dec in India.
    expect(istDay(new Date('2026-12-21T20:00:00Z')).toISOString()).toBe(
      '2026-12-22T00:00:00.000Z',
    );
  });

  it('refuses calls past the call cap and records the refusal', async () => {
    const table = fakeUsageTable();
    const budget = new AiBudget(table as never, {
      callsPerDay: 2,
      tokensPerDay: 0,
    });
    const chat = jest.fn().mockResolvedValue(completion(10));
    const inner: LlmClient = { chat };
    const client = new MeteredLlmClient(inner, budget);

    await aiUsageContext.run({ userId: 'u1' }, async () => {
      await client.chat(options);
      await client.chat(options);
      const refused = client.chat(options);
      await expect(refused).rejects.toBeInstanceOf(AiBudgetExceededError);
      // Callers fall back on LlmProviderError, so the cap degrades, not fails.
      await expect(refused).rejects.toBeInstanceOf(LlmProviderError);
    });
    expect(chat).toHaveBeenCalledTimes(2);
    const [row] = [...table.rows.values()];
    expect(row).toMatchObject({ calls: 2, tokens: 20, capped: 1 });
  });

  it('refuses calls once the token cap is used up', async () => {
    const table = fakeUsageTable();
    const budget = new AiBudget(table as never, {
      callsPerDay: 0,
      tokensPerDay: 100,
    });
    const inner: LlmClient = {
      chat: jest.fn().mockResolvedValue(completion(150)),
    };
    const client = new MeteredLlmClient(inner, budget);
    await aiUsageContext.run({ userId: 'u1' }, async () => {
      await client.chat(options);
      await expect(client.chat(options)).rejects.toBeInstanceOf(
        AiBudgetExceededError,
      );
    });
  });

  it('keeps each user separate and does not cap work without a user', async () => {
    const table = fakeUsageTable();
    const budget = new AiBudget(table as never, {
      callsPerDay: 1,
      tokensPerDay: 0,
    });
    const chat = jest.fn().mockResolvedValue(completion(1));
    const inner: LlmClient = { chat };
    const client = new MeteredLlmClient(inner, budget);
    await aiUsageContext.run({ userId: 'u1' }, () => client.chat(options));
    await aiUsageContext.run({ userId: 'u2' }, () => client.chat(options));
    await client.chat(options);
    await client.chat(options);
    expect(chat).toHaveBeenCalledTimes(4);
  });

  it('fails open when the usage table errors', async () => {
    const broken = {
      aiUsageDaily: {
        findUnique: jest.fn().mockRejectedValue(new Error('db down')),
        upsert: jest.fn().mockRejectedValue(new Error('db down')),
      },
    };
    const budget = new AiBudget(broken as never, {
      callsPerDay: 1,
      tokensPerDay: 1,
    });
    const inner: LlmClient = {
      chat: jest.fn().mockResolvedValue(completion(5)),
    };
    const client = new MeteredLlmClient(inner, budget);
    await aiUsageContext.run({ userId: 'u1' }, async () => {
      await expect(client.chat(options)).resolves.toMatchObject({
        content: 'ok',
      });
    });
  });

  it('meters streamed answers too', async () => {
    const table = fakeUsageTable();
    const budget = new AiBudget(table as never, {
      callsPerDay: 1,
      tokensPerDay: 0,
    });
    const inner: LlmClient = {
      chat: jest.fn(),
      async *chatStream() {
        yield 'abcd';
        yield 'efgh';
      },
    };
    const client = new MeteredLlmClient(inner, budget);
    await aiUsageContext.run({ userId: 'u1' }, async () => {
      let text = '';
      for await (const d of client.chatStream!(options)) text += d;
      expect(text).toBe('abcdefgh');
      const second = client.chatStream!(options);
      await expect(second.next()).rejects.toBeInstanceOf(AiBudgetExceededError);
    });
    expect([...table.rows.values()][0]).toMatchObject({
      calls: 1,
      tokens: 2,
      capped: 1,
    });
  });
});

describe('AiUsageInterceptor (week 5)', () => {
  it('carries the guard-verified user into an async POST handler', async () => {
    @Injectable()
    class FakeGuard {
      canActivate(ctx: ExecutionContext) {
        ctx.switchToHttp().getRequest().userId = 'u-42';
        return true;
      }
    }

    @Controller()
    class Probe {
      @Post('probe')
      @UseGuards(FakeGuard)
      async probe(@Body() body: { message: string }) {
        await new Promise((r) => setTimeout(r, 5));
        await Promise.resolve();
        return { user: currentAiUser() ?? null, echoed: body.message };
      }
    }

    const moduleRef = await Test.createTestingModule({
      controllers: [Probe],
      providers: [FakeGuard],
    }).compile();
    const app = moduleRef.createNestApplication();
    app.useGlobalInterceptors(new AiUsageInterceptor());
    await app.init();
    const res = await request(app.getHttpServer())
      .post('/probe')
      .send({ message: 'hi' });
    await app.close();
    expect(res.body).toEqual({ user: 'u-42', echoed: 'hi' });
  });
});
