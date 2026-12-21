/**
 * Security headers on every response (P0 audit, 14 Dec 2026).
 *
 * The Content-Security-Policy is not set here: it carries a fresh
 * nonce per request, so proxy.ts builds it (see lib/csp.ts). A static
 * copy here would be a second policy the browser also enforces.
 */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(self)",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Week 6: the service worker is always re-checked, never served
      // stale from the HTTP cache.
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/auth/signup",
        destination: "/auth/sign-up",
        permanent: true,
      },
      {
        source: "/auth/register",
        destination: "/auth/sign-up",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
