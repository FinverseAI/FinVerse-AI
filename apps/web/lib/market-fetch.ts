/**
 * Market-data fetch with automatic retry (L1).
 *
 * Why this exists: the first homepage load showed "Live prices are
 * unavailable right now" while the market page took ~20s to populate
 * — both on the same cold backend. The landing sections fetched the
 * market overview exactly once with no timeout and no retry, so a
 * single slow first response (the web forwarder aborts the backend
 * call after 15s, and the backend fetches the 50-symbol universe in
 * five sequential Yahoo batches) surfaced instantly as "unavailable".
 * This helper retries with backoff and only fails after the attempts
 * are exhausted, so a cold first load shows an honest warming-up
 * state instead of a false "unavailable".
 *
 * Backend-side root cause (found, not fixed here — backend code is
 * out of scope): apps/backend/src/market/market.service.ts
 * `batchedQuotes` awaits five sequential batches of 10 symbols, each
 * Yahoo call carrying a 10s timeout (market.provider.ts, B20), while
 * apps/web/lib/api-server.ts `forwardApiRequest` aborts after 15s.
 * On a cold Render free-tier instance those sequential batches can
 * outrun the 15s forward, so the first overview request 500s. The
 * frontend fix retries through the warm-up; the backend fix belongs
 * to the market service (parallelise the batches or raise the
 * forward timeout).
 */

export type MarketFetchOptions = {
  /** Attempts in total, including the first (default 3). */
  attempts?: number;
  /** Per-attempt timeout in ms (default 20000). */
  timeoutMs?: number;
  /** Backoff sleeps between attempts in ms (default [1000, 2500]). */
  delaysMs?: number[];
  /** Called after a failed attempt that will be retried (1-based). */
  onRetry?: (attempt: number, error: unknown) => void;
  /** Caller abort signal; the timeout is combined with it. */
  signal?: AbortSignal;
};

/**
 * Error thrown when the market API answers with an HTTP status. The
 * status is attached so callers can tell "sign in to see prices"
 * (401 — the overview endpoint needs auth) from "the service is
 * down" (5xx / timeouts), instead of showing the same "unavailable
 * after several tries" copy for both.
 */
export type MarketFetchError = Error & { status?: number };

/** The HTTP status carried by a {@link MarketFetchError}, if any. */
export function marketFetchStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : undefined;
  }
  return undefined;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error("Aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function fetchJsonWithRetry<T>(
  path: string,
  options: MarketFetchOptions = {},
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const timeoutMs = options.timeoutMs ?? 20000;
  const delaysMs = options.delaysMs ?? [1000, 2500];
  let lastError: unknown = new Error("Unable to load market data.");
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(path, {
        cache: "no-store",
        signal: options.signal
          ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)])
          : AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        let message = "Unable to load market data.";
        try {
          const data: unknown = await response.json();
          if (typeof (data as { message?: unknown })?.message === "string") {
            message = (data as { message: string }).message;
          }
        } catch {
          // A non-JSON error body keeps the default message.
        }
        const error = new Error(message) as MarketFetchError;
        error.status = response.status;
        throw error;
      }
      let data: unknown;
      try {
        data = await response.json();
      } catch {
        throw new Error("Unable to load market data.");
      }
      return data as T;
    } catch (caught) {
      lastError = caught;
      // A caller abort is not a retryable failure.
      if (options.signal?.aborted) throw caught;
      // A 401 never resolves by retrying — the caller needs a
      // sign-in, not another attempt.
      if (marketFetchStatus(caught) === 401) throw caught;
      if (attempt === attempts) break;
      options.onRetry?.(attempt, caught);
      const delay = delaysMs[Math.min(attempt - 1, delaysMs.length - 1)] ?? 0;
      await sleep(delay, options.signal);
    }
  }
  throw lastError;
}
