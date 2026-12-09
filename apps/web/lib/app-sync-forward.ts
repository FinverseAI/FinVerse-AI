import "server-only";
import { backendApiUrl } from "./env";

// Dedicated forwarder for the app-sync endpoints (POST /api/app/sync,
// POST /api/app/devices, DELETE /api/app/devices/:deviceId). It must
// NOT use forwardApiRequest: that forwarder requires the web Origin
// on mutations and forwards the browser's session cookie, while a
// phone sync carries neither — it authenticates with X-Device-Id +
// X-Device-Secret headers instead (DeviceGuard on the backend).
// So this forwarder passes exactly those headers through, forwards
// no cookie at all, and performs no origin check.
//
// Body cap is 1 MB, not the generic 64 KB in readRequestBody: a
// first sync can legitimately carry hundreds of transactions.

const MAX_SYNC_JSON_BYTES = 1024 * 1024;

const GENERIC_5XX_MESSAGE =
  "Something went wrong on our side. Please try again.";

class SyncBodyError extends Error {}

async function readSyncBody(request: Request): Promise<string> {
  if (Number(request.headers.get("content-length")) > MAX_SYNC_JSON_BYTES) {
    throw new SyncBodyError(
      "This request is too large. Send at most 1 MB of JSON.",
    );
  }
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_SYNC_JSON_BYTES) {
        await reader.cancel();
        throw new SyncBodyError(
          "This request is too large. Send at most 1 MB of JSON.",
        );
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function sanitizeBackendMessage(message: string): string | null {
  const clean = [...message]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join("")
    .trim()
    .slice(0, 500);
  return clean ? clean : null;
}

function passthroughHeaders(response: Response): Headers {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Content-Type": "application/json",
  });
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) headers.set("Retry-After", retryAfter);
  return headers;
}

export async function forwardAppSyncRequest(
  request: Request,
  path: string,
  timeoutMs = 15000,
) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Content-Type": "application/json",
  });
  const mutating = request.method !== "GET";
  if (
    mutating &&
    request.method !== "DELETE" &&
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
      "application/json"
  ) {
    return Response.json(
      { message: "Send the record as JSON." },
      { status: 415, headers },
    );
  }
  try {
    const backendHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    // Device-token auth — passed through verbatim, never a cookie.
    for (const name of [
      "x-device-id",
      "x-device-secret",
      "x-idempotency-key",
    ]) {
      const value = request.headers.get(name);
      if (value) backendHeaders[name] = value;
    }
    // The registration rate limit keys on the phone's address, so
    // the incoming forwarded-for is passed through; without it the
    // backend would see only the web server's own address.
    const forwardedFor = request.headers.get("x-forwarded-for");
    if (forwardedFor) backendHeaders["x-forwarded-for"] = forwardedFor;
    const response = await fetch(backendApiUrl(path), {
      method: request.method,
      headers: backendHeaders,
      body:
        mutating && request.method !== "DELETE"
          ? await readSyncBody(request)
          : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]),
    });
    if (response.status >= 500) {
      // Pass the backend's own status and message through (B51), so
      // a database 500 stays distinguishable. Only an unparseable
      // body (or one with no usable message) falls back to a generic
      // 503.
      const body = await response.text();
      let message: string | null = null;
      try {
        const data = JSON.parse(body);
        if (typeof data?.message === "string") {
          message = sanitizeBackendMessage(data.message);
        }
      } catch {
        message = null;
      }
      if (message === null) {
        return Response.json(
          { message: GENERIC_5XX_MESSAGE },
          { status: 503, headers: passthroughHeaders(response) },
        );
      }
      return Response.json(
        { message },
        { status: response.status, headers: passthroughHeaders(response) },
      );
    }
    if (response.status === 204 || response.status === 304) {
      return new Response(null, {
        status: response.status,
        headers: passthroughHeaders(response),
      });
    }
    // 200/201/400/401/409/429 bodies pass through verbatim — the
    // phone parses code/serverRevision/applied from them.
    return new Response(await response.text(), {
      status: response.status,
      headers: passthroughHeaders(response),
    });
  } catch (error) {
    if (error instanceof SyncBodyError) {
      return Response.json(
        { message: error.message },
        { status: 413, headers },
      );
    }
    return Response.json(
      { message: "The account service is unavailable. Please try again." },
      { status: 503, headers },
    );
  }
}
