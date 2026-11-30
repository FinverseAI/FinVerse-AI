import { NextResponse } from "next/server";

/**
 * Categorisation-rules endpoint — PLACEHOLDER until the backend rules
 * model lands (lib/category-rules.ts). Until then rules live in
 * localStorage on the device, and the Rules page probes this endpoint
 * first: a non-array body means "no server rules yet", so the page
 * falls back to local rules without ever pretending at server
 * persistence.
 *
 * The stub MUST answer GET/POST with 200: without it, GET falls
 * through to the /api/transactions/[id] route (which exports no GET
 * and answers 405), and every Rules-page load logs a failed-resource
 * console error for a request that is meant to miss.
 */
export async function GET() {
  return NextResponse.json({ supported: false });
}

export async function POST() {
  return NextResponse.json({ supported: false });
}
