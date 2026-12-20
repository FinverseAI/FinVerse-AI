import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RagIngestService } from '../rag/rag.ingest';
import type { RagRetrievalService } from '../rag/rag.retrieval';
import type { RagService } from '../rag/rag.service';
import type { GuardrailService } from './ai.guardrail.service';
import {
  LlmProviderError,
  type ChatCompletion,
  type ChatOptions,
  type LlmClient,
} from './ai.provider';
import { AiRequestDeadline, AiService } from './ai.service';
import type { AiTools } from './ai.tools';

const USER_ID = 'user-123';
const PRIMARY = 'qwen/qwen-2.5-72b-instruct';
const REASONING = 'deepseek/deepseek-r1-0528';

const ANSWER_JSON = JSON.stringify({
  answer: 'You spent more on food because of dining out.',
  claims: [
    {
      text: 'You spent ₹8,200 on Food & Dining.',
      source: {
        tool: 'getCategorySpending',
        values: { totalSpent: 8200 },
      },
    },
  ],
  refused: false,
  refusalReason: null,
});

const REFUSAL_JSON = JSON.stringify({
  answer: 'I cannot predict what a stock will do tomorrow.',
  claims: [],
  refused: true,
  refusalReason: 'I cannot predict what a stock will do tomorrow.',
});

function scriptedClient(responses: Array<ChatCompletion | Error>): {
  client: LlmClient;
  calls: ChatOptions[];
} {
  const calls: ChatOptions[] = [];
  const queue = [...responses];
  const client: LlmClient = {
    chat: jest.fn(async (request: ChatOptions) => {
      calls.push(request);
      const next = queue.shift();
      if (next instanceof Error) throw next;
      return (
        next ?? {
          content: null,
          toolCalls: [],
          model: 'test-model',
          usage: null,
        }
      );
    }),
  };
  return { client, calls };
}

function passThroughGuardrail(): GuardrailService {
  return {
    verify: jest.fn().mockResolvedValue({
      passed: true,
      checksPassed: 1,
      checksFailed: 0,
      failures: [],
      checks: [],
    }),
  } as unknown as GuardrailService;
}

function makeService(
  env: Record<string, string>,
  toolsExecute: jest.Mock,
  client: LlmClient,
  // These fixtures predate the guardrail and are not guardrail-
  // consistent (the cited tool is often not the one called), so the
  // guardrail is a pass-through here by default; the real guardrail
  // flow has its own spec (ai.guardrail-flow.spec.ts).
  guardrail: GuardrailService = passThroughGuardrail(),
) {
  const config = { get: (key: string) => env[key] } as unknown as ConfigService;
  const tools = { execute: toolsExecute } as unknown as AiTools;
  // Retrieval is unavailable by default here, so the pre-RAG behaviour
  // (fundamentals-only explanations) is what these tests exercise; the
  // RAG paths have their own spec (ai.rag.spec.ts).
  const retrieval = {
    retrieve: jest.fn().mockResolvedValue({
      available: false,
      chunks: [],
      reason: 'Retrieval is unavailable right now.',
    }),
  } as unknown as RagRetrievalService;
  const ingest = {
    ensureProfileIndexed: jest.fn().mockResolvedValue(undefined),
    indexNews: jest.fn().mockResolvedValue({
      indexed: 0,
      skipped: 0,
      available: true,
      reason: null,
    }),
  } as unknown as RagIngestService;
  const rag = {
    newsForSymbol: jest.fn(),
    screen: jest.fn(),
  } as unknown as RagService;
  return new AiService(
    config,
    tools,
    client,
    retrieval,
    ingest,
    rag,
    guardrail,
  );
}

const DEFAULT_ENV: Record<string, string> = {
  OPENROUTER_API_KEY: 'test-key',
  LLM_MODEL_PRIMARY: PRIMARY,
  LLM_MODEL_REASONING: REASONING,
};

function toolCallCompletion(name: string, args: unknown): ChatCompletion {
  return {
    content: null,
    toolCalls: [{ id: 'call_1', name, arguments: JSON.stringify(args) }],
    model: 'test-model',
    usage: null,
  };
}

function contentCompletion(content: string): ChatCompletion {
  return { content, toolCalls: [], model: 'test-model', usage: null };
}

describe('AiRequestDeadline (B60)', () => {
  it('caps each call at the remaining budget', () => {
    const deadline = new AiRequestDeadline(100, 1000);
    expect(deadline.remainingMs(1050)).toBe(50);
    expect(deadline.timeoutFor(110_000, 1050)).toBe(50);
    expect(deadline.timeoutFor(10, 1050)).toBe(10);
    expect(deadline.remainingMs(2000)).toBe(0);
    expect(deadline.timeoutFor(110_000, 2000)).toBe(0);
  });

  it('throws once the budget is spent', () => {
    const deadline = new AiRequestDeadline(100, 1000);
    expect(() => deadline.throwIfExpired(1099)).not.toThrow();
    expect(() => deadline.throwIfExpired(1100)).toThrow(LlmProviderError);
    expect(() => deadline.throwIfExpired(2000)).toThrow(LlmProviderError);
  });
});

describe('AiService', () => {
  describe('status', () => {
    // Item 9: status is honest about spendable credit — the balance
    // is verified against OpenRouter (mocked fetch here; never a
    // real key, never a real network call), cached 60s, and a $0
    // balance reports ready: false instead of looking configured.
    const originalFetch = global.fetch;
    const fetchMock = jest.fn();

    function jsonResponse(status: number, body: unknown) {
      return {
        ok: status >= 200 && status < 300,
        status,
        json: jest.fn().mockResolvedValue(body),
      };
    }

    /** Route the two balance fetches by URL, like the real endpoints. */
    function mockBalance(keyBody: unknown, creditsBody: unknown) {
      fetchMock.mockImplementation(async (url: unknown) => {
        const target = String(url);
        if (target.includes('/api/v1/key')) {
          return jsonResponse(200, keyBody);
        }
        if (target.includes('/api/v1/credits')) {
          return jsonResponse(200, creditsBody);
        }
        throw new Error(`unexpected fetch: ${target}`);
      });
    }

    const FUNDED_KEY = {
      data: {
        label: 'test-key',
        limit: 5,
        limit_remaining: 4.5,
        usage: 0.5,
        effective_budget: { remaining_usd: 4.5 },
        is_free_tier: false,
      },
    };
    const FUNDED_CREDITS = { data: { total_credits: 5, total_usage: 0.5 } };
    const ZERO_KEY = {
      data: {
        label: 'test-key',
        limit: 5,
        limit_remaining: 0,
        usage: 5,
        effective_budget: { remaining_usd: 0 },
        is_free_tier: false,
      },
    };
    const ZERO_CREDITS = { data: { total_credits: 5, total_usage: 5 } };

    beforeEach(() => {
      fetchMock.mockReset();
      global.fetch = fetchMock as unknown as typeof fetch;
    });

    afterEach(() => {
      global.fetch = originalFetch;
      jest.restoreAllMocks();
    });

    it('reports funded credit as ready, with the balance, never the key', async () => {
      mockBalance(FUNDED_KEY, FUNDED_CREDITS);
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const status = await service.status();
      expect(status).toEqual({
        configured: true,
        provider: 'openrouter',
        primaryModel: PRIMARY,
        reasoningModel: REASONING,
        ready: true,
        reason: null,
        balance: {
          keyLimit: 5,
          keyRemaining: 4.5,
          keyUsage: 0.5,
          accountBalance: 4.5,
          accountCredits: 5,
          accountUsage: 0.5,
        },
      });
      expect(JSON.stringify(status)).not.toContain('test-key');
      // Both balance endpoints were consulted, with the key only as
      // a Bearer token — never in the URL or the body.
      expect(fetchMock).toHaveBeenCalledTimes(2);
      for (const [, init] of fetchMock.mock.calls as Array<
        [unknown, RequestInit]
      >) {
        expect(init.headers).toEqual({
          Authorization: 'Bearer test-key',
        });
      }
    });

    it('reports a $0 key balance as not ready', async () => {
      mockBalance(ZERO_KEY, ZERO_CREDITS);
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const status = await service.status();
      expect(status.configured).toBe(true);
      expect(status.ready).toBe(false);
      expect(status.reason).toContain('AI unavailable — $0 balance');
      expect(status.balance?.keyRemaining).toBe(0);
      expect(status.balance?.accountBalance).toBe(0);
    });

    it('reports a $0 account behind a key that still shows cap as not ready', async () => {
      // The key cap alone would look funded — the account balance
      // is the check that catches the live $0 case.
      mockBalance(FUNDED_KEY, ZERO_CREDITS);
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const status = await service.status();
      expect(status.ready).toBe(false);
      expect(status.reason).toContain('AI unavailable — $0 balance');
      expect(status.balance?.keyRemaining).toBe(4.5);
      expect(status.balance?.accountBalance).toBe(0);
    });

    it('accepts the legacy key shape (limit + usage, no limit_remaining)', async () => {
      mockBalance(
        { data: { label: 'test-key', limit: 5, usage: 5 } },
        FUNDED_CREDITS,
      );
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const status = await service.status();
      expect(status.ready).toBe(false);
      expect(status.reason).toContain('AI unavailable — $0 balance');
      expect(status.balance?.keyRemaining).toBe(0);
    });

    it('reports no key as not ready without calling the network', async () => {
      const { client } = scriptedClient([]);
      const service = makeService({}, jest.fn(), client);
      const status = await service.status();
      expect(status).toEqual({
        configured: false,
        provider: 'openrouter',
        primaryModel: PRIMARY,
        reasoningModel: REASONING,
        ready: false,
        reason: expect.stringContaining('No API key'),
        balance: null,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('reports a rejected key (401) as not ready', async () => {
      fetchMock.mockImplementation(async (url: unknown) => {
        if (String(url).includes('/api/v1/key')) {
          return jsonResponse(401, {
            error: { message: 'User not found.', code: 401 },
          });
        }
        return jsonResponse(200, FUNDED_CREDITS);
      });
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const status = await service.status();
      expect(status.ready).toBe(false);
      expect(status.reason).toContain('rejected');
    });

    it('fails closed when the balance check cannot be reached', async () => {
      fetchMock.mockRejectedValue(new Error('network down'));
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const status = await service.status();
      expect(status.ready).toBe(false);
      expect(status.reason).toContain('could not be verified');
      expect(status.balance).toEqual({
        keyLimit: null,
        keyRemaining: null,
        keyUsage: null,
        accountBalance: null,
        accountCredits: null,
        accountUsage: null,
      });
    });

    it('fails closed on a non-2xx balance response', async () => {
      fetchMock.mockImplementation(async (url: unknown) => {
        if (String(url).includes('/api/v1/key')) {
          return jsonResponse(500, { error: 'boom' });
        }
        return jsonResponse(200, FUNDED_CREDITS);
      });
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const status = await service.status();
      expect(status.ready).toBe(false);
      expect(status.reason).toContain('could not be verified');
    });

    it('fails closed on a balance payload in an unrecognised shape', async () => {
      mockBalance({ data: { label: 'test-key' } }, FUNDED_CREDITS);
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const status = await service.status();
      expect(status.ready).toBe(false);
      expect(status.reason).toContain('could not be verified');
    });

    it('caches the balance check: a second call does not re-fetch', async () => {
      mockBalance(FUNDED_KEY, FUNDED_CREDITS);
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const first = await service.status();
      const second = await service.status();
      expect(first).toEqual(second);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('re-fetches once the 60s cache expires', async () => {
      mockBalance(FUNDED_KEY, FUNDED_CREDITS);
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      let now = 1_000_000;
      const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
      try {
        await service.status();
        await service.status();
        expect(fetchMock).toHaveBeenCalledTimes(2);
        now += 61_000;
        await service.status();
        expect(fetchMock).toHaveBeenCalledTimes(4);
      } finally {
        nowSpy.mockRestore();
      }
    });

    it('never claims ready for the meta provider — no balance endpoint exists', async () => {
      const { client } = scriptedClient([]);
      const service = makeService(
        { ...DEFAULT_ENV, LLM_PROVIDER: 'meta', META_API_KEY: 'test-meta' },
        jest.fn(),
        client,
      );
      const status = await service.status();
      expect(status.configured).toBe(true);
      expect(status.provider).toBe('meta');
      expect(status.ready).toBe(false);
      expect(status.reason).toContain('cannot be verified for the Meta');
      expect(status.balance).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('companionChat', () => {
    it('runs the same tool loop and guardrail on the companion model, with the context first', async () => {
      const { client, calls } = scriptedClient([
        contentCompletion('thinking'),
        contentCompletion(ANSWER_JSON),
      ]);
      const guardrail = passThroughGuardrail();
      const service = makeService(
        { ...DEFAULT_ENV, LLM_MODEL_COMPANION: 'nvidia/companion' },
        jest.fn(),
        client,
        guardrail,
      );
      const response = await service.companionChat(USER_ID, 'How am I doing?', [
        { role: 'system', content: 'Companion mode.' },
        { role: 'user', content: 'Earlier question' },
      ]);
      expect(calls.every((call) => call.model === 'nvidia/companion')).toBe(
        true,
      );
      expect(calls[0]?.messages.map((m) => m.content)).toEqual([
        expect.any(String),
        'Companion mode.',
        'Earlier question',
        'How am I doing?',
      ]);
      expect(response.model).toBe('nvidia/companion');
      expect((guardrail.verify as jest.Mock).mock.calls.length).toBeGreaterThan(
        0,
      );
    });

    it('answers like chat() when no key is set', async () => {
      const { client } = scriptedClient([]);
      const service = makeService({}, jest.fn(), client);
      const chat = jest.spyOn(service, 'chat');
      await service.companionChat(USER_ID, 'Hi', []).catch(() => undefined);
      expect(chat).toHaveBeenCalledWith(USER_ID, { message: 'Hi' });
      expect((client.chat as jest.Mock).mock.calls).toHaveLength(0);
    });
  });

  describe('chat', () => {
    it('runs the tool loop and returns a structured answer with evidence', async () => {
      const budget = { month: '2026-11', totalSpent: 20000 };
      const toolsExecute = jest.fn().mockResolvedValue(budget);
      const { client, calls } = scriptedClient([
        toolCallCompletion('getBudgetStatus', { month: '2026-11' }),
        contentCompletion('thinking'),
        contentCompletion(ANSWER_JSON),
      ]);
      const service = makeService(DEFAULT_ENV, toolsExecute, client);
      const response = await service.chat(USER_ID, {
        message: 'Why did I overspend?',
      });
      expect(response.answer).toContain('dining out');
      expect(response.claims).toHaveLength(1);
      expect(response.claims[0]?.source.tool).toBe('getCategorySpending');
      expect(response.refused).toBe(false);
      expect(response.fallback).toBe(false);
      expect(response.model).toBe(PRIMARY);
      expect(response.toolsUsed).toEqual(['getBudgetStatus']);
      expect(response.disclaimer).toContain('not investment advice');
      expect(toolsExecute).toHaveBeenCalledWith(USER_ID, 'getBudgetStatus', {
        month: '2026-11',
      });
      // The tool result was fed back to the model before the final answer.
      const secondCall = calls[1];
      const toolMessage = secondCall?.messages.find(
        (message) => message.role === 'tool',
      );
      expect(toolMessage?.content).toContain('20000');
    });

    it('answers directly when no tool is needed', async () => {
      const toolsExecute = jest.fn();
      const { client } = scriptedClient([
        contentCompletion('thinking'),
        contentCompletion(ANSWER_JSON),
      ]);
      const service = makeService(DEFAULT_ENV, toolsExecute, client);
      const response = await service.chat(USER_ID, { message: 'Hi' });
      expect(response.answer).toContain('dining out');
      expect(response.toolsUsed).toEqual([]);
      expect(toolsExecute).not.toHaveBeenCalled();
    });

    it('passes a model refusal through unchanged', async () => {
      const { client } = scriptedClient([
        contentCompletion('thinking'),
        contentCompletion(REFUSAL_JSON),
      ]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const response = await service.chat(USER_ID, {
        message: 'What will RELIANCE do tomorrow?',
      });
      expect(response.refused).toBe(true);
      expect(response.answer).toContain('cannot predict');
      expect(response.refusalReason).toContain('cannot predict');
      expect(response.claims).toEqual([]);
      expect(response.fallback).toBe(false);
    });

    it('retries once on invalid JSON and returns the corrected answer', async () => {
      const { client, calls } = scriptedClient([
        contentCompletion('thinking'),
        contentCompletion('not json at all'),
        contentCompletion(ANSWER_JSON),
      ]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const response = await service.chat(USER_ID, { message: 'Hi' });
      expect(response.answer).toContain('dining out');
      expect(calls).toHaveLength(3);
      const retry = calls[2];
      expect(
        retry?.messages.some(
          (message) =>
            message.role === 'user' &&
            typeof message.content === 'string' &&
            message.content.includes('not a valid'),
        ),
      ).toBe(true);
    });

    it('falls back to raw metrics when the answer stays invalid', async () => {
      const toolsExecute = jest
        .fn()
        .mockImplementation(async (_userId: string, name: string) => ({
          tool: name,
        }));
      const { client } = scriptedClient([
        contentCompletion('thinking'),
        contentCompletion('garbage'),
        contentCompletion('still garbage'),
      ]);
      const service = makeService(DEFAULT_ENV, toolsExecute, client);
      const response = await service.chat(USER_ID, { message: 'Hi' });
      expect(response.fallback).toBe(true);
      expect(response.answer).toBeNull();
      expect(response.fallbackReason).toContain('could not be verified');
      expect(response.metrics).toEqual({
        getBudgetStatus: { tool: 'getBudgetStatus' },
        getGoalProgress: { tool: 'getGoalProgress' },
        getPortfolioSummary: { tool: 'getPortfolioSummary' },
      });
      expect(response.model).toBeNull();
    });

    it('falls back to raw metrics when the provider fails', async () => {
      const toolsExecute = jest.fn().mockResolvedValue({ ok: true });
      const { client } = scriptedClient([
        new LlmProviderError('The AI service is unavailable.'),
      ]);
      const service = makeService(DEFAULT_ENV, toolsExecute, client);
      const response = await service.chat(USER_ID, { message: 'Hi' });
      expect(response.fallback).toBe(true);
      expect(response.fallbackReason).toContain('unavailable right now');
      expect(response.metrics).not.toBeNull();
    });

    it('falls back without calling the model when no API key is set', async () => {
      const toolsExecute = jest.fn().mockResolvedValue({ ok: true });
      const { client, calls } = scriptedClient([]);
      const service = makeService({}, toolsExecute, client);
      const response = await service.chat(USER_ID, { message: 'Hi' });
      expect(response.fallback).toBe(true);
      expect(response.fallbackReason).toContain('not configured yet');
      expect(calls).toHaveLength(0);
    });

    it('bounds the tool loop and still produces a final answer', async () => {
      const toolsExecute = jest.fn().mockResolvedValue({ ok: true });
      const { client } = scriptedClient([
        toolCallCompletion('getBudgetStatus', {}),
        toolCallCompletion('getBudgetStatus', {}),
        contentCompletion(ANSWER_JSON),
      ]);
      const service = makeService(
        { ...DEFAULT_ENV, LLM_MAX_TOOL_ROUNDS: '2' },
        toolsExecute,
        client,
      );
      const response = await service.chat(USER_ID, { message: 'Hi' });
      expect(response.answer).toContain('dining out');
      expect(toolsExecute).toHaveBeenCalledTimes(2);
    });

    it('stops at the total deadline and falls back instead of stacking calls (B60)', async () => {
      const toolsExecute = jest.fn().mockResolvedValue({ ok: true });
      const calls: ChatOptions[] = [];
      const slowClient: LlmClient = {
        chat: jest.fn(async (request: ChatOptions) => {
          calls.push(request);
          // Each call takes 50ms; the deadline is 5ms, so the second
          // round must never start.
          await new Promise((resolve) => setTimeout(resolve, 50));
          return toolCallCompletion('getBudgetStatus', {});
        }),
      };
      const service = makeService(
        { ...DEFAULT_ENV, LLM_TOTAL_DEADLINE_MS: '5' },
        toolsExecute,
        slowClient,
      );
      const response = await service.chat(USER_ID, {
        message: 'deadline test',
      });
      expect(response.fallback).toBe(true);
      expect(calls).toHaveLength(1);
      // The one call that ran was capped at the remaining budget.
      expect(calls[0]?.timeoutMs).toBeLessThanOrEqual(5);
      expect(calls[0]?.timeoutMs).toBeGreaterThan(0);
    });

    it('hands tool failures to the model as error results', async () => {
      const toolsExecute = jest
        .fn()
        .mockRejectedValue(
          new ServiceUnavailableException(
            'Market data is unavailable right now.',
          ),
        );
      const { client, calls } = scriptedClient([
        toolCallCompletion('getStockQuote', { symbol: 'RELIANCE' }),
        contentCompletion('thinking'),
        contentCompletion(ANSWER_JSON),
      ]);
      const service = makeService(DEFAULT_ENV, toolsExecute, client);
      const response = await service.chat(USER_ID, { message: 'Hi' });
      expect(response.answer).toContain('dining out');
      const secondCall = calls[1];
      const toolMessage = secondCall?.messages.find(
        (message) => message.role === 'tool',
      );
      expect(toolMessage?.content).toContain(
        'Market data is unavailable right now.',
      );
    });

    it('rate-limits per user and caches identical queries', async () => {
      const toolsExecute = jest.fn().mockResolvedValue({ ok: true });
      const { client, calls } = scriptedClient([
        contentCompletion('thinking'),
        contentCompletion(ANSWER_JSON),
        contentCompletion('thinking'),
        contentCompletion(ANSWER_JSON),
      ]);
      const service = makeService(
        { ...DEFAULT_ENV, LLM_RATE_LIMIT_PER_MINUTE: '2' },
        toolsExecute,
        client,
      );
      const first = await service.chat(USER_ID, { message: 'first' });
      const cached = await service.chat(USER_ID, { message: 'first' });
      expect(cached).toEqual(first);
      expect(calls).toHaveLength(2); // second identical query was cached
      await service.chat(USER_ID, { message: 'second' });
      const error = await service.chat(USER_ID, { message: 'third' }).then(
        () => null,
        (caught: unknown) => caught,
      );
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    });

    it('rejects invalid requests before touching the model', async () => {
      const { client, calls } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      await expect(service.chat(USER_ID, { message: '  ' })).rejects.toThrow(
        HttpException,
      );
      expect(calls).toHaveLength(0);
    });
  });

  describe('explainStock', () => {
    const fundamentals = {
      symbol: 'RELIANCE',
      quote: { price: 1500 },
      technicals: { rsi14: 55 },
    };

    it('explains from pre-fetched evidence with the reasoning model', async () => {
      const toolsExecute = jest.fn().mockResolvedValue(fundamentals);
      const { client, calls } = scriptedClient([
        contentCompletion(ANSWER_JSON),
      ]);
      const service = makeService(DEFAULT_ENV, toolsExecute, client);
      const response = await service.explainStock(USER_ID, {
        symbol: 'reliance',
        question: 'Why is it up?',
      });
      expect(response.answer).toContain('dining out');
      expect(response.model).toBe(REASONING);
      expect(response.toolsUsed).toEqual(['getStockFundamentals']);
      expect(toolsExecute).toHaveBeenCalledWith(
        USER_ID,
        'getStockFundamentals',
        { symbol: 'RELIANCE' },
      );
      expect(calls[0]?.model).toBe(REASONING);
      expect(calls[0]?.maxTokens).toBe(16384);
      expect(JSON.stringify(calls[0]?.messages)).toContain('Why is it up?');
    });

    it('falls back to the computed figures when the model fails', async () => {
      const toolsExecute = jest.fn().mockResolvedValue(fundamentals);
      const { client } = scriptedClient([
        new LlmProviderError('The AI service is unavailable.'),
      ]);
      const service = makeService(DEFAULT_ENV, toolsExecute, client);
      const response = await service.explainStock(USER_ID, {
        symbol: 'RELIANCE',
      });
      expect(response.fallback).toBe(true);
      expect(response.metrics).toEqual({
        symbol: 'RELIANCE',
        fundamentals,
      });
    });

    it('falls back without calling the model when no API key is set', async () => {
      const toolsExecute = jest.fn().mockResolvedValue(fundamentals);
      const { client, calls } = scriptedClient([]);
      const service = makeService({}, toolsExecute, client);
      const response = await service.explainStock(USER_ID, {
        symbol: 'RELIANCE',
      });
      expect(response.fallback).toBe(true);
      expect(response.metrics?.fundamentals).toEqual(fundamentals);
      expect(calls).toHaveLength(0);
    });

    it('fails honestly when the data itself is unavailable', async () => {
      const toolsExecute = jest
        .fn()
        .mockRejectedValue(
          new ServiceUnavailableException('Market data is unavailable.'),
        );
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, toolsExecute, client);
      await expect(
        service.explainStock(USER_ID, { symbol: 'RELIANCE' }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('rejects invalid symbols', async () => {
      const { client } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      await expect(
        service.explainStock(USER_ID, { symbol: 'not a symbol!' }),
      ).rejects.toThrow(HttpException);
    });
  });

  describe('extractExpense', () => {
    const EXTRACTION_JSON = JSON.stringify({
      amount: 250,
      category: 'Food & Dining',
      date: '2026-11-23',
      merchant: 'coffee',
    });

    it('extracts through the model and reports the ai source', async () => {
      const { client, calls } = scriptedClient([
        contentCompletion(EXTRACTION_JSON),
      ]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const result = await service.extractExpense(USER_ID, {
        text: 'coffee 250',
        today: '2026-11-23',
      });
      expect(result).toEqual({
        amount: 250,
        category: 'Food & Dining',
        date: '2026-11-23',
        merchant: 'coffee',
        source: 'ai',
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]?.responseFormatJson).toBe(true);
    });

    it('normalizes the model category and defaults a null date to today', async () => {
      const { client } = scriptedClient([
        contentCompletion(
          JSON.stringify({
            amount: 15000,
            category: 'Housing',
            date: null,
            merchant: 'rent',
          }),
        ),
      ]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const result = await service.extractExpense(USER_ID, {
        text: 'rent 15000',
        today: '2026-11-23',
      });
      expect(result.category).toBe('Rent');
      expect(result.date).toBe('2026-11-23');
      expect(result.source).toBe('ai');
    });

    it('falls back to the local extractor when the model reply is unusable', async () => {
      const { client } = scriptedClient([contentCompletion('not json')]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const result = await service.extractExpense(USER_ID, {
        text: 'coffee 250',
        today: '2026-11-23',
      });
      expect(result.source).toBe('local');
      expect(result.amount).toBe(250);
      expect(result.category).toBe('Food & Dining');
    });

    it('falls back to the local extractor on provider errors', async () => {
      const { client } = scriptedClient([
        new LlmProviderError('The AI provider could not be reached.'),
      ]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      const result = await service.extractExpense(USER_ID, {
        text: 'cab 450',
        today: '2026-11-23',
      });
      expect(result.source).toBe('local');
      expect(result.category).toBe('Transport');
    });

    it('works without a key through the local extractor', async () => {
      const { client, calls } = scriptedClient([]);
      const service = makeService({}, jest.fn(), client);
      const result = await service.extractExpense('user-no-key', {
        text: 'coffee 250',
        today: '2026-11-23',
      });
      expect(result.source).toBe('local');
      expect(result.amount).toBe(250);
      expect(calls).toHaveLength(0);
    });

    it('says plainly when no amount can be found anywhere', async () => {
      const { client } = scriptedClient([]);
      const service = makeService({}, jest.fn(), client);
      await expect(
        service.extractExpense('user-no-amount', {
          text: 'coffee',
          today: '2026-11-23',
        }),
      ).rejects.toThrow("Couldn't find an amount in that text");
    });

    it('rate-limits per user', async () => {
      const { client } = scriptedClient([]);
      const service = makeService(
        { LLM_RATE_LIMIT_PER_MINUTE: '1' },
        jest.fn(),
        client,
      );
      await service.extractExpense('user-limited', {
        text: 'coffee 250',
        today: '2026-11-23',
      });
      const error = await service
        .extractExpense('user-limited', {
          text: 'coffee 250',
          today: '2026-11-23',
        })
        .then(
          () => null,
          (caught: unknown) => caught,
        );
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    });

    it('rejects invalid requests before touching the model', async () => {
      const { client, calls } = scriptedClient([]);
      const service = makeService(DEFAULT_ENV, jest.fn(), client);
      await expect(
        service.extractExpense(USER_ID, { text: '  ' }),
      ).rejects.toThrow(HttpException);
      expect(calls).toHaveLength(0);
    });
  });
});
