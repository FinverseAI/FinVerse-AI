/**
 * Honest AI readiness: does the configured provider actually have
 * spendable credit behind the key? `status()` used to report
 * `configured: true` from the mere presence of a key string, so a
 * $0 OpenRouter key looked ready and every call then silently fell
 * back to templates. The balance is now checked for real before
 * `ready` is claimed.
 *
 * OpenRouter, verified against OpenRouter's own Limits docs
 * (openrouter.ai/docs/api_reference/limits, read 2026-12-05) and
 * confirmed live the same day (all three endpoints answer 401
 * without a key; a bogus key answers 401 "User not found."):
 *
 * - GET https://openrouter.ai/api/v1/key — the current documented
 *   endpoint for a key's own usage and cap. Response:
 *   `{ data: { label, limit: number | null, limit_remaining:
 *   number | null, usage: number, effective_budget:
 *   { remaining_usd: number } | null, ... } }`.
 *   `limit_remaining` is null for an uncapped key; a budget layer
 *   with `remaining_usd` <= 0 blocks requests with 403.
 *   The task named the legacy GET /api/v1/auth/key instead — it
 *   still answers, and returns the same `data.usage` / `data.limit`
 *   fields, so the parser below accepts that shape too
 *   (remaining = limit - usage) and never depends on one field
 *   name: every number is read defensively, and a payload with no
 *   usable numbers is "could not verify", never ready.
 * - GET https://openrouter.ai/api/v1/credits — the account-wide
 *   balance: `{ data: { total_credits, total_usage } }`, both USD.
 *   This is the check that catches the live $0 case: a key can
 *   still show `limit_remaining` while the account it draws on is
 *   empty, and paid calls then fail 402. The docs note this
 *   endpoint may require a management key; two independent
 *   implementations report it works with a regular inference key.
 *   A 401/403 here is therefore treated as a stable permissions
 *   fact and degrades to key-level evidence alone (with
 *   `accountBalance: null` in the response, so the gap is visible)
 *   — every other failure (network, 5xx, unparseable) fails
 *   CLOSED to "could not verify", as does any failure of /key.
 *
 * Meta (LLM_PROVIDER=meta): no balance endpoint is known for the
 * Meta Model API, and a cheap probe call would itself cost money,
 * so readiness is NEVER claimed for it — `ready: false` with a
 * reason saying the balance cannot be verified. If Meta ever
 * publishes a balance endpoint, wire it in here.
 *
 * The key itself is never logged and never returned — only the
 * derived dollar figures. Both fetches carry a 5s timeout so a
 * hung OpenRouter cannot stall the status endpoint.
 */
import type { LlmProvider } from './ai.config';

/** How long one balance check is trusted before it is re-fetched. */
export const AI_BALANCE_CACHE_TTL_MS = 60_000;
/** Per-endpoint timeout for the balance fetches. */
export const BALANCE_CHECK_TIMEOUT_MS = 5_000;

export const OPENROUTER_KEY_URL = 'https://openrouter.ai/api/v1/key';
export const OPENROUTER_CREDITS_URL = 'https://openrouter.ai/api/v1/credits';

/**
 * Balance detail for the status response. Every figure is USD;
 * null means that figure is unknown (uncapped key, or an endpoint
 * that could not be read) — never an invented zero.
 */
export interface AiBalanceInfo {
  /** The key's own spend cap, or null when the key is uncapped. */
  keyLimit: number | null;
  /** Spend remaining under the key's own cap, or null when uncapped. */
  keyRemaining: number | null;
  /** Lifetime spend on this key, or null when unknown. */
  keyUsage: number | null;
  /** Account-wide credit balance (purchased minus used), or null. */
  accountBalance: number | null;
  /** Total credits purchased on the account, or null. */
  accountCredits: number | null;
  /** Total credits used on the account, or null. */
  accountUsage: number | null;
}

/** The outcome of one balance verification. */
export interface AiBalanceCheck {
  ready: boolean;
  /** Plain-language explanation when not ready; null when ready. */
  reason: string | null;
  balance: AiBalanceInfo;
}

/** The GET /api/ai/status response shape. */
export interface AiStatusResponse {
  /** A key string is configured for the provider. */
  configured: boolean;
  provider: LlmProvider;
  primaryModel: string;
  reasoningModel: string;
  /** The key is configured AND verified to have spendable credit. */
  ready: boolean;
  /** Plain-language explanation when not ready; null when ready. */
  reason: string | null;
  /** Balance detail when a key is configured and the provider reports one. */
  balance: AiBalanceInfo | null;
}

export const AI_NOT_CONFIGURED_REASON =
  'No API key is configured, so AI explanations are unavailable. Your recorded figures still work — only the narrative is missing.';

export const AI_KEY_REJECTED_REASON =
  'The OpenRouter API key was rejected. AI explanations are unavailable until a valid key is configured.';

export const AI_ZERO_KEY_BALANCE_REASON =
  'AI unavailable — $0 balance. The OpenRouter key has no credit remaining, so answers show your numbers without the narrative until credits are added.';

export const AI_ZERO_ACCOUNT_BALANCE_REASON =
  'AI unavailable — $0 balance. The OpenRouter account has no credit remaining, so answers show your numbers without the narrative until credits are added.';

export const AI_UNVERIFIED_REASON =
  'AI status could not be verified right now. Answers may still show your numbers without the narrative; try again later.';

export const AI_META_UNVERIFIABLE_REASON =
  'Balance cannot be verified for the Meta provider — no balance endpoint is available for it — so AI is reported as unavailable rather than ready.';

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function unknownBalance(): AiBalanceInfo {
  return {
    keyLimit: null,
    keyRemaining: null,
    keyUsage: null,
    accountBalance: null,
    accountCredits: null,
    accountUsage: null,
  };
}

interface ParsedKeyPayload {
  keyLimit: number | null;
  keyRemaining: number | null;
  keyUsage: number | null;
  /** Remaining under the binding budget layer, when one is reported. */
  budgetRemaining: number | null;
}

/**
 * Parse the /key payload defensively. Accepts the current shape
 * (`limit_remaining`, `effective_budget.remaining_usd`) and the
 * legacy /auth/key shape (`limit` + `usage` only). Returns null
 * when the payload carries no usable numbers at all.
 */
function parseKeyPayload(payload: unknown): ParsedKeyPayload | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = (payload as Record<string, unknown>).data;
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const limit = finiteNumber(record.limit);
  const usage = finiteNumber(record.usage);
  const limitRemaining = finiteNumber(record.limit_remaining);
  let budgetRemaining: number | null = null;
  const effective = record.effective_budget;
  if (effective && typeof effective === 'object') {
    budgetRemaining = finiteNumber(
      (effective as Record<string, unknown>).remaining_usd,
    );
  }
  if (
    limit === null &&
    usage === null &&
    limitRemaining === null &&
    budgetRemaining === null
  ) {
    return null;
  }
  return {
    keyLimit: limit,
    // Prefer the provider's own remaining figure; the legacy shape
    // has no limit_remaining, so derive it from limit - usage.
    keyRemaining:
      limitRemaining ??
      (limit !== null && usage !== null ? limit - usage : null),
    keyUsage: usage,
    budgetRemaining,
  };
}

function parseCreditsPayload(
  payload: unknown,
): { totalCredits: number; totalUsage: number } | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = (payload as Record<string, unknown>).data;
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const totalCredits = finiteNumber(record.total_credits);
  const totalUsage = finiteNumber(record.total_usage);
  if (totalCredits === null || totalUsage === null) return null;
  return { totalCredits, totalUsage };
}

interface FetchedJson {
  status: number;
  json: unknown;
}

/**
 * One GET with the key as a Bearer token. Returns null on network
 * failure, timeout, or an unreadable body — the caller decides
 * whether that is "could not verify" or a degradable secondary
 * check. The key travels only in the Authorization header.
 */
async function fetchJson(
  url: string,
  apiKey: string,
  fetchImpl: typeof fetch,
): Promise<FetchedJson | null> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(BALANCE_CHECK_TIMEOUT_MS),
    });
  } catch {
    return null;
  }
  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

/**
 * Verify an OpenRouter key has spendable credit: the key's own cap
 * (or its binding budget layer) AND the account-wide balance must
 * both be above $0. Either one at $0 means paid calls fail, so the
 * status is not ready. Any unknown state fails closed to
 * "could not verify" — except a 401/403 from the secondary
 * /credits endpoint, which degrades to key-level evidence alone
 * (see the module comment).
 */
export async function checkOpenRouterBalance(
  apiKey: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<AiBalanceCheck> {
  const balance = unknownBalance();
  const unverified = (reason: string): AiBalanceCheck => ({
    ready: false,
    reason,
    balance,
  });
  const [keyResult, creditsResult] = await Promise.all([
    fetchJson(OPENROUTER_KEY_URL, apiKey, fetchImpl),
    fetchJson(OPENROUTER_CREDITS_URL, apiKey, fetchImpl),
  ]);

  if (keyResult === null) return unverified(AI_UNVERIFIED_REASON);
  if (keyResult.status === 401) return unverified(AI_KEY_REJECTED_REASON);
  if (keyResult.status !== 200) return unverified(AI_UNVERIFIED_REASON);
  const key = parseKeyPayload(keyResult.json);
  if (key === null) return unverified(AI_UNVERIFIED_REASON);
  balance.keyLimit = key.keyLimit;
  balance.keyRemaining = key.keyRemaining;
  balance.keyUsage = key.keyUsage;

  // The binding cap is the tighter of the key's own remaining and
  // the budget layer that blocks requests first. Null on both sides
  // means the key is uncapped and no budget applies.
  const candidates = [key.keyRemaining, key.budgetRemaining].filter(
    (value): value is number => value !== null,
  );
  const spendable = candidates.length > 0 ? Math.min(...candidates) : null;

  // Account-wide balance: the check that catches a $0 account
  // behind a key that still shows remaining cap. Its fields are
  // filled best-effort first, so a $0 key still reports the account
  // figures when the endpoint answered — the key outcome below is
  // decisive on its own, so a credits failure never masks it, but
  // a missing account figure never invents one either.
  let creditsFailed = false;
  if (creditsResult === null) {
    creditsFailed = true;
  } else if (creditsResult.status !== 401 && creditsResult.status !== 403) {
    if (creditsResult.status !== 200) {
      creditsFailed = true;
    } else {
      const credits = parseCreditsPayload(creditsResult.json);
      if (credits === null) {
        creditsFailed = true;
      } else {
        balance.accountCredits = credits.totalCredits;
        balance.accountUsage = credits.totalUsage;
        balance.accountBalance = credits.totalCredits - credits.totalUsage;
      }
    }
  }
  // A 401/403 from /credits leaves accountBalance null: readiness
  // rests on the key-level check alone (see the module comment).

  if (spendable !== null && spendable <= 0) {
    return {
      ready: false,
      reason: AI_ZERO_KEY_BALANCE_REASON,
      balance,
    };
  }
  if (creditsFailed) return unverified(AI_UNVERIFIED_REASON);
  if (balance.accountBalance !== null && balance.accountBalance <= 0) {
    return {
      ready: false,
      reason: AI_ZERO_ACCOUNT_BALANCE_REASON,
      balance,
    };
  }
  return { ready: true, reason: null, balance };
}

/**
 * The Meta provider has no known balance endpoint, and a probe chat
 * call would itself spend money — so readiness is never claimed
 * for it. Returns the not-ready outcome directly, no network call.
 */
export function metaBalanceUnavailable(): AiBalanceCheck {
  return {
    ready: false,
    reason: AI_META_UNVERIFIABLE_REASON,
    balance: unknownBalance(),
  };
}
