import { ConfigService } from '@nestjs/config';
import type { RagIngestService } from '../rag/rag.ingest';
import type { RagRetrievalService } from '../rag/rag.retrieval';
import type { RagService } from '../rag/rag.service';
import type { GuardrailService } from './ai.guardrail.service';
import type { ChatOptions, LlmClient } from './ai.provider';
import { AiService, type AiChatStreamEvent } from './ai.service';
import type { AiTools } from './ai.tools';

const USER_ID = 'user-123';
const PRIMARY = 'qwen/qwen-2.5-72b-instruct';
const REASONING = 'deepseek/deepseek-r1-0528';

/** A verified answer, long enough to split into several 120-char chunks. */
const ANSWER_JSON = JSON.stringify({
  answer:
    'You spent more on food this month because of dining out: your Food & Dining spending reached ₹8,200, which is the largest share of your budget and well above your usual weekly pattern.',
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

/**
 * An UNVERIFIED answer: the model invents ₹9,999, which no tool
 * returned. The stream must never emit it — not even briefly.
 */
const UNVERIFIED_JSON = JSON.stringify({
  answer:
    'You spent ₹9,999 on Food & Dining this month, which is far above your usual spending and the main reason your budget is tight.',
  claims: [
    {
      text: 'You spent ₹9,999 on Food & Dining.',
      source: {
        tool: 'getCategorySpending',
        values: { totalSpent: 9999 },
      },
    },
  ],
  refused: false,
  refusalReason: null,
});

const BUDGET = {
  available: true,
  totalSpent: 8200,
  totalBudgeted: 10000,
  totalRemaining: 1800,
  month: '2026-11',
  categories: [],
};
const GOALS = {
  totalSaved: 5000,
  totalTarget: 50000,
  goals: [
    {
      name: 'Emergency fund',
      saved: 5000,
      target: 50000,
      progressPercent: 10,
    },
  ],
};

async function collect(
  stream: AsyncGenerator<AiChatStreamEvent>,
): Promise<AiChatStreamEvent[]> {
  const events: AiChatStreamEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

function chunkText(events: AiChatStreamEvent[]): string {
  return events
    .filter(
      (event): event is Extract<AiChatStreamEvent, { type: 'chunk' }> =>
        event.type === 'chunk',
    )
    .map((event) => event.text)
    .join('');
}

function doneEvent(events: AiChatStreamEvent[]) {
  const done = events.find((event) => event.type === 'done');
  if (!done || done.type !== 'done') throw new Error('No done event');
  return done.response;
}

/**
 * A mock LLM whose final answer arrives as token-sized slices through
 * chatStream (the tool rounds still use chat, which returns no tool
 * calls). `streamCalls` / `chatCalls` prove which transport each call
 * used.
 */
function streamingClient(
  answerJson: string,
  sliceSize = 7,
): {
  client: LlmClient;
  chatCalls: ChatOptions[];
  streamCalls: ChatOptions[];
} {
  const chatCalls: ChatOptions[] = [];
  const streamCalls: ChatOptions[] = [];
  const client: LlmClient = {
    chat: async (request: ChatOptions) => {
      chatCalls.push(request);
      return { content: null, toolCalls: [], model: 'test-model', usage: null };
    },
    chatStream: async function* (request: ChatOptions) {
      streamCalls.push(request);
      for (let i = 0; i < answerJson.length; i += sliceSize) {
        yield answerJson.slice(i, i + sliceSize);
      }
    },
  };
  return { client, chatCalls, streamCalls };
}

function verifyMock(passed: boolean): GuardrailService {
  return {
    verify: jest.fn().mockResolvedValue({
      passed,
      checksPassed: passed ? 1 : 0,
      checksFailed: passed ? 0 : 1,
      failures: [],
      checks: [],
    }),
  } as unknown as GuardrailService;
}

function makeService(
  env: Record<string, string>,
  client: LlmClient,
  guardrail: GuardrailService,
) {
  const config = { get: (key: string) => env[key] } as unknown as ConfigService;
  const tools = {
    financeAnswer: jest.fn().mockResolvedValue(null),
    execute: jest.fn(async (_userId: string, name: string) => {
      if (name === 'getBudgetStatus') return BUDGET;
      if (name === 'getGoalProgress') return GOALS;
      if (name === 'getPortfolioSummary') return { available: true };
      return { available: false };
    }),
  } as unknown as AiTools;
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

const ANSWER_TEXT =
  'You spent more on food this month because of dining out: your Food & Dining spending reached ₹8,200, which is the largest share of your budget and well above your usual weekly pattern.';

describe('AiService.chatStream (item 19)', () => {
  it('streams the verified answer in chunks fed by the provider token stream', async () => {
    const { client, chatCalls, streamCalls } = streamingClient(ANSWER_JSON);
    const service = makeService(DEFAULT_ENV, client, verifyMock(true));
    const events = await collect(
      service.chatStream(USER_ID, { message: 'Why did I overspend on food?' }),
    );

    // The final answer arrived through chatStream (one streaming call),
    // not through chat() — chat() ran only the tool round.
    expect(streamCalls).toHaveLength(1);
    expect(chatCalls).toHaveLength(1);
    expect(streamCalls[0]?.responseFormatJson).toBe(true);

    const chunks = events.filter((event) => event.type === 'chunk');
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.type).toBe('chunk');
      if (chunk.type === 'chunk') expect(chunk.source).toBe('model');
    }
    expect(chunkText(events)).toBe(ANSWER_TEXT);
    const done = doneEvent(events);
    expect(done.answer).toBe(ANSWER_TEXT);
    expect(done.verification.status).toBe('verified');
    expect(done.model).toBe(PRIMARY);
    expect(done.citations).toHaveLength(1);
  });

  it('never emits an unverified number: verification failure yields the template as one honest block', async () => {
    const { client, streamCalls } = streamingClient(UNVERIFIED_JSON);
    const service = makeService(DEFAULT_ENV, client, verifyMock(false));
    const events = await collect(
      service.chatStream(USER_ID, { message: 'Why did I overspend on food?' }),
    );

    // Both the first attempt and the correction retry streamed (and
    // both failed verification), so the template is what is emitted.
    expect(streamCalls).toHaveLength(2);
    const joined = chunkText(events);
    expect(joined).not.toContain('9,999');
    expect(joined).not.toContain('9999');
    // The template is built only from verified numbers (₹8,200).
    expect(joined).toContain('8,200');
    const chunks = events.filter((event) => event.type === 'chunk');
    expect(chunks).toHaveLength(1);
    if (chunks[0]?.type === 'chunk') expect(chunks[0].source).toBe('template');
    const done = doneEvent(events);
    expect(done.verification.status).toBe('template');
    expect(done.answer).not.toContain('9,999');
    expect(done.model).toBeNull();
  });

  it('emits no chunk for the no-key fallback — only done with fallback and metrics', async () => {
    const { client } = streamingClient(ANSWER_JSON);
    const service = makeService({}, client, verifyMock(true));
    const events = await collect(
      service.chatStream(USER_ID, { message: 'How is my budget?' }),
    );

    expect(events.filter((event) => event.type === 'chunk')).toHaveLength(0);
    const done = doneEvent(events);
    expect(done.fallback).toBe(true);
    expect(done.fallbackReason).toContain('not configured');
    expect(done.metrics).toHaveProperty('getBudgetStatus');
    expect(done.answer).toBeNull();
    expect(done.model).toBeNull();
  });

  it('serves a repeat question from cache without calling the provider again', async () => {
    const { client, streamCalls } = streamingClient(ANSWER_JSON);
    const service = makeService(DEFAULT_ENV, client, verifyMock(true));
    const message = { message: 'Why did I overspend on food?' };
    await collect(service.chatStream(USER_ID, message));
    const second = await collect(service.chatStream(USER_ID, message));

    expect(streamCalls).toHaveLength(1);
    expect(chunkText(second)).toBe(ANSWER_TEXT);
    expect(doneEvent(second).verification.status).toBe('verified');
  });

  it('rejects an invalid request instead of streaming', async () => {
    const { client } = streamingClient(ANSWER_JSON);
    const service = makeService(DEFAULT_ENV, client, verifyMock(true));
    await expect(collect(service.chatStream(USER_ID, {}))).rejects.toThrow();
  });
});
