import { backendApiUrl } from "../../../../../lib/env";

const MAX_WEBHOOK_BYTES = 64 * 1024;

/**
 * Cashfree SUBSCRIPTION webhook receiver (Phase B).
 *
 * Mirrors the PG webhook route: subscription webhooks are a SEPARATE
 * Cashfree configuration (different notify URL, no replay), so they
 * land here, not on /api/payments/webhook. Same rules apply — no
 * `forwardApiRequest` (Cashfree's servers call with no browser
 * Origin, and the signature is computed over the RAW body), raw
 * bytes + the two signature headers passed through untouched to the
 * backend, which verifies the HMAC before trusting anything.
 */
export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length"));
  if (contentLength > MAX_WEBHOOK_BYTES) {
    return Response.json(
      { message: "Webhook payload too large." },
      {
        status: 413,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }
  const rawBody = Buffer.from(await request.arrayBuffer());
  if (rawBody.byteLength > MAX_WEBHOOK_BYTES) {
    return Response.json(
      { message: "Webhook payload too large." },
      {
        status: 413,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }
  try {
    const response = await fetch(
      backendApiUrl("/api/payments/subscription/webhook"),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-signature":
            request.headers.get("x-webhook-signature") ?? "",
          "x-webhook-timestamp":
            request.headers.get("x-webhook-timestamp") ?? "",
        },
        body: rawBody,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      },
    );
    return new Response(await response.text(), {
      status: response.status,
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "application/json",
      },
    });
  } catch {
    return Response.json(
      { message: "The account service is unavailable. Please try again." },
      {
        status: 503,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }
}
