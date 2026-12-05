import "server-only";
import { backendApiUrl } from "../../../../lib/env";

const MAX_WEBHOOK_BYTES = 64 * 1024;

/**
 * Cashfree webhook receiver (Phase A — Foundation).
 *
 * This route deliberately does NOT use `forwardApiRequest`: Cashfree's
 * servers call it with no browser Origin (the forwarder would 403
 * them) and the webhook signature is computed over the RAW request
 * body — re-serialising JSON would break verification. This forwarder
 * passes the raw bytes and the two signature headers through untouched
 * to the backend, which verifies the HMAC before trusting anything.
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
    const response = await fetch(backendApiUrl("/api/payments/webhook"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-signature": request.headers.get("x-webhook-signature") ?? "",
        "x-webhook-timestamp": request.headers.get("x-webhook-timestamp") ?? "",
      },
      body: rawBody,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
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
