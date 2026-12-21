import { AiBudgetExceededError } from './ai.metered-client';
import { randomUUID } from 'node:crypto';
import {
  ADVICE_REFUSAL,
  ADVICE_REFUSAL_REASON,
  isAdviceRequest,
} from './advice-boundary';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeSymbol } from '../market/market.validation';
import { RagIngestService } from '../rag/rag.ingest';
import {
  isReadinessAssessment,
  type ReadinessAssessment,
} from '../readiness/readiness.formula';
import {
  formatRetrievedContext,
  formatScreenResults,
} from '../rag/rag.prompts';
import {
  RagRetrievalService,
  type RetrievedContext,
} from '../rag/rag.retrieval';
import { RagService } from '../rag/rag.service';
import { ScreenFiltersSchema } from '../rag/rag.validation';
import { AiResponseCache } from './ai.cache';
import {
  AI_BALANCE_CACHE_TTL_MS,
  AI_NOT_CONFIGURED_REASON,
  checkOpenRouterBalance,
  metaBalanceUnavailable,
  type AiBalanceCheck,
  type AiStatusResponse,
} from './ai.balance';
import { resolveAiConfig, type AiConfig } from './ai.config';
import { extractExpenseLocally, resolveExpenseCategory } from './ai.extract';
import {
  buildReadinessGuardrailContext,
  chunksFromRetrieved,
  chunksFromToolResults,
  type GuardrailChunk,
  type GuardrailContext,
  type VerificationState,
} from './ai.guardrail';
import { GuardrailService } from './ai.guardrail.service';
import {
  chatTemplate,
  explainNewsTemplate,
  explainStockTemplate,
  readinessTemplate,
  screenTemplate,
  summariseHeadlineTemplate,
  type TemplateAnswer,
} from './ai.guardrail-templates';
import {
  LLM_CLIENT,
  LlmProviderError,
  type ChatMessage,
  type ChatOptions,
  type LlmClient,
  type ToolCall,
} from './ai.provider';
import {
  AI_DISCLAIMER,
  NEWS_EXPLANATION_INTRO,
  NEWS_SUMMARY_INTRO,
  NO_RETRIEVED_CONTEXT_NOTE,
  READINESS_EXPLANATION_MAX_DATA_CHARS,
  SCREENER_SUMMARY_INTRO,
  SCREENER_TRANSLATION_INTRO,
  STOCK_EXPLANATION_INTRO,
  STRUCTURED_OUTPUT_INSTRUCTIONS,
  SYSTEM_PROMPT,
  buildExtractionMessages,
  buildReadinessExplanationMessages,
  correctionPrompt,
  guardrailCorrectionPrompt,
} from './ai.prompts';
import { AiRateLimiter } from './ai.rate-limit';
import {
  AI_TOOL_DEFINITIONS,
  APPLY_SCREENER_FILTERS_TOOL,
  AiTools,
  istDateKey,
} from './ai.tools';
import {
  AiAnswerSchema,
  ChatRequestSchema,
  ExplainNewsRequestSchema,
  ExplainReadinessRequestSchema,
  ExplainStockRequestSchema,
  ExpenseExtractionSchema,
  ExtractExpenseRequestSchema,
  ScreenQueryRequestSchema,
  firstIssueMessage,
  parseStructuredJson,
  type AiAnswer,
  type AiClaim,
  type ExpenseExtraction,
} from './ai.validation';

/** Optional overrides for one chatWithModel run (companion chat). */
interface ChatWithModelOptions {
  model?: string;
  preamble?: ChatMessage[];
}

/**
 * The AI service: tool-calling chat and stock explanations over the
 * deterministic layer. The model reasons; the code calculates.
 *
 * Fallback design (strategy doc §4.7): when the model is unavailable (no
 * API key, provider error, timeout) or its answer cannot be validated,
 * the feature never fails outright — it returns the raw computed metrics
 * without the narrative (`fallback: true`), so the user still sees their
 * numbers. Rate limiting (429), bad requests (400), and missing data
 * (503, e.g. no price at all for a symbol) still fail with their status:
 * those are not model failures.
 */

export interface AiChatResponse {
  answer: string | null;
  claims: AiClaim[];
  refused: boolean;
  refusalReason: string | null;
  fallback: boolean;
  fallbackReason: string | null;
  metrics: Record<string, unknown> | null;
  model: string | null;
  toolsUsed: string[];
  disclaimer: string;
  /** Phase 3: how this answer was verified before it reached the user. */
  verification: VerificationState;
  /**
   * Citation metadata (revamp item 68): one chip per verified number —
   * its source tool, human label, values and fetch time — so the UI can
   * render every figure as a clickable chip. Empty when the answer
   * carries no verifiable numbers; the UI then shows the "Unverified"
   * flag instead of bare numbers.
   */
  citations?: AiCitation[];
}

/** One verified-number citation for the chat UI (item 68). */
export interface AiCitation {
  text: string;
  source: string;
  label: string;
  values: Record<string, unknown>;
  fetchedAt: string;
  verified: boolean;
}

const CITATION_LABELS: Record<string, string> = {
  getPortfolioSummary: 'Portfolio',
  getBudgetStatus: 'Budget',
  getTransactions: 'Transactions',
  getStockQuote: 'Stock price',
  getStockFundamentals: 'Stock fundamentals',
  getCategorySpending: 'Category spending',
  getGoalProgress: 'Goals',
  getReadinessScore: 'Readiness score',
  searchKnowledge: 'News & knowledge',
  screenStocks: 'Stock screener',
};

/** The model answered twice without producing a valid structured answer. */
export class AiUnverifiableError extends Error {}

/**
 * One event of the streaming chat (item 19). `chunk` carries a slice
 * of answer text; `done` carries the whole verified response (citations,
 * fallback state, verification, metrics, model) so the UI can render
 * evidence and the "not advice" line exactly as it does for POST.
 * `source` says what the chunk is: `model` — tokens that streamed from
 * the provider and passed the guardrail; `template` — a code-built
 * answer (verification failed twice), sent as ONE honest block, never
 * dripped as if it were live model tokens. A raw-metrics fallback has
 * no answer text at all, so it emits no chunk — only `done`.
 */
export type AiChatStreamChunkSource = 'model' | 'template';
export type AiChatStreamEvent =
  | {
      type: 'chunk';
      text: string;
      source: AiChatStreamChunkSource;
    }
  | { type: 'done'; response: AiChatResponse }
  | { type: 'error'; message: string };

/** An extracted expense, plus which path produced it (the UI labels it). */
export interface ExpenseExtractionResult extends ExpenseExtraction {
  source: 'ai' | 'local';
}

/** Tool results are capped so one large result cannot flood the prompt. */
const MAX_TOOL_RESULT_CHARS = 6000;
const MAX_EXPLAIN_DATA_CHARS = 8000;
/**
 * The reasoning model needs room for its chain of thought. Raised from
 * 4096 to 16384 after the 24 Nov 2026 eval re-run: R1 burned 4096 tokens
 * on reasoning alone and returned empty content — it never got room to
 * emit its answer. The cap is a ceiling, not a spend: typical answers
 * use 300–1500 tokens. (The per-call timeout still binds very slow
 * calls on a long-lived host; on Netlify the platform cap kills them
 * first — see ai.config.ts, B49.)
 */
const REASONING_MAX_TOKENS = 16384;

function truncate(value: string, max = MAX_TOOL_RESULT_CHARS): string {
  return value.length > max ? `${value.slice(0, max)}\u2026[truncated]` : value;
}

/** A tool result that is a failure marker, not evidence the model may cite. */
function isToolError(result: unknown): boolean {
  return (
    typeof result === 'object' &&
    result !== null &&
    !Array.isArray(result) &&
    typeof (result as Record<string, unknown>).error === 'string'
  );
}

function unavailableVerification(): VerificationState {
  return { status: 'unavailable', checksPassed: 0, checksFailed: 0 };
}

function refusedVerification(): VerificationState {
  return { status: 'refused', checksPassed: 0, checksFailed: 0 };
}

/** A safe message to hand back to the model when a tool fails. */
function toolErrorMessage(error: unknown): string {
  if (error instanceof HttpException) {
    const response = error.getResponse();
    if (typeof response === 'string') return response;
    if (typeof response === 'object' && response !== null) {
      const message = (response as Record<string, unknown>).message;
      if (typeof message === 'string') return message;
    }
    return error.message;
  }
  return 'The tool could not complete this request.';
}

/**
 * A total request deadline (B60): one LLM-time budget for EVERYTHING
 * a request does — tool rounds, the structured answer and its retry,
 * the guardrail retry. Before the fix each call had its own 110s
 * timeout, so a slow chat could stack ~8 calls ≈ 880s while the
 * forwarder gave up at 120s and the backend kept burning tokens.
 * Each call gets min(remaining, per-call timeout); once the budget
 * is spent the next call throws a timed-out provider error, which
 * every caller already turns into the template/raw-metrics fallback.
 */
export class AiRequestDeadline {
  private readonly deadlineAt: number;

  constructor(totalMs: number, now = Date.now()) {
    this.deadlineAt = now + totalMs;
  }

  /** Milliseconds left in the budget (never negative). */
  remainingMs(now = Date.now()): number {
    return Math.max(0, this.deadlineAt - now);
  }

  /** This call's timeout: whatever is left, capped at the per-call timeout. */
  timeoutFor(perCallMs: number, now = Date.now()): number {
    return Math.min(this.remainingMs(now), perCallMs);
  }

  /** Throw once the budget is spent, instead of starting another call. */
  throwIfExpired(now = Date.now()): void {
    if (this.remainingMs(now) <= 0) {
      throw new LlmProviderError(
        'The AI request took too long overall.',
        undefined,
        true,
      );
    }
  }
}

/**
 * Headline summaries (G15) are cached for 6h — the same cache shape
 * as the other AI answers (AiResponseCache, keyed by user), but a
 * separate instance because the 6h TTL is far longer than the general
 * AI cache TTL. The key carries the headline itself, so the same
 * headline is never summarised twice within the window.
 */
export const NEWS_SUMMARY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

@Injectable()
export class AiService {
  private readonly config: AiConfig;
  private readonly limiter: AiRateLimiter;
  private readonly cache: AiResponseCache<AiChatResponse>;
  private readonly summaryCache: AiResponseCache<AiChatResponse>;
  /**
   * The last balance verification, cached briefly (see ai.balance.ts)
   * so a status poll doesn't hit OpenRouter on every request. The
   * cache holds failures too: during an outage every poll inside
   * the window reports the same "could not verify" instead of
   * hammering the endpoint.
   */
  private balanceCache: { checkedAt: number; result: AiBalanceCheck } | null =
    null;

  constructor(
    configService: ConfigService,
    private readonly tools: AiTools,
    @Inject(LLM_CLIENT) private readonly client: LlmClient,
    private readonly retrieval: RagRetrievalService,
    private readonly ingest: RagIngestService,
    private readonly rag: RagService,
    private readonly guardrail: GuardrailService,
  ) {
    this.config = resolveAiConfig((key) => configService.get<string>(key));
    this.limiter = new AiRateLimiter(
      this.config.rateLimitPerMinute,
      this.config.rateLimitWindowMs,
      {
        upstashUrl: this.config.upstashRedisRestUrl,
        upstashToken: this.config.upstashRedisRestToken,
      },
    );
    this.cache = new AiResponseCache<AiChatResponse>(
      this.config.cacheTtlMs,
      this.config.cacheMaxEntries,
    );
    this.summaryCache = new AiResponseCache<AiChatResponse>(
      NEWS_SUMMARY_CACHE_TTL_MS,
      this.config.cacheMaxEntries,
    );
  }

  /**
   * Honest readiness (item 9): `configured` still only says a key
   * string is set, but `ready` now means the key was verified to
   * have spendable credit — a $0 OpenRouter key reports
   * ready: false with the balance in the response instead of
   * looking ready and silently falling back to templates. Never
   * includes the API key — only derived dollar figures.
   *
   * For the Meta provider there is no known balance endpoint, so
   * readiness is never claimed for it (see ai.balance.ts).
   */
  async status(): Promise<AiStatusResponse> {
    const base = {
      provider: this.config.provider,
      primaryModel: this.config.primaryModel,
      reasoningModel: this.config.reasoningModel,
    };
    if (this.config.apiKey === undefined) {
      return {
        ...base,
        configured: false,
        ready: false,
        reason: AI_NOT_CONFIGURED_REASON,
        balance: null,
      };
    }
    if (this.config.provider === 'meta') {
      return {
        ...base,
        configured: true,
        ...metaBalanceUnavailable(),
        // The meta outcome carries an empty balance object; report
        // null instead so the UI doesn't render $0 figures that
        // were never measured.
        balance: null,
      };
    }
    const cached = this.balanceCache;
    if (cached && Date.now() - cached.checkedAt < AI_BALANCE_CACHE_TTL_MS) {
      return { ...base, configured: true, ...cached.result };
    }
    const result = await checkOpenRouterBalance(this.config.apiKey);
    this.balanceCache = { checkedAt: Date.now(), result };
    return { ...base, configured: true, ...result };
  }

  /**
   * Week 3 (20 Dec 2026): the fixed answer to a request for investment
   * advice or a price prediction. Built by code, before any model call,
   * so no prompt can talk its way past it (see advice-boundary.ts).
   */
  private adviceRefusal(): AiChatResponse {
    return this.withCitations({
      answer: ADVICE_REFUSAL,
      claims: [],
      refused: true,
      refusalReason: ADVICE_REFUSAL_REASON,
      fallback: false,
      fallbackReason: null,
      metrics: null,
      model: null,
      toolsUsed: [],
      disclaimer: AI_DISCLAIMER,
      verification: refusedVerification(),
    });
  }

  async chat(userId: string, input: unknown): Promise<AiChatResponse> {
    const parsed = ChatRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(firstIssueMessage(parsed.error));
    }
    const message = parsed.data.message;
    if (isAdviceRequest(message)) return this.adviceRefusal();
    const cacheKey = `chat:${userId}:${message.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    if (!(await this.limiter.allowAsync(userId))) {
      throw new HttpException(
        'You are asking too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (this.config.apiKey === undefined) {
      let recorded: TemplateAnswer | null = null;
      try {
        recorded = await this.tools.financeAnswer(userId, message);
      } catch {
        recorded = null;
      }
      if (recorded) {
        return this.withCitations({
          ...recorded,
          refused: false,
          refusalReason: null,
          fallback: false,
          fallbackReason: null,
          metrics: null,
          model: null,
          toolsUsed: [
            ...new Set(recorded.claims.map(({ source }) => source.tool)),
          ],
          disclaimer: AI_DISCLAIMER,
          verification: {
            status: 'template',
            checksPassed: 0,
            checksFailed: 0,
          },
        });
      }
    }
    const response =
      this.config.apiKey === undefined
        ? await this.chatFallback(
            userId,
            'AI explanations are not configured yet. Here are your numbers without the narrative.',
          )
        : await this.chatWithModel(userId, message);
    const cited = this.withCitations(response);
    this.cache.set(cacheKey, cited);
    return cited;
  }

  /**
   * Companion chat (16 Dec 2026): one turn of the ongoing companion
   * conversation. `preamble` carries the companion's context (saved
   * memories, recent turns) as messages before the question. Same
   * rate limit, tools and guardrail as chat(); the model is the
   * companion model. Without a key it answers exactly like chat()
   * does (the recorded template), so nothing here can bypass the
   * guardrail. Not cached: the same words mean different things at
   * different points of a conversation.
   */
  async companionChat(
    userId: string,
    message: string,
    preamble: ChatMessage[],
  ): Promise<AiChatResponse> {
    if (isAdviceRequest(message)) return this.adviceRefusal();
    if (this.config.apiKey === undefined) {
      return this.chat(userId, { message });
    }
    if (!(await this.limiter.allowAsync(userId))) {
      throw new HttpException(
        'You are asking too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return this.withCitations(
      await this.chatWithModel(userId, message, false, {
        model: this.config.companionModel,
        preamble,
      }),
    );
  }

  /**
   * True SSE streaming for AI chat (item 19).
   *
   * DESIGN (chosen for the strongest guardrail): the provider's tokens
   * genuinely stream — the final structured-answer call goes through
   * `client.chatStream` (`stream: true` on the OpenAI-compatible
   * endpoint) and the JSON accumulates token by token — but NOTHING is
   * emitted to the frontend until the accumulated answer has passed
   * the SAME guardrail verification as the non-streaming path
   * (guardedAnswer: verify, one correction retry, template fallback).
   * Only the verified answer text is then emitted as SSE `chunk`
   * events, followed by `done` with the full response. A number the
   * model invented therefore never appears on screen, not even
   * briefly: it is held in the buffer, fails verification, and the
   * user sees either the corrected retry or the template answer built
   * only from verified numbers. The cost is latency to first chunk —
   * the first token is visible only after verification — which is the
   * deliberate trade-off for never showing an unverified number as
   * verified. The alternative (streaming raw text with a visible
   * "Verifying…" state and a visible correction) was rejected: a
   * correction that replaces already-read numbers is weaker than
   * never emitting them.
   *
   * The tool rounds stay non-streaming (tool calls need complete JSON
   * arguments), and only the final answer call streams. A client
   * without `chatStream` (older mocks) falls back to `chat()` inside
   * structuredAnswer, so the stream still works, just without live
   * tokens. The no-key and provider-error paths are identical to
   * chat(): a deterministic template answer is emitted as ONE honest
   * block labelled `template`, and a raw-metrics fallback emits no
   * chunk at all — only `done` with fallback: true and the metrics,
   * so the UI renders the computed figures labelled as fallback,
   * never as model-written text.
   */
  async *chatStream(
    userId: string,
    input: unknown,
  ): AsyncGenerator<AiChatStreamEvent> {
    const parsed = ChatRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(firstIssueMessage(parsed.error));
    }
    const message = parsed.data.message;
    if (isAdviceRequest(message)) {
      yield* this.emitChatResponse(this.adviceRefusal());
      return;
    }
    const cacheKey = `chat:${userId}:${message.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      yield* this.emitChatResponse(cached);
      return;
    }
    if (!(await this.limiter.allowAsync(userId))) {
      throw new HttpException(
        'You are asking too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (this.config.apiKey === undefined) {
      let recorded: TemplateAnswer | null = null;
      try {
        recorded = await this.tools.financeAnswer(userId, message);
      } catch {
        recorded = null;
      }
      if (recorded) {
        yield* this.emitChatResponse(
          this.withCitations({
            ...recorded,
            refused: false,
            refusalReason: null,
            fallback: false,
            fallbackReason: null,
            metrics: null,
            model: null,
            toolsUsed: [
              ...new Set(recorded.claims.map(({ source }) => source.tool)),
            ],
            disclaimer: AI_DISCLAIMER,
            verification: {
              status: 'template',
              checksPassed: 0,
              checksFailed: 0,
            },
          }),
        );
        return;
      }
    }
    const response =
      this.config.apiKey === undefined
        ? await this.chatFallback(
            userId,
            'AI explanations are not configured yet. Here are your numbers without the narrative.',
          )
        : await this.chatWithModel(userId, message, true);
    const cited = this.withCitations(response);
    this.cache.set(cacheKey, cited);
    yield* this.emitChatResponse(cited);
  }

  /**
   * Emit one verified response as stream events: the answer text as
   * `chunk` events, then `done` with the whole response. A template
   * answer (built by code, not the model) goes out as a single chunk
   * so it is never mistaken for live model tokens; a fallback (no
   * answer text, raw metrics instead) emits no chunk at all.
   */
  private async *emitChatResponse(
    response: AiChatResponse,
  ): AsyncGenerator<AiChatStreamEvent> {
    const text = response.answer;
    if (!response.fallback && text) {
      if (response.verification.status === 'template') {
        yield { type: 'chunk', text, source: 'template' };
      } else {
        const size = 120;
        for (let i = 0; i < text.length; i += size) {
          yield {
            type: 'chunk',
            text: text.slice(i, i + size),
            source: 'model',
          };
        }
      }
    }
    yield { type: 'done', response };
  }

  async explainStock(userId: string, input: unknown): Promise<AiChatResponse> {
    const parsed = ExplainStockRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(firstIssueMessage(parsed.error));
    }
    const symbol = normalizeSymbol(parsed.data.symbol);
    const question = parsed.data.question;
    const cacheKey = `explain:${userId}:${symbol}:${(question ?? '').toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    if (!(await this.limiter.allowAsync(userId))) {
      throw new HttpException(
        'You are asking too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    // Deterministic data first: without it there is nothing to explain,
    // with or without a model. If the data itself is unavailable the
    // service fails honestly (503) — that is a data failure, not a model
    // failure, and there are no metrics to fall back to.
    const fundamentals = await this.tools.execute(
      userId,
      'getStockFundamentals',
      { symbol },
    );
    const context = await this.retrieveStockContext(userId, symbol);
    const response =
      this.config.apiKey === undefined
        ? this.explainFallback(
            symbol,
            fundamentals,
            'AI explanations are not configured yet. Here are the computed figures without the narrative.',
          )
        : await this.explainWithModel(
            userId,
            symbol,
            question,
            fundamentals,
            context,
          );
    const cited = this.withCitations(response);
    this.cache.set(cacheKey, cited);
    return cited;
  }

  /**
   * A RAG-grounded explanation of a stock's recent news. The news index
   * is refreshed first; then retrieval decides the path:
   *
   * - retrieval unavailable → fall back to the raw news list;
   * - retrieval available but nothing relevant → a deterministic honest
   *   refusal WITHOUT calling the model (the model has nothing to ground
   *   an answer in, so asking it would only invite memory);
   * - relevant articles found → the model explains from them, citing
   *   each article by title and date.
   */
  async explainNews(userId: string, input: unknown): Promise<AiChatResponse> {
    const parsed = ExplainNewsRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(firstIssueMessage(parsed.error));
    }
    const symbol = normalizeSymbol(parsed.data.symbol);
    // G15 summarise mode: a 1–2 line summary of ONE headline. It
    // branches before any news ingest or retrieval — the headline is
    // the only input, and no article body exists to retrieve.
    if (parsed.data.summarise === true) {
      const headline = parsed.data.headline;
      if (!headline) {
        throw new BadRequestException('Send the headline to summarise.');
      }
      return this.summariseNews(userId, symbol, headline);
    }
    const question = parsed.data.question;
    const cacheKey = `explain-news:${userId}:${symbol}:${(question ?? '').toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    if (!(await this.limiter.allowAsync(userId))) {
      throw new HttpException(
        'You are asking too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    // B61: ingest is best-effort — a DB/embedding blip while
    // refreshing the news index must not 500 the explanation. The
    // retrieval and fallback below proceed from whatever is indexed.
    try {
      await this.ingest.indexNews(symbol);
    } catch {
      // Ignore: newsFallback / retrieval degrade gracefully.
    }
    if (this.config.apiKey === undefined) {
      const response = await this.newsFallback(
        symbol,
        'AI explanations are not configured yet. Here are the recent articles without the narrative.',
      );
      const cited = this.withCitations(response);
      this.cache.set(cacheKey, cited);
      return cited;
    }
    const context = await this.retrieval.retrieve(
      userId,
      question ? `${question} ${symbol}` : `news about ${symbol}`,
      { symbol, sourceType: 'news' },
    );
    let response: AiChatResponse;
    if (!context.available) {
      response = await this.newsFallback(
        symbol,
        'News explanations are unavailable right now. Here are the recent articles without the narrative.',
      );
    } else if (context.chunks.length === 0) {
      response = {
        answer: `No relevant news was found for ${symbol} in the indexed articles, so there is nothing to explain from. Try again later, when newer articles may have been indexed.`,
        claims: [],
        refused: true,
        refusalReason: `No relevant news articles were retrieved for ${symbol}.`,
        fallback: false,
        fallbackReason: null,
        metrics: null,
        model: null,
        toolsUsed: ['searchKnowledge'],
        disclaimer: AI_DISCLAIMER,
        verification: refusedVerification(),
      };
    } else {
      response = await this.explainNewsWithModel(
        userId,
        symbol,
        question,
        context,
      );
    }
    const cited = this.withCitations(response);
    this.cache.set(cacheKey, cited);
    return cited;
  }

  /**
   * A reasoning-model explanation of the user's investment readiness
   * score. The score itself is deterministic — the model only explains
   * WHY it is what it is, from the computed assessment, through the
   * guardrail. An unavailable assessment is an honest refusal WITHOUT
   * a model call (there is nothing to explain from); a missing API key
   * falls back to the raw score without the narrative.
   */
  async explainReadiness(
    userId: string,
    input: unknown,
  ): Promise<AiChatResponse> {
    const parsed = ExplainReadinessRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(firstIssueMessage(parsed.error));
    }
    const question = parsed.data.question;
    const cacheKey = `explain-readiness:${userId}:${(question ?? '').toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    if (!(await this.limiter.allowAsync(userId))) {
      throw new HttpException(
        'You are asking too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const assessment = await this.tools.execute(
      userId,
      'getReadinessScore',
      {},
    );
    if (!isReadinessAssessment(assessment)) {
      const reason =
        typeof assessment === 'object' &&
        assessment !== null &&
        typeof (assessment as { reason?: unknown }).reason === 'string'
          ? (assessment as { reason: string }).reason
          : 'Your investment readiness score is not available yet.';
      const response: AiChatResponse = {
        answer: `${reason} Once your data is complete, the explanation will walk through each factor.`,
        claims: [],
        refused: true,
        refusalReason: reason,
        fallback: false,
        fallbackReason: null,
        metrics: null,
        model: null,
        toolsUsed: ['getReadinessScore'],
        disclaimer: AI_DISCLAIMER,
        verification: refusedVerification(),
      };
      const cited = this.withCitations(response);
      this.cache.set(cacheKey, cited);
      return cited;
    }
    const response =
      this.config.apiKey === undefined
        ? this.readinessFallback(
            assessment,
            'AI explanations are not configured yet. Here is your score without the narrative.',
          )
        : await this.explainReadinessWithModel(userId, question, assessment);
    const cited = this.withCitations(response);
    this.cache.set(cacheKey, cited);
    return cited;
  }

  /**
   * The natural-language screener (strategy doc §3.1): the model
   * translates the criterion into filter conditions via one forced tool
   * call, the deterministic screen runs those filters, and the model
   * summarises the results. If the translation fails, the screen still
   * runs — unfiltered — and the summary says the criterion could not be
   * turned into exact filters.
   */
  async screenByQuery(userId: string, input: unknown): Promise<AiChatResponse> {
    const parsed = ScreenQueryRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(firstIssueMessage(parsed.error));
    }
    const query = parsed.data.query;
    const cacheKey = `screen:${userId}:${query.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    if (!(await this.limiter.allowAsync(userId))) {
      throw new HttpException(
        'You are asking too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (this.config.apiKey === undefined) {
      const screen = await this.rag.screen(userId, {});
      const response: AiChatResponse = {
        answer: null,
        claims: [],
        refused: false,
        refusalReason: null,
        fallback: true,
        fallbackReason:
          'AI explanations are not configured yet. Here are the screened stocks without the summary.',
        metrics: { screen, filters: {} },
        model: null,
        toolsUsed: ['screenStocks'],
        disclaimer: AI_DISCLAIMER,
        verification: unavailableVerification(),
      };
      const cited = this.withCitations(response);
      this.cache.set(cacheKey, cited);
      return cited;
    }
    const response = await this.screenByQueryWithModel(userId, query);
    const cited = this.withCitations(response);
    this.cache.set(cacheKey, cited);
    return cited;
  }

  /**
   * Expense entry: extract one expense from free text. The model path
   * runs when a key is configured; anything else — no key, provider
   * error, unparseable reply — falls back to the deterministic local
   * extractor, so entry works with or without the model. The response
   * says which path produced it, and nothing is saved here: the user
   * reviews the extraction in a confirm dialog before it becomes a
   * transaction.
   */
  async extractExpense(
    userId: string,
    input: unknown,
  ): Promise<ExpenseExtractionResult> {
    const parsed = ExtractExpenseRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(firstIssueMessage(parsed.error));
    }
    if (!(await this.limiter.allowAsync(userId))) {
      throw new HttpException(
        'You are asking too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const { text } = parsed.data;
    // B6: "today" defaults to the IST calendar day, not the UTC day.
    const today = parsed.data.today ?? istDateKey(new Date());
    if (this.config.apiKey !== undefined) {
      try {
        const extraction = await this.extractWithModel(
          text,
          today,
          new AiRequestDeadline(this.config.totalDeadlineMs),
        );
        if (extraction) return { ...extraction, source: 'ai' };
      } catch (error) {
        if (!(error instanceof LlmProviderError)) throw error;
        // Provider failure falls through to the local extractor.
      }
    }
    const local = extractExpenseLocally(text, today);
    if (!local) {
      throw new BadRequestException(
        "Couldn't find an amount in that text. Try something like 'coffee 250'.",
      );
    }
    return { ...local, source: 'local' };
  }

  /** One JSON-mode model call; null when the reply cannot be used. */
  private async extractWithModel(
    text: string,
    today: string,
    deadline?: AiRequestDeadline,
  ): Promise<ExpenseExtraction | null> {
    deadline?.throwIfExpired();
    const completion = await this.client.chat({
      model: this.config.primaryModel,
      messages: buildExtractionMessages(text, today),
      responseFormatJson: true,
      maxTokens: 512,
      // The single 110s call is capped by the ~100s total deadline
      // (B60): cutting it at 100s leaves the local fallback its
      // window inside the forwarder budget.
      timeoutMs: deadline
        ? deadline.timeoutFor(this.config.timeoutMs)
        : this.config.timeoutMs,
    });
    const parsed = parseStructuredJson(
      completion.content,
      ExpenseExtractionSchema,
    );
    if (!parsed.ok) return null;
    return {
      amount: parsed.value.amount,
      category: resolveExpenseCategory(parsed.value.category),
      date: parsed.value.date ?? today,
      merchant: parsed.value.merchant,
    };
  }

  private async chatWithModel(
    userId: string,
    message: string,
    stream = false,
    options: ChatWithModelOptions = {},
  ): Promise<AiChatResponse> {
    // The companion chat (16 Dec 2026) runs the SAME tool loop and
    // guardrail on its own model (Nemotron, long context), with its
    // history and memories as extra messages before the question.
    const model = options.model ?? this.config.primaryModel;
    // B60: one deadline for the whole request — tool rounds plus the
    // guarded answer's calls share it.
    const deadline = new AiRequestDeadline(this.config.totalDeadlineMs);
    try {
      const messages: ChatMessage[] = [
        { role: 'system', content: SYSTEM_PROMPT },
        ...(options.preamble ?? []),
        { role: 'user', content: message },
      ];
      const toolsUsed: string[] = [];
      // The guardrail checks the answer against exactly what the tools
      // returned in THIS request, so successful results are retained
      // (failures are not evidence — the model must not cite them).
      const toolResults = new Map<string, unknown[]>();
      for (let round = 0; round < this.config.maxToolRounds; round++) {
        deadline.throwIfExpired();
        const completion = await this.client.chat({
          model,
          messages,
          tools: AI_TOOL_DEFINITIONS,
          timeoutMs: deadline.timeoutFor(this.config.timeoutMs),
        });
        if (completion.toolCalls.length === 0) break;
        messages.push({
          role: 'assistant',
          content: completion.content,
          tool_calls: completion.toolCalls.map((call) => ({
            id: call.id,
            type: 'function' as const,
            function: { name: call.name, arguments: call.arguments },
          })),
        });
        for (const call of completion.toolCalls) {
          if (!toolsUsed.includes(call.name)) toolsUsed.push(call.name);
          const result = await this.runTool(userId, call);
          if (!isToolError(result)) {
            const results = toolResults.get(call.name) ?? [];
            results.push(result);
            toolResults.set(call.name, results);
          }
          messages.push({
            role: 'tool',
            content: truncate(JSON.stringify(result)),
            tool_call_id: call.id,
          });
        }
      }
      const guardrailContext: GuardrailContext = {
        requestId: randomUUID(),
        userId,
        feature: 'chat',
        toolResults,
        chunks: chunksFromToolResults(toolResults.get('searchKnowledge') ?? []),
      };
      const { answer, verification } = await this.guardedAnswer(
        messages,
        model,
        guardrailContext,
        async () => {
          const { metrics } = await this.snapshotMetrics(userId);
          return chatTemplate(metrics);
        },
        undefined,
        deadline,
        stream,
      );
      return {
        answer: answer.answer,
        claims: answer.claims,
        refused: answer.refused,
        refusalReason: answer.refusalReason ?? null,
        fallback: false,
        fallbackReason: null,
        metrics: null,
        // A template answer is built by code, not by the model.
        model: verification.status === 'template' ? null : model,
        toolsUsed,
        disclaimer: AI_DISCLAIMER,
        verification,
      };
    } catch (error) {
      if (
        error instanceof LlmProviderError ||
        error instanceof AiUnverifiableError
      ) {
        return this.chatFallback(
          userId,
          error instanceof AiUnverifiableError
            ? 'The AI answer could not be verified. Here are your numbers without the narrative.'
            : error instanceof AiBudgetExceededError
              ? "You've reached today's AI limit. Here are your numbers without the narrative; full answers return tomorrow."
              : 'The AI service is unavailable right now. Here are your numbers without the narrative.',
        );
      }
      throw error;
    }
  }

  /**
   * The stock's retrieved context: the company profile is indexed on
   * first use (cheap no-op afterwards), then news + profile chunks are
   * retrieved for the symbol. Retrieval never throws — an outage yields
   * available: false and the explanation proceeds from fundamentals
   * alone.
   */
  private async retrieveStockContext(
    userId: string,
    symbol: string,
  ): Promise<RetrievedContext> {
    // B61: profile indexing is best-effort — a failure here must
    // degrade to a fundamentals-only explanation, not a 500.
    try {
      await this.ingest.ensureProfileIndexed(symbol);
    } catch {
      // Ignore: retrieval below degrades gracefully.
    }
    return this.retrieval.retrieve(
      userId,
      `news and background for ${symbol}`,
      {
        symbol,
      },
    );
  }

  private async explainWithModel(
    userId: string,
    symbol: string,
    question: string | undefined,
    fundamentals: unknown,
    context: RetrievedContext,
  ): Promise<AiChatResponse> {
    // B60: the whole explanation (up to 4 LLM calls via guardedAnswer)
    // shares one deadline.
    const deadline = new AiRequestDeadline(this.config.totalDeadlineMs);
    try {
      const contextBlock =
        context.available && context.chunks.length > 0
          ? formatRetrievedContext(context.chunks)
          : context.available
            ? NO_RETRIEVED_CONTEXT_NOTE
            : '';
      const userContent = [
        STOCK_EXPLANATION_INTRO,
        question ? `The user asks: ${question}` : '',
        contextBlock,
        `Computed data for ${symbol}:`,
        truncate(JSON.stringify(fundamentals), MAX_EXPLAIN_DATA_CHARS),
      ]
        .filter((line) => line !== '')
        .join('\n');
      const messages: ChatMessage[] = [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ];
      const chunks = chunksFromRetrieved(context.chunks);
      const guardrailContext: GuardrailContext = {
        requestId: randomUUID(),
        userId,
        feature: 'explain-stock',
        toolResults: new Map([['getStockFundamentals', [fundamentals]]]),
        chunks,
      };
      const { answer, verification } = await this.guardedAnswer(
        messages,
        this.config.reasoningModel,
        guardrailContext,
        async () => explainStockTemplate(symbol, fundamentals),
        REASONING_MAX_TOKENS,
        deadline,
      );
      return {
        answer: answer.answer,
        claims: answer.claims,
        refused: answer.refused,
        refusalReason: answer.refusalReason ?? null,
        fallback: false,
        fallbackReason: null,
        metrics: null,
        model:
          verification.status === 'template'
            ? null
            : this.config.reasoningModel,
        toolsUsed:
          context.available && context.chunks.length > 0
            ? ['getStockFundamentals', 'searchKnowledge']
            : ['getStockFundamentals'],
        disclaimer: AI_DISCLAIMER,
        verification,
      };
    } catch (error) {
      if (
        error instanceof LlmProviderError ||
        error instanceof AiUnverifiableError
      ) {
        return this.explainFallback(
          symbol,
          fundamentals,
          error instanceof AiUnverifiableError
            ? 'The AI answer could not be verified. Here are the computed figures without the narrative.'
            : 'The AI service is unavailable right now. Here are the computed figures without the narrative.',
        );
      }
      throw error;
    }
  }

  private async explainNewsWithModel(
    userId: string,
    symbol: string,
    question: string | undefined,
    context: RetrievedContext,
  ): Promise<AiChatResponse> {
    // B60: one deadline for the whole explanation.
    const deadline = new AiRequestDeadline(this.config.totalDeadlineMs);
    try {
      const userContent = [
        NEWS_EXPLANATION_INTRO,
        question ? `The user asks: ${question}` : '',
        formatRetrievedContext(context.chunks),
      ]
        .filter((line) => line !== '')
        .join('\n');
      const messages: ChatMessage[] = [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ];
      const chunks = chunksFromRetrieved(context.chunks);
      const guardrailContext: GuardrailContext = {
        requestId: randomUUID(),
        userId,
        feature: 'explain-news',
        toolResults: new Map(),
        chunks,
      };
      const { answer, verification } = await this.guardedAnswer(
        messages,
        this.config.primaryModel,
        guardrailContext,
        async () => explainNewsTemplate(symbol, chunks),
        undefined,
        deadline,
      );
      return {
        answer: answer.answer,
        claims: answer.claims,
        refused: answer.refused,
        refusalReason: answer.refusalReason ?? null,
        fallback: false,
        fallbackReason: null,
        metrics: null,
        model:
          verification.status === 'template' ? null : this.config.primaryModel,
        toolsUsed: ['searchKnowledge'],
        disclaimer: AI_DISCLAIMER,
        verification,
      };
    } catch (error) {
      if (
        error instanceof LlmProviderError ||
        error instanceof AiUnverifiableError
      ) {
        return this.newsFallback(
          symbol,
          error instanceof AiUnverifiableError
            ? 'The AI answer could not be verified. Here are the recent articles without the narrative.'
            : 'The AI service is unavailable right now. Here are the recent articles without the narrative.',
        );
      }
      throw error;
    }
  }

  private async explainReadinessWithModel(
    userId: string,
    question: string | undefined,
    assessment: ReadinessAssessment,
  ): Promise<AiChatResponse> {
    // B60: one deadline for the whole explanation.
    const deadline = new AiRequestDeadline(this.config.totalDeadlineMs);
    try {
      // The prompt construction and the guardrail evidence are shared
      // with the Phase 5 evaluation runner (same helpers), so the eval
      // measures exactly what production sends and checks.
      const messages = buildReadinessExplanationMessages(
        assessment,
        question,
        READINESS_EXPLANATION_MAX_DATA_CHARS,
      );
      const guardrailContext = buildReadinessGuardrailContext(
        randomUUID(),
        userId,
        assessment,
      );
      const { answer, verification } = await this.guardedAnswer(
        messages,
        this.config.reasoningModel,
        guardrailContext,
        async () => readinessTemplate(assessment),
        REASONING_MAX_TOKENS,
        deadline,
      );
      return {
        answer: answer.answer,
        claims: answer.claims,
        refused: answer.refused,
        refusalReason: answer.refusalReason ?? null,
        fallback: false,
        fallbackReason: null,
        metrics: null,
        model:
          verification.status === 'template'
            ? null
            : this.config.reasoningModel,
        toolsUsed: ['getReadinessScore'],
        disclaimer: AI_DISCLAIMER,
        verification,
      };
    } catch (error) {
      if (
        error instanceof LlmProviderError ||
        error instanceof AiUnverifiableError
      ) {
        return this.readinessFallback(
          assessment,
          error instanceof AiUnverifiableError
            ? 'The AI answer could not be verified. Here is your score without the narrative.'
            : 'The AI service is unavailable right now. Here is your score without the narrative.',
        );
      }
      throw error;
    }
  }

  /** The raw score, shown when the narrative is unavailable. */
  private readinessFallback(
    assessment: ReadinessAssessment,
    reason: string,
  ): AiChatResponse {
    return {
      answer: null,
      claims: [],
      refused: false,
      refusalReason: null,
      fallback: true,
      fallbackReason: reason,
      metrics: { assessment },
      model: null,
      toolsUsed: ['getReadinessScore'],
      disclaimer: AI_DISCLAIMER,
      verification: unavailableVerification(),
    };
  }

  /**
   * G15 headline summary (Groww gap audit, Phase 3): 1–2 lines about
   * ONE headline, cached 6h per user + symbol + headline. The
   * response always carries `metrics.headlineOnly: true` so the
   * frontend can label the line "headline-only" — the summary never
   * claims article content, because Yahoo returns no article body.
   * With no API key (OpenRouter balance $0 today) the template
   * fallback restates the headline honestly instead of failing.
   */
  private async summariseNews(
    userId: string,
    symbol: string,
    headline: string,
  ): Promise<AiChatResponse> {
    const cacheKey = `summarise-news:${userId}:${symbol}:${headline.toLowerCase()}`;
    const cached = this.summaryCache.get(cacheKey);
    if (cached) return cached;
    if (!(await this.limiter.allowAsync(userId))) {
      throw new HttpException(
        'You are asking too quickly. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const response =
      this.config.apiKey === undefined
        ? this.summariseFallback(
            symbol,
            headline,
            'AI summaries are not configured yet. Here is the headline restated instead.',
          )
        : await this.summariseNewsWithModel(userId, symbol, headline);
    const cited = this.withCitations(response);
    this.summaryCache.set(cacheKey, cited);
    return cited;
  }

  private async summariseNewsWithModel(
    userId: string,
    symbol: string,
    headline: string,
  ): Promise<AiChatResponse> {
    // B60: one deadline for the whole explanation.
    const deadline = new AiRequestDeadline(this.config.totalDeadlineMs);
    try {
      const messages: ChatMessage[] = [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `${NEWS_SUMMARY_INTRO}\n\nHeadline: "${headline}"`,
        },
      ];
      // The headline is the only evidence: it is the guardrail's
      // single chunk, so a model claim about anything beyond it
      // cannot verify.
      const chunks: GuardrailChunk[] = [
        {
          title: headline,
          symbol,
          publishedAt: null,
          sourceType: 'news',
          content: headline,
        },
      ];
      const guardrailContext: GuardrailContext = {
        requestId: randomUUID(),
        userId,
        feature: 'explain-news',
        toolResults: new Map(),
        chunks,
      };
      const { answer, verification } = await this.guardedAnswer(
        messages,
        this.config.primaryModel,
        guardrailContext,
        async () => summariseHeadlineTemplate(headline),
        undefined,
        deadline,
      );
      return {
        answer: answer.answer,
        claims: answer.claims,
        refused: answer.refused,
        refusalReason: answer.refusalReason ?? null,
        fallback: false,
        fallbackReason: null,
        metrics: { symbol, headline, headlineOnly: true },
        model:
          verification.status === 'template' ? null : this.config.primaryModel,
        toolsUsed: ['searchKnowledge'],
        disclaimer: AI_DISCLAIMER,
        verification,
      };
    } catch (error) {
      if (
        error instanceof LlmProviderError ||
        error instanceof AiUnverifiableError
      ) {
        return this.summariseFallback(
          symbol,
          headline,
          error instanceof AiUnverifiableError
            ? 'The AI summary could not be verified. Here is the headline restated instead.'
            : 'The AI service is unavailable right now. Here is the headline restated instead.',
        );
      }
      throw error;
    }
  }

  /** The headline restated, shown when the model summary is unavailable. */
  private summariseFallback(
    symbol: string,
    headline: string,
    reason: string,
  ): AiChatResponse {
    const template = summariseHeadlineTemplate(headline);
    return {
      answer: template.answer,
      claims: template.claims,
      refused: false,
      refusalReason: null,
      fallback: true,
      fallbackReason: reason,
      metrics: { symbol, headline, headlineOnly: true },
      model: null,
      toolsUsed: ['searchKnowledge'],
      disclaimer: AI_DISCLAIMER,
      verification: unavailableVerification(),
    };
  }

  /** The raw news list + sentiment, shown when the narrative is unavailable. */
  private async newsFallback(
    symbol: string,
    reason: string,
  ): Promise<AiChatResponse> {
    const news = await this.rag.newsForSymbol(symbol).catch(() => null);
    return {
      answer: null,
      claims: [],
      refused: false,
      refusalReason: null,
      fallback: true,
      fallbackReason: reason,
      metrics: news ? { symbol, news } : { symbol },
      model: null,
      toolsUsed: ['searchKnowledge'],
      disclaimer: AI_DISCLAIMER,
      verification: unavailableVerification(),
    };
  }

  private async screenByQueryWithModel(
    userId: string,
    query: string,
  ): Promise<AiChatResponse> {
    // B60: translation + summary share one deadline.
    const deadline = new AiRequestDeadline(this.config.totalDeadlineMs);
    let filters: unknown = {};
    let translationNote: string | null = null;
    try {
      deadline.throwIfExpired();
      const translation = await this.client.chat({
        model: this.config.primaryModel,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: `${SCREENER_TRANSLATION_INTRO}\n\nThe user's criterion: "${query}"`,
          },
        ],
        tools: [APPLY_SCREENER_FILTERS_TOOL],
        toolChoice: {
          type: 'function',
          function: { name: 'applyScreenerFilters' },
        },
        timeoutMs: deadline.timeoutFor(this.config.timeoutMs),
      });
      const call = translation.toolCalls.find(
        (toolCall) => toolCall.name === 'applyScreenerFilters',
      );
      if (call) {
        try {
          const parsed = ScreenFiltersSchema.safeParse(
            JSON.parse(call.arguments),
          );
          if (parsed.success) {
            filters = parsed.data;
            // B9: an empty filters object is a failed translation,
            // not a criterion that means "everything" — say so.
            if (Object.keys(parsed.data).length === 0) {
              translationNote =
                'The criterion could not be turned into exact filters, so all screened stocks are shown.';
            }
          } else {
            translationNote =
              'The criterion could not be turned into exact filters, so all screened stocks are shown.';
          }
        } catch {
          translationNote =
            'The criterion could not be turned into exact filters, so all screened stocks are shown.';
        }
      } else {
        translationNote =
          'The criterion could not be turned into exact filters, so all screened stocks are shown.';
      }
    } catch (error) {
      if (error instanceof LlmProviderError) {
        return this.screenFallback(
          userId,
          'The AI service is unavailable right now. Here are the screened stocks without the summary.',
        );
      }
      throw error;
    }
    const screen = await this.rag.screen(userId, filters);
    try {
      const userContent = [
        SCREENER_SUMMARY_INTRO,
        `The user's criterion was: "${query}"`,
        formatScreenResults(screen),
      ].join('\n');
      const messages: ChatMessage[] = [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ];
      const guardrailContext: GuardrailContext = {
        requestId: randomUUID(),
        userId,
        feature: 'screen',
        toolResults: new Map(),
        chunks: [],
        screen,
      };
      const { answer, verification } = await this.guardedAnswer(
        messages,
        this.config.primaryModel,
        guardrailContext,
        async () => screenTemplate(screen),
        undefined,
        deadline,
      );
      return {
        answer: answer.answer,
        claims: answer.claims,
        refused: answer.refused,
        refusalReason: answer.refusalReason ?? null,
        fallback: false,
        fallbackReason: null,
        metrics: {
          screen,
          filters,
          note: translationNote,
        },
        model:
          verification.status === 'template' ? null : this.config.primaryModel,
        toolsUsed: ['screenStocks'],
        disclaimer: AI_DISCLAIMER,
        verification,
      };
    } catch (error) {
      if (
        error instanceof LlmProviderError ||
        error instanceof AiUnverifiableError
      ) {
        return {
          answer: null,
          claims: [],
          refused: false,
          refusalReason: null,
          fallback: true,
          fallbackReason:
            'The AI summary is unavailable right now. Here are the screened stocks without the summary.',
          metrics: { screen, filters, note: translationNote },
          model: null,
          toolsUsed: ['screenStocks'],
          disclaimer: AI_DISCLAIMER,
          verification: unavailableVerification(),
        };
      }
      throw error;
    }
  }

  /** The unfiltered screen, shown when the translation call itself fails. */
  private async screenFallback(
    userId: string,
    reason: string,
  ): Promise<AiChatResponse> {
    const screen = await this.rag.screen(userId, {});
    return {
      answer: null,
      claims: [],
      refused: false,
      refusalReason: null,
      fallback: true,
      fallbackReason: reason,
      metrics: { screen, filters: {} },
      model: null,
      toolsUsed: ['screenStocks'],
      disclaimer: AI_DISCLAIMER,
      verification: unavailableVerification(),
    };
  }

  /**
   * One model call returning just the content. When `stream` is true
   * and the client supports token streaming, the content accumulates
   * from the provider's SSE deltas as they arrive (item 19); otherwise
   * it is the ordinary non-streaming call. Either way the caller gets
   * the complete text — verification always runs on the whole answer,
   * never on a partial token.
   */
  private async callModel(
    options: ChatOptions,
    stream: boolean,
  ): Promise<string | null> {
    if (stream && typeof this.client.chatStream === 'function') {
      let content = '';
      for await (const delta of this.client.chatStream(options)) {
        content += delta;
      }
      return content;
    }
    const completion = await this.client.chat(options);
    return completion.content;
  }

  /**
   * The final structured answer: one call asking for the JSON object, one
   * retry with a correction prompt when the reply is not valid. Anything
   * else throws, and the caller falls back to raw metrics.
   */
  private async structuredAnswer(
    messages: ChatMessage[],
    model: string,
    maxTokens?: number,
    deadline?: AiRequestDeadline,
    stream = false,
  ): Promise<AiAnswer> {
    const withInstructions: ChatMessage[] = [
      ...messages,
      { role: 'user', content: STRUCTURED_OUTPUT_INSTRUCTIONS },
    ];
    deadline?.throwIfExpired();
    const firstContent = await this.callModel(
      {
        model,
        messages: withInstructions,
        responseFormatJson: true,
        timeoutMs: deadline
          ? deadline.timeoutFor(this.config.timeoutMs)
          : this.config.timeoutMs,
        maxTokens,
      },
      stream,
    );
    const parsed = parseStructuredJson(firstContent, AiAnswerSchema);
    if (parsed.ok) return parsed.value;
    deadline?.throwIfExpired();
    const retryContent = await this.callModel(
      {
        model,
        messages: [
          ...withInstructions,
          { role: 'assistant', content: firstContent },
          {
            role: 'user',
            content: correctionPrompt(firstContent ?? '', parsed.error),
          },
        ],
        responseFormatJson: true,
        timeoutMs: deadline
          ? deadline.timeoutFor(this.config.timeoutMs)
          : this.config.timeoutMs,
        maxTokens,
      },
      stream,
    );
    const reparsed = parseStructuredJson(retryContent, AiAnswerSchema);
    if (reparsed.ok) return reparsed.value;
    throw new AiUnverifiableError();
  }

  /**
   * The guarded answer (Phase 3): every model answer is verified
   * against the evidence of THIS request before it reaches the user.
   * Refusals skip verification (there is nothing to check). A failed
   * answer gets exactly ONE retry with a correction prompt naming the
   * failed claims and their correct values; if it still fails, the
   * template answer — built only from verified numbers — is returned
   * instead. No unverified claim ever reaches the user.
   *
   * Malformed JSON keeps the existing behaviour: structuredAnswer
   * throws AiUnverifiableError and the caller falls back to raw
   * metrics. The template applies only to valid JSON that fails
   * verification.
   */
  private async guardedAnswer(
    messages: ChatMessage[],
    model: string,
    context: GuardrailContext,
    template: () => Promise<TemplateAnswer>,
    maxTokens?: number,
    deadline?: AiRequestDeadline,
    stream = false,
  ): Promise<{ answer: AiAnswer; verification: VerificationState }> {
    const first = await this.structuredAnswer(
      messages,
      model,
      maxTokens,
      deadline,
      stream,
    );
    if (first.refused) {
      return { answer: first, verification: refusedVerification() };
    }
    const firstResult = await this.guardrail.verify(first, context, 1);
    if (firstResult.passed) {
      return {
        answer: first,
        verification: {
          status: 'verified',
          checksPassed: firstResult.checksPassed,
          checksFailed: 0,
        },
      };
    }
    const retryMessages: ChatMessage[] = [
      ...messages,
      { role: 'assistant', content: JSON.stringify(first) },
      {
        role: 'user',
        content: guardrailCorrectionPrompt(firstResult.failures),
      },
    ];
    const second = await this.structuredAnswer(
      retryMessages,
      model,
      maxTokens,
      deadline,
      stream,
    );
    if (second.refused) {
      return { answer: second, verification: refusedVerification() };
    }
    const secondResult = await this.guardrail.verify(second, context, 2);
    if (secondResult.passed) {
      return {
        answer: second,
        verification: {
          status: 'verified',
          checksPassed: secondResult.checksPassed,
          checksFailed: 0,
        },
      };
    }
    const built = await template();
    if (built.claims.length === 0) {
      // B4: an empty template is not a verifiable answer — the schema
      // requires ≥1 claim for a non-refused answer, and the template
      // path used to return claims: [] as if it were one. Return an
      // honest refusal carrying the template's own explanation.
      return {
        answer: {
          answer: built.answer,
          claims: [],
          refused: true,
          refusalReason: built.answer,
        },
        verification: refusedVerification(),
      };
    }
    return {
      answer: {
        answer: built.answer,
        claims: built.claims,
        refused: false,
        refusalReason: null,
      },
      verification: {
        status: 'template',
        checksPassed: secondResult.checksPassed,
        checksFailed: secondResult.checksFailed,
      },
    };
  }

  private async runTool(userId: string, call: ToolCall): Promise<unknown> {
    let args: unknown;
    try {
      args = JSON.parse(call.arguments);
    } catch {
      return { error: 'The tool arguments were not valid JSON.' };
    }
    try {
      return await this.tools.execute(userId, call.name, args);
    } catch (error) {
      return { error: toolErrorMessage(error) };
    }
  }

  /**
   * Citation metadata for a response (item 68): one chip per claim,
   * plus one per metrics section when the answer has no claims (the
   * numbers-only fallback). A response with no claims and no metrics
   * yields no citations — the UI must then flag it "Unverified".
   */
  private withCitations(response: AiChatResponse): AiChatResponse {
    const fetchedAt = new Date().toISOString();
    const verified = response.verification.status === 'verified';
    const citations: AiCitation[] = response.claims.map((claim) => ({
      text: claim.text,
      source: claim.source.tool,
      label: CITATION_LABELS[claim.source.tool] ?? claim.source.tool,
      values: claim.source.values,
      fetchedAt,
      verified,
    }));
    if (citations.length === 0 && response.metrics) {
      for (const [tool, value] of Object.entries(response.metrics)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          citations.push({
            text: `${CITATION_LABELS[tool] ?? tool} figures`,
            source: tool,
            label: CITATION_LABELS[tool] ?? tool,
            values: value as Record<string, unknown>,
            fetchedAt,
            verified: false,
          });
        }
      }
    }
    return { ...response, citations };
  }

  private async chatFallback(
    userId: string,
    reason: string,
  ): Promise<AiChatResponse> {
    const { metrics, toolsUsed } = await this.snapshotMetrics(userId);
    return {
      answer: null,
      claims: [],
      refused: false,
      refusalReason: null,
      fallback: true,
      fallbackReason: reason,
      metrics,
      model: null,
      toolsUsed,
      disclaimer: AI_DISCLAIMER,
      verification: unavailableVerification(),
    };
  }

  private explainFallback(
    symbol: string,
    fundamentals: unknown,
    reason: string,
  ): AiChatResponse {
    return {
      answer: null,
      claims: [],
      refused: false,
      refusalReason: null,
      fallback: true,
      fallbackReason: reason,
      metrics: { symbol, fundamentals },
      model: null,
      toolsUsed: ['getStockFundamentals'],
      disclaimer: AI_DISCLAIMER,
      verification: unavailableVerification(),
    };
  }

  /** Best-effort snapshot: each section degrades independently. */
  private async snapshotMetrics(userId: string): Promise<{
    metrics: Record<string, unknown>;
    toolsUsed: string[];
  }> {
    const sections = await Promise.all([
      this.tools
        .execute(userId, 'getBudgetStatus', {})
        .then((value) => ({ name: 'getBudgetStatus', value }))
        .catch(() => ({
          name: 'getBudgetStatus',
          value: { available: false },
        })),
      this.tools
        .execute(userId, 'getGoalProgress', {})
        .then((value) => ({ name: 'getGoalProgress', value }))
        .catch(() => ({
          name: 'getGoalProgress',
          value: { available: false },
        })),
      this.tools
        .execute(userId, 'getPortfolioSummary', {})
        .then((value) => ({ name: 'getPortfolioSummary', value }))
        .catch(() => ({
          name: 'getPortfolioSummary',
          value: { available: false },
        })),
    ]);
    const metrics: Record<string, unknown> = {};
    const toolsUsed: string[] = [];
    for (const section of sections) {
      metrics[section.name] = section.value;
      toolsUsed.push(section.name);
    }
    return { metrics, toolsUsed };
  }
}
