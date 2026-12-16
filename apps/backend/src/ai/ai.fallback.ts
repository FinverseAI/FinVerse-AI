import { Logger } from '@nestjs/common';
import {
  LlmProviderError,
  NOT_CONFIGURED_MESSAGE,
  type ChatCompletion,
  type ChatOptions,
  type LlmClient,
} from './ai.provider';

/**
 * Model fallback (16 Dec 2026): wraps the real client and retries a
 * failed call ONCE on the fallback model (NVIDIA Nemotron by default,
 * see ai.config.ts).
 *
 * Only fast, transient failures fall back:
 * - 408, 429 and 5xx from the provider;
 * - the provider could not be reached, or sent a malformed reply.
 *
 * These never fall back:
 * - a timeout: the time budget is already spent, and the caller's
 *   deadline (B60) must not be exceeded by a second call;
 * - 400/401/403/404: the request or the key is wrong, and another
 *   model would fail the same way (or bill the wrong account);
 * - "not configured": there is no key at all;
 * - a call already made to the fallback model.
 *
 * The fallback call gets only the time the first call left over
 * (options.timeoutMs minus elapsed), and is skipped when less than
 * MIN_FALLBACK_MS remains, so the wrapper can never make a request
 * slower than its deadline. The answer still goes through the same
 * guardrail as any other model answer: the fallback changes WHO
 * writes the text, never what is checked.
 */
export const MIN_FALLBACK_MS = 5_000;
export { NOT_CONFIGURED_MESSAGE };

export function isFallbackEligible(error: unknown): boolean {
  if (!(error instanceof LlmProviderError)) return false;
  if (error.timedOut) return false;
  if (error.message === NOT_CONFIGURED_MESSAGE) return false;
  const status = error.status;
  if (status === undefined) return true;
  return status === 408 || status === 429 || status >= 500;
}

export class FallbackLlmClient implements LlmClient {
  private readonly logger = new Logger(FallbackLlmClient.name);

  constructor(
    private readonly inner: LlmClient,
    private readonly fallbackModel: string,
    private readonly now: () => number = Date.now,
  ) {}

  async chat(options: ChatOptions): Promise<ChatCompletion> {
    const started = this.now();
    try {
      return await this.inner.chat(options);
    } catch (error) {
      const retry = this.retryOptions(options, error, started);
      if (!retry) throw error;
      return this.inner.chat(retry);
    }
  }

  async *chatStream(options: ChatOptions): AsyncGenerator<string> {
    if (!this.inner.chatStream) {
      yield (await this.chat(options)).content ?? '';
      return;
    }
    const started = this.now();
    let yielded = false;
    try {
      for await (const delta of this.inner.chatStream(options)) {
        yielded = true;
        yield delta;
      }
      return;
    } catch (error) {
      // Text already sent cannot be taken back, so a stream that broke
      // midway is not retried — the caller's parser sees the error.
      if (yielded) throw error;
      const retry = this.retryOptions(options, error, started);
      if (!retry) throw error;
      yield* this.inner.chatStream(retry);
    }
  }

  private retryOptions(
    options: ChatOptions,
    error: unknown,
    started: number,
  ): ChatOptions | null {
    if (options.model === this.fallbackModel) return null;
    if (!isFallbackEligible(error)) return null;
    const remaining = options.timeoutMs - (this.now() - started);
    if (remaining < MIN_FALLBACK_MS) return null;
    // Only the model names and the status are logged — never the
    // messages, which carry the user's financial data.
    this.logger.warn(
      `Model ${options.model} failed (${
        (error as LlmProviderError).status ?? 'no status'
      }); retrying once on ${this.fallbackModel}.`,
    );
    return { ...options, model: this.fallbackModel, timeoutMs: remaining };
  }
}
