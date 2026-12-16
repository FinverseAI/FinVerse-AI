/**
 * The LLM client behind a narrow interface, so the AI service (and its
 * tests) never touch the provider's HTTP API directly. The implementation
 * is plain fetch against an OpenAI-compatible chat-completions endpoint —
 * no SDK dependency — pointed at OpenRouter by default, or at the Meta
 * Model API (https://api.meta.ai/v1) when LLM_PROVIDER=meta. Both speak
 * the same request/response shape, so one client serves both.
 *
 * The API key travels only in the Authorization header of the provider
 * request. It is never logged, never returned, and never appears in an
 * error message.
 */

export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: ChatRole;
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ToolCall {
  id: string;
  name: string;
  /** Raw JSON string of the arguments, as the model sent them. */
  arguments: string;
}

export interface ChatCompletion {
  content: string | null;
  toolCalls: ToolCall[];
  model: string;
  /**
   * Token usage reported by the provider, when it reports any. The
   * Phase 5 evaluation turns this into measured API cost; a provider
   * that omits usage yields null, and the eval says so instead of
   * estimating from characters.
   */
  usage: TokenUsage | null;
}

/** Token counts for one completion, as reported by the provider. */
export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatOptions {
  model: string;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  /** Force one tool call (used by the NL screener translation). */
  toolChoice?: { type: 'function'; function: { name: string } };
  /** Ask for a JSON object response (structured output). */
  responseFormatJson?: boolean;
  maxTokens?: number;
  timeoutMs: number;
}

export class LlmProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly timedOut = false,
  ) {
    super(message);
  }
}

export interface LlmClient {
  chat(options: ChatOptions): Promise<ChatCompletion>;
  /**
   * Token streaming (item 19): the same chat completion, delivered as
   * the provider's SSE `data:` deltas arrive. Optional so existing
   * mocks keep working — the AI service falls back to `chat()` when a
   * client does not stream. The deltas are raw model text; the caller
   * (AiService) is responsible for verification before anything
   * reaches the user.
   */
  chatStream?(options: ChatOptions): AsyncGenerator<string>;
}

export const LLM_CLIENT = 'LLM_CLIENT';

/** Thrown by the client when no API key is set (never retried). */
export const NOT_CONFIGURED_MESSAGE = 'The AI provider is not configured.';

/** Kept low: factual answers should not wander. */
const TEMPERATURE = 0.2;
const DEFAULT_MAX_TOKENS = 2048;

export interface OpenAiCompatibleClientOptions {
  /**
   * App title sent as the OpenRouter-specific `X-Title` header.
   * Only OpenRouter reads it; other providers must not receive it,
   * so it is set only when the caller passes it.
   */
  title?: string;
}

export class OpenAiCompatibleClient implements LlmClient {
  constructor(
    private readonly apiKey: string | undefined,
    private readonly baseUrl: string,
    private readonly options: OpenAiCompatibleClientOptions = {},
  ) {}

  async chat(options: ChatOptions): Promise<ChatCompletion> {
    if (!this.apiKey) {
      throw new LlmProviderError(NOT_CONFIGURED_MESSAGE);
    }
    const response = await this.postCompletions(options, false);
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new LlmProviderError(
        'The AI provider returned an invalid response.',
      );
    }
    return parseCompletion(data);
  }

  /**
   * True token streaming (item 19): POST with `stream: true` and yield
   * each `choices[0].delta.content` as the provider's SSE events
   * arrive, instead of waiting for the whole completion. Lines split
   * across TCP chunks are reassembled from the buffer; `[DONE]` ends
   * the stream. Tool-call deltas carry no content and are skipped —
   * the streamed call sites (the guarded structured answer) never
   * request tools. Usage is not collected from the stream: the
   * non-streaming path stays the source of measured cost.
   */
  async *chatStream(options: ChatOptions): AsyncGenerator<string> {
    if (!this.apiKey) {
      throw new LlmProviderError(NOT_CONFIGURED_MESSAGE);
    }
    const response = await this.postCompletions(options, true);
    const body = response.body;
    if (!body) {
      throw new LlmProviderError(
        'The AI provider returned an invalid response.',
      );
    }
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline = buffer.indexOf('\n');
        while (newline !== -1) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          const content = parseStreamLine(line);
          if (content === '[DONE]') return;
          if (content !== null) yield content;
          newline = buffer.indexOf('\n');
        }
      }
      buffer += decoder.decode();
      const tail = buffer.trim();
      if (tail !== '') {
        const content = parseStreamLine(tail);
        if (content !== null && content !== '[DONE]') yield content;
      }
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * The shared POST to /chat/completions. `stream: true` is sent only
   * for the streaming call — JSON.stringify drops the `undefined` on
   * the non-streaming call, so its request body is unchanged.
   */
  private async postCompletions(
    options: ChatOptions,
    stream: boolean,
  ): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          ...(this.options.title ? { 'X-Title': this.options.title } : {}),
        },
        body: JSON.stringify({
          model: options.model,
          messages: options.messages,
          tools: options.tools,
          tool_choice:
            options.toolChoice ?? (options.tools ? 'auto' : undefined),
          response_format: options.responseFormatJson
            ? { type: 'json_object' }
            : undefined,
          temperature: TEMPERATURE,
          max_tokens: options.maxTokens ?? DEFAULT_MAX_TOKENS,
          stream: stream ? true : undefined,
        }),
        signal: AbortSignal.timeout(options.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new LlmProviderError(
          'The AI provider took too long to respond.',
          undefined,
          true,
        );
      }
      throw new LlmProviderError('The AI provider could not be reached.');
    }
    if (!response.ok) {
      // Only the status is kept; provider error bodies can contain
      // request echoes and are never surfaced.
      throw new LlmProviderError(
        'The AI provider returned an error.',
        response.status,
      );
    }
    return response;
  }
}

/**
 * One SSE `data:` line from a streaming completion: the delta content,
 * '[DONE]' when the provider ends the stream, or null for anything
 * that carries no text (comments, empty lines, non-data fields,
 * tool-call deltas, malformed JSON — a malformed chunk is skipped,
 * not fatal, because the accumulated text is still parsed as a whole
 * by the caller and a bad chunk cannot silently corrupt it).
 */
function parseStreamLine(line: string): string | null {
  if (!line.startsWith('data:')) return null;
  const data = line.slice(5).trim();
  if (data === '[DONE]') return '[DONE]';
  if (data === '') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const choices = (parsed as Record<string, unknown>).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const delta = (choices[0] as Record<string, unknown> | undefined)?.delta as
    Record<string, unknown> | undefined;
  if (!delta || typeof delta !== 'object') return null;
  return typeof delta.content === 'string' ? delta.content : null;
}

function parseCompletion(data: unknown): ChatCompletion {
  if (!data || typeof data !== 'object') {
    throw new LlmProviderError('The AI provider returned an invalid response.');
  }
  const record = data as Record<string, unknown>;
  const choices = record.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new LlmProviderError('The AI provider returned no answer.');
  }
  const message = (choices[0] as Record<string, unknown> | undefined)
    ?.message as Record<string, unknown> | undefined;
  if (!message || typeof message !== 'object') {
    throw new LlmProviderError('The AI provider returned an invalid response.');
  }
  const content = typeof message.content === 'string' ? message.content : null;
  const toolCalls: ToolCall[] = [];
  const rawCalls = message.tool_calls;
  if (Array.isArray(rawCalls)) {
    for (const call of rawCalls) {
      if (!call || typeof call !== 'object') continue;
      const entry = call as Record<string, unknown>;
      const fn = entry.function as Record<string, unknown> | undefined;
      if (
        typeof entry.id === 'string' &&
        fn &&
        typeof fn.name === 'string' &&
        typeof fn.arguments === 'string'
      ) {
        toolCalls.push({
          id: entry.id,
          name: fn.name,
          arguments: fn.arguments,
        });
      }
    }
  }
  return {
    content,
    toolCalls,
    model: typeof record.model === 'string' ? record.model : '',
    usage: parseUsage(record.usage),
  };
}

/**
 * Parse the provider's usage block defensively: all three counts must
 * be finite numbers, otherwise the whole block is null — a partial
 * usage block would understate cost, which is worse than none.
 */
function parseUsage(value: unknown): TokenUsage | null {
  if (!value || typeof value !== 'object') return null;
  const usage = value as Record<string, unknown>;
  const promptTokens = usage.prompt_tokens;
  const completionTokens = usage.completion_tokens;
  const totalTokens = usage.total_tokens;
  if (
    typeof promptTokens !== 'number' ||
    !Number.isFinite(promptTokens) ||
    typeof completionTokens !== 'number' ||
    !Number.isFinite(completionTokens) ||
    typeof totalTokens !== 'number' ||
    !Number.isFinite(totalTokens)
  ) {
    return null;
  }
  return { promptTokens, completionTokens, totalTokens };
}
