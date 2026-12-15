import { NextResponse, type NextRequest } from "next/server";
import { buildContentSecurityPolicy, createNonce } from "./lib/csp";

/**
 * Per-request CSP nonce (Next 16 Proxy — the file convention that
 * replaced middleware). Next.js reads the nonce back out of the
 * request's Content-Security-Policy header while rendering and stamps
 * it on its own scripts; the root layout reads x-nonce for the theme
 * bootstrap. The same policy goes on the response for the browser.
 */
export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const policy = buildContentSecurityPolicy(
    nonce,
    process.env.NODE_ENV === "development",
  );

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: [
    {
      // Everything except build assets, image optimisation and the
      // favicon, which carry no HTML; link prefetches return a flight
      // payload, not a document, so they skip the work too.
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
