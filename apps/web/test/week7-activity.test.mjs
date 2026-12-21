import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);
const { AUDIT_EVENT_TYPES, summarizeUserAgent, recordAuthEvent } =
  await import("../auth/audit.ts");

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("web and backend record the same activity types, and the database allows exactly those", () => {
  const backend = read("../../backend/src/privacy/audit.ts");
  const backendTypes = [
    ...backend
      .slice(backend.indexOf("AUDIT_EVENT_TYPES"), backend.indexOf("as const"))
      .matchAll(/'([a-z_]+)'/g),
  ].map((m) => m[1]);
  assert.deepEqual(backendTypes, [...AUDIT_EVENT_TYPES]);
  const migration = read(
    "../../backend/prisma/migrations/20261221180000_add_audit_events/migration.sql",
  );
  for (const type of AUDIT_EVENT_TYPES)
    assert.match(migration, new RegExp(`'${type}'`));
});

test("device summaries name the browser and system, never the raw agent", () => {
  assert.equal(
    summarizeUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0 Safari/537.36",
    ),
    "Chrome on Windows",
  );
  assert.equal(
    summarizeUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    ),
    "Safari on iPhone",
  );
  assert.equal(
    summarizeUserAgent(
      "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/156.0 Mobile Safari/537.36 EdgA/1 Edg/156",
    ),
    "Edge on Android",
  );
  assert.equal(summarizeUserAgent(null), null);
  assert.equal(summarizeUserAgent("curl/8.0"), null);
});

test("a failed activity write never breaks a sign-in", async () => {
  const store = {
    auditEvent: {
      create: async () => {
        throw new Error("db down");
      },
    },
  };
  await assert.doesNotReject(
    recordAuthEvent(store, "u1", "sign_in", "Chrome on Windows"),
  );
});

test("auth hooks record sign-ins, password and 2FA changes; settings shows the log", () => {
  const server = read("../auth/server.ts");
  for (const type of [
    "account_created",
    "sign_in",
    "password_changed",
    "password_reset",
    "two_factor_enabled",
    "two_factor_disabled",
  ])
    assert.match(server, new RegExp(`"${type}"`));
  assert.match(server, /session:\s*\{\s*create:/);
  const route = read("../app/api/account/activity/route.ts");
  assert.match(route, /guestJson\(\[\]\)/);
  assert.match(route, /\/api\/account\/activity/);
  const settings = read("../app/(module-one)/settings/settings-form.tsx");
  assert.match(settings, /<ActivitySection \/>/);
  assert.doesNotMatch(
    read("../app/(module-one)/settings/activity-section.tsx"),
    /ipAddress/,
  );
});
