import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("P3 CSP: proxy sets a per-request nonce policy on request and response", () => {
  const proxy = read("proxy.ts");
  assert.match(proxy, /export function proxy\(/);
  assert.match(proxy, /requestHeaders\.set\("x-nonce", nonce\)/);
  assert.match(
    proxy,
    /requestHeaders\.set\("Content-Security-Policy", policy\)/,
  );
  assert.match(
    proxy,
    /response\.headers\.set\("Content-Security-Policy", policy\)/,
  );
  assert.match(proxy, /_next\/static\|_next\/image/);
});

test("P3 CSP: scripts need the nonce; unsafe-inline never allowed", () => {
  const csp = read("lib/csp.ts");
  assert.match(csp, /`'nonce-\$\{nonce\}'`/);
  assert.match(csp, /"'strict-dynamic'"/);
  assert.match(csp, /https:\/\/sdk\.cashfree\.com/);
  assert.match(csp, /isDev \? \["'unsafe-eval'"\]/, "unsafe-eval is dev-only");
  assert.doesNotMatch(csp, /'unsafe-inline'/);
  for (const directive of [
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ]) {
    assert.ok(csp.includes(directive), `${directive} kept`);
  }
  assert.match(csp, /crypto\.randomUUID\(\)/);
});

test("P3 CSP: the theme bootstrap carries the nonce; no second static policy", () => {
  const layout = read("app/layout.tsx");
  assert.match(layout, /\(await headers\(\)\)\.get\("x-nonce"\)/);
  assert.match(layout, /<ThemeInitScript nonce=\{nonce\} \/>/);
  assert.match(layout, /<script\s+nonce=\{nonce\}/);
  const config = read("next.config.js");
  assert.doesNotMatch(config, /key: "Content-Security-Policy"/);
  assert.match(config, /X-Frame-Options/);
});
