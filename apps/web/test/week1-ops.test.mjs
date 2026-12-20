// Week 1 (20 Dec 2026): web and API run as two Render services. The web
// app must accept Render's bare `host:port` for BACKEND_URL, answer a
// liveness check without touching the API, report both commits, and pass
// a request ID through to the API and back to the caller.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("BACKEND_URL may be a bare host:port (Render private service)", async () => {
  const saved = process.env.BACKEND_URL;
  process.env.BACKEND_URL = "finverse-api:10000";
  try {
    const { backendUrl } = await import("../lib/env.ts");
    const url = backendUrl();
    assert.equal(url.protocol, "http:");
    assert.equal(url.host, "finverse-api:10000");
  } finally {
    if (saved === undefined) delete process.env.BACKEND_URL;
    else process.env.BACKEND_URL = saved;
  }
});

test("liveness check never calls the API", async () => {
  const src = read("app/api/health/live/route.ts");
  assert.doesNotMatch(src, /backendApiUrl|fetch\(/);
  const { GET } = await import("../app/api/health/live/route.ts");
  const res = await GET();
  assert.equal(res.status, 200);
  assert.equal((await res.json()).web, "ok");
});

test("version route reports web and API commits", () => {
  const src = read("app/api/version/route.ts");
  assert.match(src, /RENDER_GIT_COMMIT/);
  assert.match(src, /backendApiUrl\("\/api\/version"\)/);
  assert.match(src, /inSync/);
});

test("forwarder sends a request ID and passes the API's back", () => {
  const src = read("lib/api-server.ts");
  assert.match(src, /"X-Request-Id":/);
  assert.match(src, /crypto\.randomUUID\(\)/);
  assert.match(src, /headers\.set\("X-Request-Id", requestId\)/);
});

test("render.yaml runs web and a private API service", () => {
  const yaml = read("../../render.yaml");
  assert.match(yaml, /name: finverse\r?\n/);
  assert.match(yaml, /type: pserv[\s\S]*name: finverse-api/);
  assert.match(yaml, /healthCheckPath: \/api\/health\/live/);
  assert.match(
    yaml,
    /preDeployCommand: "?npm run db:migrate --workspace backend/,
  );
  assert.match(yaml, /property: hostport/);
});
