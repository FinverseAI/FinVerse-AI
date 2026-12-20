/**
 * Liveness check for Render (render.yaml healthCheckPath). Answers 200 as
 * long as this Next.js process can serve requests, without calling the API.
 * Since the 20 Dec 2026 split the API is a separate private service: if the
 * web health check also required the API, every API restart would fail web
 * deploys and restart a healthy web instance. The deep check (web + API +
 * database) stays at /api/health for uptime monitoring and the runbook.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { ok: true, web: "ok", checkedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
