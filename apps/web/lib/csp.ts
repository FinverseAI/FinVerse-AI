/**
 * The Content-Security-Policy for every HTML response (P3, Dec 2026).
 *
 * Scripts: only those carrying this request's nonce run. Next.js adds
 * the nonce to its own runtime, page bundles and inline flight data
 * (it reads it back from this header while rendering), and the root
 * layout adds it to the theme bootstrap. 'strict-dynamic' lets a
 * trusted script load further scripts — that is how the Cashfree
 * checkout SDK gets in, injected by our own bundle on demand. The
 * Cashfree host stays listed for browsers without 'strict-dynamic'.
 *
 * Styles are not nonce-restricted: the landing page drives its 3D
 * motion through inline style custom properties, which a nonce cannot
 * cover. The risk CSP is mainly for — injected script — is closed.
 */
export const CASHFREE_SDK_ORIGIN = "https://sdk.cashfree.com";

export function buildContentSecurityPolicy(
  nonce: string,
  isDev: boolean,
): string {
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    CASHFREE_SDK_ORIGIN,
    // React uses eval for richer error stacks in development only.
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(" ");
  return [
    `script-src ${scriptSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    // Week 6: the service worker and manifest. Needed explicitly because
    // with 'strict-dynamic' browsers ignore 'self' in script-src, which
    // is what workers fall back to.
    "worker-src 'self'",
    "manifest-src 'self'",
  ].join("; ");
}

/** A fresh, unguessable nonce for one request. */
export function createNonce(): string {
  return btoa(crypto.randomUUID());
}
