import { backendApiUrl } from "../../../../../lib/env";

/**
 * Cron-callable price-alert evaluation (item 12): the public entry
 * point for POST /api/market/alerts/evaluate-all. The backend is
 * internal-only on Render (localhost:3001), so an external trigger
 * (cron-job.org, a Render cron job, curl) hits this route, which
 * forwards to the backend with the caller's secret header — the
 * backend verifies `X-Alerts-Cron-Secret` against ALERTS_CRON_SECRET
 * and evaluates alerts for every user who has one set.
 *
 * This deliberately does NOT use forwardApiRequest: that helper drops
 * unknown headers (the secret would never reach the backend) and
 * rejects mutations whose Origin is not the web origin (a cron caller
 * has no browser Origin). No session is required here — the secret is
 * the auth — and no body is needed: the POST itself is the trigger.
 * See hidden_files/alerts-scheduler.md for the setup.
 */
const ALERTS_CRON_SECRET_HEADER = "x-alerts-cron-secret";

export async function POST(request: Request) {
  const headers = {
    "Cache-Control": "private, no-store",
    "Content-Type": "application/json",
  };
  const secret = request.headers.get(ALERTS_CRON_SECRET_HEADER);
  const backendHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (secret) backendHeaders[ALERTS_CRON_SECRET_HEADER] = secret;
  try {
    const response = await fetch(
      backendApiUrl("/api/market/alerts/evaluate-all"),
      {
        method: "POST",
        headers: backendHeaders,
        cache: "no-store",
        redirect: "error",
        // Evaluating every user's alerts can take longer than the 15s
        // forwarder default; the caller is a cron job, not a browser.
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
