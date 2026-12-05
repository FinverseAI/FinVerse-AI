import { LlmProviderError, OpenAiCompatibleClient } from './ai.provider';

describe('OpenAiCompatibleClient', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  function jsonResponse(status: number, body: unknown) {
    return {
      ok: status >= 200 && status < 300,
      status,
      json: jest.fn().mockResolvedValue(body),
    };
  }

  it('sends the right request and parses content plus tool calls', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        model: 'qwen/qwen-2.5-72b-instruct',
        choices: [
          {
            message: {
              content: 'thinking',
              tool_calls: [
                {
                  id: 'call_1',
                  function: {
                    name: 'getBudgetStatus',
                    arguments: '{"month":"2026-11"}',
                  },
                },
              ],
            },
          },
        ],
      }),
    );
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
      { title: 'FinVerse AI' },
    );
    const result = await client.chat({
      model: 'qwen/qwen-2.5-72b-instruct',
      messages: [{ role: 'user', content: 'hello' }],
      timeoutMs: 5000,
      tools: [
        {
          type: 'function',
          function: {
            name: 'getBudgetStatus',
            description: 'budget',
            parameters: { type: 'object', properties: {} },
          },
        },
      ],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://example.test/v1/chat/completions');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-key');
    expect(headers['X-Title']).toBe('FinVerse AI');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('qwen/qwen-2.5-72b-instruct');
    expect(body.temperature).toBe(0.2);
    expect(body.tools).toHaveLength(1);
    expect(body.response_format).toBeUndefined();
    expect(result).toEqual({
      content: 'thinking',
      toolCalls: [
        {
          id: 'call_1',
          name: 'getBudgetStatus',
          arguments: '{"month":"2026-11"}',
        },
      ],
      model: 'qwen/qwen-2.5-72b-instruct',
      usage: null,
    });
  });

  it('passes through provider token usage when reported, and null when absent', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        model: 'deepseek/deepseek-r1-0528',
        choices: [{ message: { content: '{}' } }],
        usage: {
          prompt_tokens: 1240,
          completion_tokens: 486,
          total_tokens: 1726,
        },
      }),
    );
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    const withUsage = await client.chat({
      model: 'deepseek/deepseek-r1-0528',
      messages: [],
      timeoutMs: 5000,
    });
    expect(withUsage.usage).toEqual({
      promptTokens: 1240,
      completionTokens: 486,
      totalTokens: 1726,
    });
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        model: 'deepseek/deepseek-r1-0528',
        choices: [{ message: { content: '{}' } }],
      }),
    );
    const withoutUsage = await client.chat({
      model: 'deepseek/deepseek-r1-0528',
      messages: [],
      timeoutMs: 5000,
    });
    expect(withoutUsage.usage).toBeNull();
  });

  it('treats a partial usage block as no usage at all', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        choices: [{ message: { content: '{}' } }],
        usage: { prompt_tokens: 100, completion_tokens: 'many' },
      }),
    );
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    const result = await client.chat({
      model: 'm',
      messages: [],
      timeoutMs: 5000,
    });
    expect(result.usage).toBeNull();
  });

  it('sends tool_choice auto when tools are given, and a forced tool when asked', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { choices: [{ message: { content: '{}' } }] }),
    );
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    const tool = {
      type: 'function' as const,
      function: {
        name: 'applyScreenerFilters',
        description: 'filters',
        parameters: { type: 'object', properties: {} },
      },
    };
    await client.chat({
      model: 'm',
      messages: [],
      tools: [tool],
      timeoutMs: 5000,
    });
    const autoBody = JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string,
    );
    expect(autoBody.tool_choice).toBe('auto');
    await client.chat({
      model: 'm',
      messages: [],
      tools: [tool],
      toolChoice: {
        type: 'function',
        function: { name: 'applyScreenerFilters' },
      },
      timeoutMs: 5000,
    });
    const forcedBody = JSON.parse(
      (fetchMock.mock.calls[1] as [string, RequestInit])[1].body as string,
    );
    expect(forcedBody.tool_choice).toEqual({
      type: 'function',
      function: { name: 'applyScreenerFilters' },
    });
  });

  it('requests JSON object mode when asked', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { choices: [{ message: { content: '{}' } }] }),
    );
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    await client.chat({
      model: 'm',
      messages: [],
      responseFormatJson: true,
      timeoutMs: 5000,
    });
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string,
    );
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('throws a provider error with the status on non-2xx, without the body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(429, { error: { message: 'rate limited' } }),
    );
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    const error = await client
      .chat({ model: 'm', messages: [], timeoutMs: 5000 })
      .then(
        () => null,
        (caught: unknown) => caught,
      );
    expect(error).toBeInstanceOf(LlmProviderError);
    expect((error as LlmProviderError).status).toBe(429);
    expect((error as LlmProviderError).timedOut).toBe(false);
    expect((error as LlmProviderError).message).not.toContain('rate limited');
  });

  it('reports timeouts distinctly', async () => {
    const timeoutError = new Error('timed out');
    timeoutError.name = 'TimeoutError';
    fetchMock.mockRejectedValue(timeoutError);
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    const error = await client
      .chat({ model: 'm', messages: [], timeoutMs: 5000 })
      .then(
        () => null,
        (caught: unknown) => caught,
      );
    expect(error).toBeInstanceOf(LlmProviderError);
    expect((error as LlmProviderError).timedOut).toBe(true);
  });

  it('rejects a missing API key without calling the network', async () => {
    const client = new OpenAiCompatibleClient(
      undefined,
      'https://example.test/v1',
    );
    await expect(
      client.chat({ model: 'm', messages: [], timeoutMs: 5000 }),
    ).rejects.toThrow(LlmProviderError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects malformed provider responses', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { choices: [] }));
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    await expect(
      client.chat({ model: 'm', messages: [], timeoutMs: 5000 }),
    ).rejects.toThrow(LlmProviderError);
  });

  it('sends X-Title only when a title is passed (OpenRouter-only header)', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { choices: [{ message: { content: '{}' } }] }),
    );
    const titled = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
      { title: 'FinVerse AI' },
    );
    await titled.chat({ model: 'm', messages: [], timeoutMs: 5000 });
    const titledHeaders = fetchMock.mock.calls[0][1].headers as Record<
      string,
      string
    >;
    expect(titledHeaders['X-Title']).toBe('FinVerse AI');
    const untitled = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    await untitled.chat({ model: 'm', messages: [], timeoutMs: 5000 });
    const untitledHeaders = fetchMock.mock.calls[1][1].headers as Record<
      string,
      string
    >;
    expect(untitledHeaders['X-Title']).toBeUndefined();
    expect(untitledHeaders.Authorization).toBe('Bearer test-key');
  });

  it('parses a Meta-style usage block with extra detail fields', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        model: 'muse-wonder-1.0',
        choices: [{ message: { content: '{}' } }],
        usage: {
          prompt_tokens: 1500,
          completion_tokens: 500,
          total_tokens: 2000,
          // OpenAI-shaped detail blocks carry extra fields; the
          // parser takes the three counts and ignores the rest.
          prompt_tokens_details: { cached_tokens: 200, audio_tokens: 0 },
          completion_tokens_details: { reasoning_tokens: 320 },
        },
      }),
    );
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://api.meta.ai/v1',
    );
    const result = await client.chat({
      model: 'muse-wonder-1.0',
      messages: [],
      timeoutMs: 5000,
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.meta.ai/v1/chat/completions',
    );
    expect(result.model).toBe('muse-wonder-1.0');
    expect(result.usage).toEqual({
      promptTokens: 1500,
      completionTokens: 500,
      totalTokens: 2000,
    });
  });
});

describe('OpenAiCompatibleClient.chatStream (item 19)', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  /** A fake SSE response whose bytes arrive in the given TCP chunks. */
  function sseResponse(chunks: string[]) {
    const encoder = new TextEncoder();
    const buffers = chunks.map((chunk) => encoder.encode(chunk));
    let index = 0;
    return {
      ok: true,
      status: 200,
      body: {
        getReader() {
          return {
            read: async () => {
              if (index >= buffers.length) {
                return { done: true, value: undefined };
              }
              return { done: false, value: buffers[index++] };
            },
            releaseLock: () => {},
          };
        },
      },
    };
  }

  function sseEvent(content: string): string {
    return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
  }

  async function collect(stream: AsyncGenerator<string>): Promise<string[]> {
    const deltas: string[] = [];
    for await (const delta of stream) deltas.push(delta);
    return deltas;
  }

  it('yields provider deltas as they arrive, reassembling lines split across chunks', async () => {
    // The first SSE line is split mid-token across two TCP chunks.
    fetchMock.mockResolvedValue(
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Hel',
        'lo "}}]}\n\ndata: {"choices":[{"delta":{"content":"world"}}]}\n\ndata: [DONE]\n\n',
      ]),
    );
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    const deltas = await collect(
      client.chatStream({ model: 'm', messages: [], timeoutMs: 5000 }),
    );
    expect(deltas.join('')).toBe('Hello world');
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string,
    );
    expect(body.stream).toBe(true);
    expect(body.model).toBe('m');
  });

  it('skips malformed data lines and tool-call deltas instead of failing', async () => {
    fetchMock.mockResolvedValue(
      sseResponse([
        ': a comment line\n\n' +
          'data: not-json\n\n' +
          `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [] } }] })}\n\n` +
          sseEvent('ok') +
          'data: [DONE]\n\n',
      ]),
    );
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    const deltas = await collect(
      client.chatStream({ model: 'm', messages: [], timeoutMs: 5000 }),
    );
    expect(deltas).toEqual(['ok']);
  });

  it('throws a provider error with the status on non-2xx', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 402 });
    const client = new OpenAiCompatibleClient(
      'test-key',
      'https://example.test/v1',
    );
    await expect(
      collect(client.chatStream({ model: 'm', messages: [], timeoutMs: 5000 })),
    ).rejects.toMatchObject({ status: 402 });
  });

  it('rejects a missing API key without calling the network', async () => {
    const client = new OpenAiCompatibleClient(
      undefined,
      'https://example.test/v1',
    );
    await expect(
      collect(client.chatStream({ model: 'm', messages: [], timeoutMs: 5000 })),
    ).rejects.toThrow(LlmProviderError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
