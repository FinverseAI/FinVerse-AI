/**
 * AI configuration, resolved from environment variables.
 *
 * The chat provider is selectable with LLM_PROVIDER (`openrouter`,
 * the default, or `meta`). Each provider has its own key env var —
 * OPENROUTER_API_KEY for OpenRouter, META_API_KEY for the Meta Model
 * API — and its own base URL and model defaults; LLM_BASE_URL,
 * LLM_MODEL_PRIMARY and LLM_MODEL_REASONING override per provider.
 * The key is optional in both modes: without it the AI endpoints
 * answer with the raw computed numbers and no narrative
 * (`fallback: true`) instead of crashing, so the rest of the app keeps
 * working — a 503 is reserved for data failures (e.g. no price at all
 * for a symbol), never for a missing key. Set keys in Render env vars,
 * never in the repo, never in a test, never in a log.
 *
 * NOTE: RAG embeddings are NOT provider-switched — they always use
 * OPENROUTER_API_KEY (see rag.config.ts). With LLM_PROVIDER=meta the
 * OpenRouter key is still needed for retrieval; only the chat and
 * reasoning calls move to Meta.
 *
 * Model IDs are configurable so a model can be swapped without a code
 * change. The OpenRouter defaults below were verified against the live
 * OpenRouter catalog on 2026-11-19:
 *
 * - The synopsis names Qwen2.5-7B/14B-Instruct and DeepSeek-R1-Distill-7B/14B,
 *   but those exact IDs no longer exist on OpenRouter (no Qwen2.5 7B/14B
 *   instruct model and no R1-Distill model at all; there are also no free
 *   Qwen or DeepSeek models). The defaults are the nearest existing IDs in
 *   the same families: Qwen2.5-72B-Instruct for the primary model and the
 *   full DeepSeek-R1 (0528) for deep reasoning. Both are paid but cheap at
 *   prototype scale (about $0.36 and $0.57 per million prompt tokens).
 * - To run free instead, point LLM_MODEL_PRIMARY at a `:free` model
 *   (for example a Nemotron or Gemma free variant) or at `openrouter/free`
 *   — the code does not depend on any specific model.
 *
 * Companion and fallback (16 Dec 2026): NVIDIA Nemotron 3 Super
 * (`nvidia/nemotron-3-super-120b-a12b`) is the third model. Verified
 * against the live OpenRouter catalog on 2026-12-16: 262,144-token
 * context, tools and JSON output supported, $0.07/1M prompt and
 * $0.40/1M completion tokens. It has two jobs:
 * - companion model: writes the proactive companion updates and the
 *   companion chat replies, which carry conversation history and saved
 *   memories (Qwen 2.5 72B has only a 32,768-token context);
 * - fallback model: when the primary or reasoning model fails fast
 *   (rate limit, 5xx, unreachable, malformed reply), the same request
 *   is retried once on the fallback (see FallbackLlmClient).
 * LLM_MODEL_COMPANION and LLM_MODEL_FALLBACK override them; set
 * LLM_MODEL_FALLBACK=none to turn the fallback off. The paid variant is
 * the default on purpose: OpenRouter's `:free` variants are rate limited
 * and their providers may log prompts, which is not acceptable for
 * users' financial data.
 *
 * The Meta defaults are muse-wonder-1.0 for BOTH the primary and the
 * reasoning model: the Meta Model API serves no separate reasoning
 * model — Wonder does its own reasoning. Verified against Meta's docs
 * (dev.meta.ai) on 2026-12-03: OpenAI-compatible base URL
 * https://api.meta.ai/v1, context window 1,048,576 tokens, $4/1M input
 * ($0.20/1M cached input) and $20/1M output.
 */
export type LlmProvider = 'openrouter' | 'meta';

export interface AiConfig {
  /** Which provider the chat/reasoning calls go to. */
  provider: LlmProvider;
  apiKey: string | undefined;
  baseUrl: string;
  primaryModel: string;
  reasoningModel: string;
  /** Model for companion updates and companion chat (long context). */
  companionModel: string;
  /**
   * Model tried once when a call to another model fails fast, or null
   * when the fallback is off. Never equal to the model that failed.
   */
  fallbackModel: string | null;
  /** Per-LLM-call timeout in milliseconds. */
  timeoutMs: number;
  /** Maximum tool-calling rounds before the final answer is forced. */
  maxToolRounds: number;
  /** Per-user requests allowed inside the rate-limit window. */
  rateLimitPerMinute: number;
  rateLimitWindowMs: number;
  /**
   * Total LLM time allowed per AI request, across all its calls (B60).
   * Each call gets min(remaining, per-call timeout); when the deadline
   * is hit the request stops and falls back to the template.
   */
  totalDeadlineMs: number;
  /** Upstash Redis REST endpoint/token for the shared limiter (B52). */
  upstashRedisRestUrl: string | undefined;
  upstashRedisRestToken: string | undefined;
  /** How long an identical query's answer is reused (latency, §4.3). */
  cacheTtlMs: number;
  /** Maximum cached answers held in memory. */
  cacheMaxEntries: number;
}

export const DEFAULT_PRIMARY_MODEL = 'qwen/qwen-2.5-72b-instruct';
export const DEFAULT_REASONING_MODEL = 'deepseek/deepseek-r1-0528';
export const DEFAULT_COMPANION_MODEL = 'nvidia/nemotron-3-super-120b-a12b';
export const DEFAULT_FALLBACK_MODEL = 'nvidia/nemotron-3-super-120b-a12b';
export const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
/** Meta Model API defaults (dev.meta.ai, verified 2026-12-03). */
export const META_BASE_URL = 'https://api.meta.ai/v1';
export const META_PRIMARY_MODEL = 'muse-wonder-1.0';
export const META_REASONING_MODEL = 'muse-wonder-1.0';
/** Env var holding the key for each provider. */
export const OPENROUTER_API_KEY_ENV = 'OPENROUTER_API_KEY';
export const META_API_KEY_ENV = 'META_API_KEY';
/**
 * Per-LLM-call timeout. Raised from 30s to 110s on 24 Nov 2026 (Vivek's
 * call): the live R1 calls took 8.5s (median) to ~85s, so at 30s most
 * reasoning answers died into the template fallback.
 *
 * B49 — the old comment claimed 110s "sits 10s inside" the 120s
 * Next.js forwarder. That is only true of the forwarder: on the real
 * Netlify deployment the PLATFORM kills a synchronous function after
 * ~10s (Free) / 26s (Pro max), so a slow LLM call dies with a bare
 * platform 502 long before either 110s or 120s is reached, and the
 * template fallback never runs. The 110s number is therefore only
 * meaningful on a long-lived host (the README's Render deployment),
 * where no platform cap undercuts it — and Vivek's earlier approval
 * of 110s is moot on Netlify for the same reason. Do NOT "fix" this
 * by raising numbers: no number above 26s is attainable on Netlify.
 * Overridable per deploy with LLM_TIMEOUT_MS.
 */
export const DEFAULT_TIMEOUT_MS = 110_000;
/**
 * Total LLM time per AI request (B60): ~100s across every call the
 * request makes (tool rounds, structured answer + retry, guardrail
 * retry). Overridable with LLM_TOTAL_DEADLINE_MS.
 */
export const DEFAULT_TOTAL_DEADLINE_MS = 100_000;
export const DEFAULT_MAX_TOOL_ROUNDS = 4;
export const DEFAULT_RATE_LIMIT_PER_MINUTE = 10;
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
export const DEFAULT_CACHE_TTL_MS = 60_000;
export const DEFAULT_CACHE_MAX_ENTRIES = 100;

function text(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Resolve the provider name. An unrecognised LLM_PROVIDER fails loudly
 * at startup instead of silently running on the wrong provider (and
 * billing the wrong account): a typo here must never become a quiet
 * OpenRouter run when Meta was intended, or vice versa.
 */
function resolveProvider(value: string | undefined): LlmProvider {
  const raw = value?.trim().toLowerCase();
  if (!raw || raw === 'openrouter') return 'openrouter';
  if (raw === 'meta') return 'meta';
  throw new Error(
    `Invalid LLM_PROVIDER "${value}": expected "openrouter" or "meta".`,
  );
}

export function resolveAiConfig(
  get: (key: string) => string | undefined,
): AiConfig {
  const provider = resolveProvider(get('LLM_PROVIDER'));
  const keyEnvVar =
    provider === 'meta' ? META_API_KEY_ENV : OPENROUTER_API_KEY_ENV;
  const apiKey = get(keyEnvVar)?.trim();
  const defaultBaseUrl = provider === 'meta' ? META_BASE_URL : DEFAULT_BASE_URL;
  const defaultPrimary =
    provider === 'meta' ? META_PRIMARY_MODEL : DEFAULT_PRIMARY_MODEL;
  const defaultReasoning =
    provider === 'meta' ? META_REASONING_MODEL : DEFAULT_REASONING_MODEL;
  // Meta serves one model, so it has no separate companion or fallback.
  const defaultCompanion =
    provider === 'meta' ? META_PRIMARY_MODEL : DEFAULT_COMPANION_MODEL;
  const rawFallback = get('LLM_MODEL_FALLBACK')?.trim();
  const fallbackModel =
    rawFallback?.toLowerCase() === 'none'
      ? null
      : rawFallback
        ? rawFallback
        : provider === 'meta'
          ? null
          : DEFAULT_FALLBACK_MODEL;
  return {
    provider,
    apiKey: apiKey ? apiKey : undefined,
    baseUrl: text(get('LLM_BASE_URL'), defaultBaseUrl),
    primaryModel: text(get('LLM_MODEL_PRIMARY'), defaultPrimary),
    reasoningModel: text(get('LLM_MODEL_REASONING'), defaultReasoning),
    companionModel: text(get('LLM_MODEL_COMPANION'), defaultCompanion),
    fallbackModel,
    timeoutMs: positiveInt(get('LLM_TIMEOUT_MS'), DEFAULT_TIMEOUT_MS),
    totalDeadlineMs: positiveInt(
      get('LLM_TOTAL_DEADLINE_MS'),
      DEFAULT_TOTAL_DEADLINE_MS,
    ),
    upstashRedisRestUrl: text(get('UPSTASH_REDIS_REST_URL'), '') || undefined,
    upstashRedisRestToken:
      text(get('UPSTASH_REDIS_REST_TOKEN'), '') || undefined,
    maxToolRounds: positiveInt(
      get('LLM_MAX_TOOL_ROUNDS'),
      DEFAULT_MAX_TOOL_ROUNDS,
    ),
    rateLimitPerMinute: positiveInt(
      get('LLM_RATE_LIMIT_PER_MINUTE'),
      DEFAULT_RATE_LIMIT_PER_MINUTE,
    ),
    rateLimitWindowMs: positiveInt(
      get('LLM_RATE_LIMIT_WINDOW_MS'),
      DEFAULT_RATE_LIMIT_WINDOW_MS,
    ),
    cacheTtlMs: positiveInt(get('LLM_CACHE_TTL_MS'), DEFAULT_CACHE_TTL_MS),
    cacheMaxEntries: positiveInt(
      get('LLM_CACHE_MAX_ENTRIES'),
      DEFAULT_CACHE_MAX_ENTRIES,
    ),
  };
}
