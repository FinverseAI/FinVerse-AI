import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);

const { PRO_FEATURES, canUseProFeature } = await import("../lib/pro.ts");

// Cashfree Phase B — Pro gating (decided by Vivek, 5 Dec 2026):
// Pro is ₹99/month and includes AI explain & chat, advanced market
// features, and PDF export. The price lives in the Cashfree Plan,
// never in this code; these tests pin only the gate decision and the
// feature list.
test("Pro includes AI explain & chat, advanced market features, PDF export", () => {
  assert.deepEqual(PRO_FEATURES, [
    "AI explain & chat",
    "Advanced market features",
    "PDF export",
  ]);
});

test("guests never hit the Pro gate (the demo shows everything)", () => {
  assert.equal(
    canUseProFeature({ guest: true, proConfigured: true, isPro: false }),
    true,
  );
});

test("until a Pro plan is configured, Pro features stay open to everyone", () => {
  assert.equal(
    canUseProFeature({ guest: false, proConfigured: false, isPro: false }),
    true,
  );
});

test("a Pro subscriber may use Pro features", () => {
  assert.equal(
    canUseProFeature({ guest: false, proConfigured: true, isPro: true }),
    true,
  );
});

test("a signed-in free user is refused when Pro is configured", () => {
  assert.equal(
    canUseProFeature({ guest: false, proConfigured: true, isPro: false }),
    false,
  );
});

test("an unloaded status fails open — a transient error never locks anyone out", () => {
  assert.equal(
    canUseProFeature({ guest: false, proConfigured: true, isPro: null }),
    true,
  );
});
