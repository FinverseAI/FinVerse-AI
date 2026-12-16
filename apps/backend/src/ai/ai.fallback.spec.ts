import type { ConfigService } from '@nestjs/config';
import { resolveAiConfig } from './ai.config';
import {
  FallbackLlmClient,
  MIN_FALLBACK_MS,
  NOT_CONFIGURED_MESSAGE,
  isFallbackEligible,
} from './ai.fallback';
import { createLlmClient } from './ai.module';
import {
  LlmProviderError,
  OpenAiCompatibleClient,
  type ChatCompletion,
  type ChatOptions,
  type LlmClient,
} from './ai.provider';

const NEMOTRON = 'nvidia/nemotron-3-super-120b-a12b';

function completion(model: string): ChatCompletion {
  return { content: 'ok', toolCalls: [], model, usage: null } as ChatCompletion;
}

function options(model = 'qwen/qwen-2.5-72b-instruct'): ChatOptions {
  return { model, messages: [], timeoutMs: 30_000 };
}

/** A client that fails the first call with `error`, then answers. */
function failingOnce(error: unknown) {
  const calls: ChatOptions[] = [];
  const inner: LlmClient = {
    chat: jest.fn(async (o: ChatOptions) => {
      calls.push(o);
      if (calls.length === 1) throw error;
      return completion(o.model);
    }),
  };
  return { inner, calls };
}

describe('isFallbackEligible', () => {
  it.each([
    [new LlmProviderError('x', 429), true],
    [new LlmProviderError('x', 500), true],
    [new LlmProviderError('x', 503), true],
    [new LlmProviderError('x', 408), true],
    [new LlmProviderError('unreachable'), true],
    [new LlmProviderError('x', 400), false],
    [new LlmProviderError('x', 401), false],
    [new LlmProviderError('x', 403), false],
    [new LlmProviderError('x', 404), false],
    [new LlmProviderError('slow', undefined, true), false],
    [new LlmProviderError(NOT_CONFIGURED_MESSAGE), false],
    [new Error('not a provider error'), false],
  ])('%s -> %s', (error, expected) => {
    expect(isFallbackEligible(error)).toBe(expected);
  });

  it('matches the message the real client throws without a key', async () => {
    const client = new OpenAiCompatibleClient(undefined, 'https://x');
    await expect(client.chat(options())).rejects.toThrow(
      NOT_CONFIGURED_MESSAGE,
    );
  });
});

describe('FallbackLlmClient.chat', () => {
  it('retries a 429 once on the fallback model', async () => {
    const { inner, calls } = failingOnce(new LlmProviderError('busy', 429));
    const result = await new FallbackLlmClient(inner, NEMOTRON).chat(options());
    expect(calls.map((c) => c.model)).toEqual([
      'qwen/qwen-2.5-72b-instruct',
      NEMOTRON,
    ]);
    expect(result.model).toBe(NEMOTRON);
  });

  it('does not retry a timeout: the time budget is spent', async () => {
    const error = new LlmProviderError('slow', undefined, true);
    const { inner, calls } = failingOnce(error);
    await expect(
      new FallbackLlmClient(inner, NEMOTRON).chat(options()),
    ).rejects.toBe(error);
    expect(calls).toHaveLength(1);
  });

  it('does not retry a bad request', async () => {
    const error = new LlmProviderError('bad', 400);
    const { inner, calls } = failingOnce(error);
    await expect(
      new FallbackLlmClient(inner, NEMOTRON).chat(options()),
    ).rejects.toBe(error);
    expect(calls).toHaveLength(1);
  });

  it('does not retry a call that already went to the fallback model', async () => {
    const error = new LlmProviderError('busy', 503);
    const { inner, calls } = failingOnce(error);
    await expect(
      new FallbackLlmClient(inner, NEMOTRON).chat(options(NEMOTRON)),
    ).rejects.toBe(error);
    expect(calls).toHaveLength(1);
  });

  it('gives the retry only the time left, and skips it below the minimum', async () => {
    let clock = 0;
    const now = () => clock;
    const slowFail = (spent: number): LlmClient => {
      let first = true;
      return {
        chat: jest.fn(async (o: ChatOptions) => {
          if (first) {
            first = false;
            clock += spent;
            throw new LlmProviderError('busy', 502);
          }
          return completion(o.model);
        }),
      };
    };
    const quick = slowFail(10_000);
    await new FallbackLlmClient(quick, NEMOTRON, now).chat(options());
    expect((quick.chat as jest.Mock).mock.calls[1][0].timeoutMs).toBe(20_000);

    clock = 0;
    const late = slowFail(30_000 - MIN_FALLBACK_MS + 1);
    await expect(
      new FallbackLlmClient(late, NEMOTRON, now).chat(options()),
    ).rejects.toThrow('busy');
    expect((late.chat as jest.Mock).mock.calls).toHaveLength(1);
  });
});

describe('FallbackLlmClient.chatStream', () => {
  async function collect(stream: AsyncGenerator<string>) {
    const out: string[] = [];
    for await (const delta of stream) out.push(delta);
    return out;
  }

  it('falls back when the stream fails before any token', async () => {
    const models: string[] = [];
    const inner: LlmClient = {
      chat: jest.fn(),
      // eslint-disable-next-line require-yield
      chatStream: async function* (o: ChatOptions) {
        models.push(o.model);
        if (models.length === 1) throw new LlmProviderError('busy', 503);
        yield 'from ';
        yield 'nemotron';
      },
    };
    const out = await collect(
      new FallbackLlmClient(inner, NEMOTRON).chatStream(options()),
    );
    expect(out.join('')).toBe('from nemotron');
    expect(models[1]).toBe(NEMOTRON);
  });

  it('does not retry a stream that broke after sending text', async () => {
    let calls = 0;
    const inner: LlmClient = {
      chat: jest.fn(),
      chatStream: async function* () {
        calls += 1;
        yield 'half';
        throw new LlmProviderError('dropped', 502);
      },
    };
    await expect(
      collect(new FallbackLlmClient(inner, NEMOTRON).chatStream(options())),
    ).rejects.toThrow('dropped');
    expect(calls).toBe(1);
  });
});

describe('companion and fallback config', () => {
  const resolve = (env: Record<string, string>) =>
    resolveAiConfig((key) => env[key]);

  it('defaults both to Nemotron 3 Super on OpenRouter', () => {
    const config = resolve({});
    expect(config.companionModel).toBe(NEMOTRON);
    expect(config.fallbackModel).toBe(NEMOTRON);
  });

  it('can be overridden, and the fallback turned off', () => {
    const config = resolve({
      LLM_MODEL_COMPANION: 'x/companion',
      LLM_MODEL_FALLBACK: 'none',
    });
    expect(config.companionModel).toBe('x/companion');
    expect(config.fallbackModel).toBeNull();
  });

  it('has no separate fallback on Meta, which serves one model', () => {
    const config = resolve({ LLM_PROVIDER: 'meta' });
    expect(config.fallbackModel).toBeNull();
    expect(config.companionModel).toBe(config.primaryModel);
  });

  it('wraps the client only when a fallback is configured', () => {
    const stub = (env: Record<string, string>) =>
      ({ get: (key: string) => env[key] }) as unknown as ConfigService;
    expect(createLlmClient(stub({ OPENROUTER_API_KEY: 'k' }))).toBeInstanceOf(
      FallbackLlmClient,
    );
    expect(
      createLlmClient(
        stub({ OPENROUTER_API_KEY: 'k', LLM_MODEL_FALLBACK: 'none' }),
      ),
    ).toBeInstanceOf(OpenAiCompatibleClient);
  });
});
