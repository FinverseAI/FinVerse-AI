import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestJson,
  guestReadOnly,
  isGuestRequest,
} from "../../../../lib/guest";

/**
 * Categorisation-rules endpoint — the backend rules store is live
 * (Prisma CategorisationRule; GET/POST/PUT/DELETE under
 * /api/transactions/rules). The frontend speaks `CategoryRule`
 * (`merchant`), the backend speaks `merchantPattern`, so this route
 * translates both ways: the Rules page treats an array body as the
 * server list and falls back to localStorage rules only when the
 * server cannot be reached.
 *
 * Guest demo stays on device-local rules: the demo is read-only, so
 * a guest GET answers `{ supported: false }` (a non-array body, which
 * the Rules page reads as "no server rules") instead of forwarding.
 */

type ServerRule = {
  id: string;
  merchantPattern: string;
  category: string;
  createdAt: string;
};

function toClientRule(rule: ServerRule) {
  return {
    id: rule.id,
    merchant: rule.merchantPattern,
    category: rule.category,
    createdAt: rule.createdAt,
  };
}

function isServerRule(value: unknown): value is ServerRule {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as ServerRule).merchantPattern === "string"
  );
}

/** Translates a forwarded backend response into the frontend shape. */
async function toClientResponse(response: Response): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store" };
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return response;
  }
  if (Array.isArray(data)) {
    return Response.json(
      data.map((rule) => (isServerRule(rule) ? toClientRule(rule) : rule)),
      { status: response.status, headers },
    );
  }
  if (isServerRule(data)) {
    return Response.json(toClientRule(data), {
      status: response.status,
      headers,
    });
  }
  return Response.json(data, { status: response.status, headers });
}

function toServerRule(rule: unknown) {
  const body =
    rule && typeof rule === "object" && !Array.isArray(rule)
      ? (rule as Record<string, unknown>)
      : {};
  // The drawer and the Rules page send `merchant`; accept the
  // backend's own `merchantPattern` too so either shape forwards.
  const merchantPattern =
    typeof body.merchantPattern === "string"
      ? body.merchantPattern
      : typeof body.merchant === "string"
        ? body.merchant
        : "";
  return {
    merchantPattern,
    category: typeof body.category === "string" ? body.category : "",
  };
}

/**
 * Forwards a mutation with the body translated to the backend shape.
 * The forwarder only reads origin, content-type, cookie and the
 * idempotency key off the request, so the rebuilt request carries
 * exactly those headers — no stale content-length from the original.
 */
async function forwardTranslated(request: Request, single: boolean) {
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    // No JSON body — forward null, which the backend rejects as a
    // bad request instead of crashing on an unreadable stream.
  }
  const translated = single
    ? toServerRule(body)
    : Array.isArray(body)
      ? body.map(toServerRule)
      : body;
  const headers = new Headers({
    "Content-Type": "application/json",
    cookie: request.headers.get("cookie") ?? "",
  });
  const origin = request.headers.get("origin");
  if (origin) headers.set("Origin", origin);
  const idempotencyKey = request.headers.get("x-idempotency-key");
  if (idempotencyKey) headers.set("X-Idempotency-Key", idempotencyKey);
  const forwarded = new Request(request.url, {
    method: request.method,
    headers,
    body: JSON.stringify(translated),
  });
  return toClientResponse(
    await forwardApiRequest(forwarded, "/api/transactions/rules"),
  );
}

export async function GET(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  if (isGuestRequest(request)) return guestJson({ supported: false });
  return toClientResponse(
    await forwardApiRequest(request, "/api/transactions/rules"),
  );
}

export async function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guest mode
  // is read-only; only when GUEST_LOGIN_ENABLED=true (checked in
  // isGuestRequest) is the request refused here instead of forwarded.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardTranslated(request, true);
}

export async function PUT(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guest mode
  // is read-only; only when GUEST_LOGIN_ENABLED=true (checked in
  // isGuestRequest) is the request refused here instead of forwarded.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardTranslated(request, false);
}
