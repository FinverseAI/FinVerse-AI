import { backendApiUrl, webOrigin } from "../../../../../lib/env";
import { guestReadOnly, isGuestRequest } from "../../../../../lib/guest";

/**
 * AI chat streaming (item 19). forwardApiRequest buffers the body, so
 * this route passes the backend SSE stream through untouched instead —
 * the response body is never buffered here, so chunks reach the
 * browser as the backend releases them. The backend streams the
 * model's tokens and emits only guardrail-verified text; when the
 * stream errors, the chat falls back to POST polling.
 */
export async function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guest mode
  // is read-only; only when GUEST_LOGIN_ENABLED=true (checked in
  // isGuestRequest) is the request refused here instead of forwarded.
  if (isGuestRequest(request)) return guestReadOnly();
  const q = new URL(request.url).searchParams.get("q") ?? "";
  try {
    const response = await fetch(
      backendApiUrl(`/api/ai/chat/stream?q=${encodeURIComponent(q)}`),
      {
        headers: {
          cookie: request.headers.get("cookie") ?? "",
          origin: webOrigin(),
          accept: "text/event-stream",
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(150000)]),
      },
    );
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "private, no-store",
        Connection: "keep-alive",
      },
    });
  } catch {
    return Response.json(
      { message: "The account service is unavailable. Please try again." },
      { status: 503 },
    );
  }
}
