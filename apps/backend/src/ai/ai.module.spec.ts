import type { ConfigService } from '@nestjs/config';
import { createLlmClient } from './ai.module';

describe('createLlmClient provider wiring', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  function stubConfig(env: Record<string, string>): ConfigService {
    return { get: (key: string) => env[key] } as unknown as ConfigService;
  }

  function jsonResponse(body: unknown) {
    return {
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(body),
    };
  }

  async function callOnce(env: Record<string, string>) {
    fetchMock.mockResolvedValue(
      jsonResponse({
        model: 'm',
        choices: [{ message: { content: '{}' } }],
      }),
    );
    const client = createLlmClient(stubConfig(env));
    await client.chat({
      model: 'probe',
      messages: [],
      timeoutMs: 5000,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    return { url, headers: init.headers as Record<string, string> };
  }

  it('wires openrouter by default: OpenRouter URL + X-Title header', async () => {
    const { url, headers } = await callOnce({
      OPENROUTER_API_KEY: 'or-key',
    });
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(headers.Authorization).toBe('Bearer or-key');
    expect(headers['X-Title']).toBe('FinVerse AI');
  });

  it('wires meta when LLM_PROVIDER=meta: Meta URL, no X-Title header', async () => {
    const { url, headers } = await callOnce({
      LLM_PROVIDER: 'meta',
      META_API_KEY: 'meta-key',
    });
    expect(url).toBe('https://api.meta.ai/v1/chat/completions');
    expect(headers.Authorization).toBe('Bearer meta-key');
    expect(headers['X-Title']).toBeUndefined();
  });

  it('fails loudly on an invalid LLM_PROVIDER instead of building a client', () => {
    expect(() => createLlmClient(stubConfig({ LLM_PROVIDER: 'groq' }))).toThrow(
      'Invalid LLM_PROVIDER "groq"',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
