// Week 6 (21 Dec 2026): installable app, recurring and import wiring.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const exists = (p) => existsSync(new URL(`../${p}`, import.meta.url));

test("manifest: installable, opens the dashboard, has 192/512/maskable icons", async () => {
  const { default: manifest } = await import("../app/manifest.ts");
  const m = manifest();
  assert.equal(m.display, "standalone");
  assert.equal(m.start_url, "/dashboard");
  const sizes = m.icons.map((i) => `${i.sizes}:${i.purpose}`);
  assert.deepEqual(sizes, ["192x192:any", "512x512:any", "512x512:maskable"]);
  for (const icon of m.icons) assert.ok(exists(`public${icon.src}`), icon.src);
  assert.ok(exists("public/icons/apple-touch-icon.png"));
});

test("service worker caches only the offline page and never data", () => {
  const sw = read("public/sw.js");
  assert.match(
    sw,
    /cache\.addAll\(\[OFFLINE_URL, "\/icons\/icon-192\.png"\]\)/,
  );
  // Only navigations are intercepted; nothing is put into the cache at runtime.
  assert.match(sw, /if \(event\.request\.mode !== "navigate"\) return;/);
  assert.doesNotMatch(sw, /cache\.put|\/api\//);
  assert.ok(exists("public/offline.html"));
  assert.doesNotMatch(read("public/offline.html"), /<script/);
});

test("CSP allows the same-origin worker and manifest", async () => {
  const { buildContentSecurityPolicy } = await import("../lib/csp.ts");
  const policy = buildContentSecurityPolicy("abc", false);
  assert.match(policy, /worker-src 'self'/);
  assert.match(policy, /manifest-src 'self'/);
  assert.match(
    read("next.config.js"),
    /source: "\/sw\.js"[\s\S]*no-cache, no-store, must-revalidate/,
  );
  assert.match(
    read("components/service-worker.tsx"),
    /NODE_ENV !== "production"/,
  );
});

test("recurring and import routes: guests read-only, accounts forwarded", () => {
  const list = read("app/api/recurring/route.ts");
  assert.match(list, /guestJson\(\[\]\)/);
  assert.match(list, /forwardApiRequest\(request, "\/api\/recurring"\)/);
  const one = read("app/api/recurring/[id]/route.ts");
  assert.equal((one.match(/return guestReadOnly\(\);/g) ?? []).length, 2);
  const imp = read("app/api/transactions/import/route.ts");
  assert.match(imp, /return guestReadOnly\(\);/);
  assert.match(imp, /"\/api\/transactions\/import"/);
  const view = read("app/transactions/transactions-view.tsx");
  assert.match(view, /Import CSV/);
  assert.match(view, /<RecurringDialog/);
});
