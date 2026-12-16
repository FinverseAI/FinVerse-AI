import { backendApiUrl } from "../../../../lib/env";

/**
 * Cron-callable companion run: the public entry point for
 * POST /api/companion/run-daily. The backend is internal-only on
 * Render, so an external scheduler (a Render cron job, cron-job.org,
 * a GitHub Actions schedule) calls this route with the
 * X-Companion-Cron-Secret header, and the backend checks it against
 * COMPANION_CRON_SECRET. Optional: without a scheduler, each user's
 * first visit of the day builds that day's updates.
 *
 * Like the alerts trigger, this does not use forwardApiRequest, which
 * drops unknown headers and requires a browser Origin.
 */
const COMPANION_CRON_SECRET_HEADER = "x-companion-cron-secret";

export async function POST(request: Request) {
  const headers = {
    "Cache-Control": "private, no-store",
    "Content-Type": "application/json",
  };
  const secret = request.headers.get(COMPANION_CRON_SECRET_HEADER);
  const backendHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (secret) backendHeaders[COMPANION_CRON_SECRET_HEADER] = secret;
  try {
    const response = await fetch(backendApiUrl("/api/companion/run-daily"), {
      method: "POST",
      headers: backendHeaders,
      cache: "no-store",
      redirect: "error",
      // One model call per active user, one user at a time: give the
      // run up to 5 minutes. The caller is a cron job, not a browser.
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(300_000)]),
    });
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
