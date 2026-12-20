// Week 1 (20 Dec 2026): web error tracking must stay off without
// SENTRY_DSN and must never send personal or financial data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("scrubEvent removes personal data and keeps the request ID", async () => {
  const { scrubEvent } = await import("../lib/sentry-scrub.ts");
  const out = scrubEvent({
    user: { id: "u1", email: "a@example.com" },
    server_name: "host",
    request: {
      url: "https://example.com/goals?name=Laptop",
      query_string: "name=Laptop",
      cookies: { session: "secret" },
      data: '{"amount":40000}',
      headers: { cookie: "s", "x-request-id": "abc12345", "user-agent": "t" },
    },
  });
  assert.equal(out.user, undefined);
  assert.equal(out.server_name, undefined);
  assert.equal(out.request.cookies, undefined);
  assert.equal(out.request.data, undefined);
  assert.equal(out.request.query_string, undefined);
  assert.equal(out.request.url, "https://example.com/goals");
  assert.deepEqual(out.request.headers, {
    "x-request-id": "abc12345",
    "user-agent": "t",
  });
});

test("Sentry loads only on Node with a DSN, and collects no personal data", () => {
  const inst = read("instrumentation.ts");
  assert.match(inst, /NEXT_RUNTIME === "nodejs" && process\.env\.SENTRY_DSN/);
  assert.match(inst, /!process\.env\.SENTRY_DSN\) return/);
  const init = read("sentry.server.ts");
  for (const off of [
    "userInfo: false",
    "cookies: false",
    "httpBodies: []",
    "urlQueryParams: false",
    "stackFrameVariables: false",
    "genAI: { inputs: false, outputs: false }",
  ]) {
    assert.ok(init.includes(off), off);
  }
  assert.match(init, /beforeSend: scrubEvent/);
  assert.match(init, /tracesSampleRate: 0/);
});
