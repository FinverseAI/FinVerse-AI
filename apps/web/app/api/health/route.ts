import { backendApiUrl } from "../../../lib/env";

/**
 * Render's health check (render.yaml healthCheckPath). The web app and
 * the backend run in one Render service, so "healthy" means both: this
 * route answers only if the backend answers, and the backend answers
 * 200 only if it can reach the database. Checking "/" instead (as
 * before) rendered the whole landing page and said "ok" even when every
 * API call was failing.
 */
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 5000;

export async function GET() {
  const checkedAt = new Date().toISOString();
  try {
    const response = await fetch(backendApiUrl("/api/health"), {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const backend = await response.json().catch(() => null);
    return Response.json(
      {
        ok: response.ok,
        web: "ok",
        backend: response.ok ? "ok" : "unhealthy",
        database: backend?.database ?? "unknown",
        checkedAt,
      },
      {
        status: response.ok ? 200 : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return Response.json(
      {
        ok: false,
        web: "ok",
        backend: "unreachable",
        database: "unknown",
        checkedAt,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
