import { currentAiUser } from './ai-usage.context';
import type { AiBudget } from './ai.budget';
import {
  LlmProviderError,
  type ChatCompletion,
  type ChatOptions,
  type LlmClient,
} from './ai.provider';

/**
 * Thrown when the user has used up today's AI allowance. It is an
 * LlmProviderError on purpose: every AI caller already turns that into
 * the checked template or the plain numbers, so reaching the cap
 * degrades the answer instead of failing the request.
 */
export class AiBudgetExceededError extends LlmProviderError {
  constructor() {
    super('Daily AI limit reached for this account.', 429);
  }
}

/** Rough token count for streamed text, which reports no usage. */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Week 5 (21 Dec 2026): the model client with the per-user daily cap.
 * Wraps the real client; every model call in the app goes through it.
 * Calls with no signed-in user in the request context pass through
 * uncounted (scheduled jobs).
 */
export class MeteredLlmClient implements LlmClient {
  readonly chatStream?: LlmClient['chatStream'];

  constructor(
    private readonly inner: LlmClient,
    private readonly budget: AiBudget,
  ) {
    if (typeof inner.chatStream === 'function') {
      this.chatStream = (options) => this.stream(options);
    }
  }

  async chat(options: ChatOptions): Promise<ChatCompletion> {
    const userId = await this.admit();
    const completion = await this.inner.chat(options);
    if (userId) {
      const tokens =
        completion.usage?.totalTokens ??
        estimateTokens(
          options.messages.map((m) => m.content).join('') +
            (completion.content ?? ''),
        );
      await this.budget.record(userId, tokens);
    }
    return completion;
  }

  private async *stream(options: ChatOptions): AsyncGenerator<string> {
    const userId = await this.admit();
    let text = '';
    try {
      for await (const delta of this.inner.chatStream!(options)) {
        text += delta;
        yield delta;
      }
    } finally {
      if (userId) {
        await this.budget.record(
          userId,
          estimateTokens(
            options.messages.map((m) => m.content).join('') + text,
          ),
        );
      }
    }
  }

  /** The current user, after checking they are under today's limits. */
  private async admit(): Promise<string | undefined> {
    const userId = currentAiUser();
    if (!userId) return undefined;
    if (!(await this.budget.allows(userId))) {
      await this.budget.recordRefusal(userId);
      throw new AiBudgetExceededError();
    }
    return userId;
  }
}
