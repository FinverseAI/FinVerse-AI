import { backendApiUrl } from "../../../../../lib/env";

/**
 * Cron-callable subscription reconciliation (Phase B): the public
 * entry point for POST /api/payments/subscription/reconcile-all.
 * Mirrors the alerts evaluate-all route: the backend is
 * internal-only on Render (localhost:3001), so an external trigger
 * (cron-job.org, a Render cron job, curl) hits this route, which
 * forwards to the backend with the caller's secret header — the
 * backend verifies `X-Subscription-Cron-Secret` against
 * SUBSCRIPTION_CRON_SECRET and heals every open subscription from
 * Cashfree's live state. This is mandatory, not optional:
 * Cashfree does NOT replay subscription webhooks, so a missed
 * webhook only heals here (and on Settings-page load).
 *
 * This deliberately does NOT use forwardApiRequest: that helper
 * drops unknown headers (the secret would never reach the backend)
 * and rejects mutations whose Origin is not the web origin (a cron
 * caller has no browser Origin). No session is required here — the
 * secret is the auth — and no body is needed: the POST itself is
 * the trigger.
 */
const SUBSCRIPTION_CRON_SECRET_HEADER = "x-subscription-cron-secret";

export async function POST(request: Request) {
  const headers = {
    "Cache-Control": "private, no-store",
    "Content-Type": "application/json",
  };
  const secret = request.headers.get(SUBSCRIPTION_CRON_SECRET_HEADER);
  const backendHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (secret) backendHeaders[SUBSCRIPTION_CRON_SECRET_HEADER] = secret;
  try {
    const response = await fetch(
      backendApiUrl("/api/payments/subscription/reconcile-all"),
      {
        method: "POST",
        headers: backendHeaders,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]),
      },
    );
    return new Response(await response.text(), {
      status: response.status,
      headers,
    });
  } catch {
    return Response.json(
      { message: "The account service is unavailable. Please try again." },
      { status: 503, headers },
    );
  }
}
