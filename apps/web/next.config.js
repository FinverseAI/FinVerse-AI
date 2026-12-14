/**
 * Security headers on every response (P0 audit, 14 Dec 2026).
 *
 * The Content-Security-Policy is deliberately narrow: it blocks
 * framing (clickjacking), plugins and <base> hijacking. It does not
 * restrict scripts yet, because the theme bootstrap in layout.tsx and
 * Next's own runtime are inline scripts; a script-src policy needs
 * per-request nonces and is a separate change.
 */
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  },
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
    return [{ source: "/:path*", headers: securityHeaders }];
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
