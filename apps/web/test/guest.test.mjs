import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);

process.env.BETTER_AUTH_URL = "https://app.example.com";
process.env.BACKEND_URL = "http://localhost:3001";

const guest = await import("../lib/guest.ts");
const { POST: guestLoginPost } = await import("../app/api/auth/guest/route.ts");
const { POST: transactionsPost } =
  await import("../app/api/transactions/route.ts");
const { POST: billsPost } = await import("../app/api/bills/route.ts");
const { POST: contributionsPost } =
  await import("../app/api/goals/[id]/contributions/route.ts");
const { __setStubSession } = await import("../auth/server.ts");

const GUEST_COOKIE = "finverse-guest=guest-demo";
const READ_ONLY_MESSAGE =
  "Guest demo is read-only. Sign in with Google to make changes.";

function postRequest(path, cookie) {
  return new Request(`https://app.example.com${path}`, {
    method: "POST",
    headers: cookie ? { cookie } : {},
  });
}

function setGate(on) {
  if (on) process.env.GUEST_LOGIN_ENABLED = "true";
  else delete process.env.GUEST_LOGIN_ENABLED;
}

test("isGuestLoginEnabled is off unless GUEST_LOGIN_ENABLED is exactly 'true'", () => {
  setGate(false);
  assert.equal(guest.isGuestLoginEnabled(), false);
  process.env.GUEST_LOGIN_ENABLED = "1";
  assert.equal(guest.isGuestLoginEnabled(), false);
  setGate(true);
  assert.equal(guest.isGuestLoginEnabled(), true);
  setGate(false);
});

test("isGuestRequest needs the gate on and the exact guest cookie", () => {
  setGate(true);
  assert.equal(
    guest.isGuestRequest(postRequest("/api/transactions", GUEST_COOKIE)),
    true,
  );
  assert.equal(guest.isGuestRequest(postRequest("/api/transactions")), false);
  assert.equal(
    guest.isGuestRequest(
      postRequest("/api/transactions", "finverse-guest=someone-else"),
    ),
    false,
  );
  setGate(false);
  assert.equal(
    guest.isGuestRequest(postRequest("/api/transactions", GUEST_COOKIE)),
    false,
  );
});

test("guestReadOnly refuses with 403 and the read-only message", async () => {
  const response = guest.guestReadOnly();
  assert.equal(response.status, 403);
  assert.equal((await response.json()).message, READ_ONLY_MESSAGE);
});

test("POST /api/auth/guest returns 403 with the gate off and mints no session", async () => {
  setGate(false);
  const response = await guestLoginPost(postRequest("/api/auth/guest"));
  assert.equal(response.status, 403);
  assert.match((await response.json()).message, /not enabled/);
  assert.equal(await guest.getGuestSession(), null);
});

test("POST /api/auth/guest returns 403 when a real session already exists", async () => {
  setGate(true);
  __setStubSession({ user: { name: "Real User", email: "real@example.com" } });
  try {
    const response = await guestLoginPost(postRequest("/api/auth/guest"));
    assert.equal(response.status, 403);
    assert.match((await response.json()).message, /already signed in/);
    assert.equal(await guest.getGuestSession(), null);
  } finally {
    __setStubSession(null);
  }
});

test("POST /api/auth/guest sets the guest cookie when the gate is on and no real session exists", async () => {
  setGate(true);
  __setStubSession(null);
  const response = await guestLoginPost(postRequest("/api/auth/guest"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(await guest.getGuestSession(), guest.GUEST_USER);
  await guest.clearGuestCookie();
  assert.equal(await guest.getGuestSession(), null);
  setGate(false);
});

test("POST /api/transactions returns the 403 read-only response in guest mode", async () => {
  setGate(true);
  const response = await transactionsPost(
    postRequest("/api/transactions", GUEST_COOKIE),
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).message, READ_ONLY_MESSAGE);
  setGate(false);
});

test("POST /api/bills returns the 403 read-only response in guest mode", async () => {
  setGate(true);
  const response = await billsPost(postRequest("/api/bills", GUEST_COOKIE));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).message, READ_ONLY_MESSAGE);
  setGate(false);
});

test("POST /api/goals/:id/contributions returns the 403 read-only response in guest mode", async () => {
  setGate(true);
  const response = await contributionsPost(
    postRequest("/api/goals/goal-1/contributions", GUEST_COOKIE),
    { params: Promise.resolve({ id: "goal-1" }) },
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).message, READ_ONLY_MESSAGE);
  setGate(false);
});

test("POST /api/transactions without a guest cookie does not take the guest read-only path", async () => {
  // No network is involved: without an Origin header the forwarder
  // refuses before any backend fetch, so this proves the 403 above
  // came from the guest check, not the forwarder.
  setGate(true);
  const response = await transactionsPost(postRequest("/api/transactions"));
  assert.equal(response.status, 403);
  assert.equal(
    (await response.json()).message,
    "This request must originate from FinVerse.",
  );
  setGate(false);
});

test("guestAuthPreview uses the same netWorth derivation as the dashboard (L2, Phase 6 definition)", async () => {
  const { netWorth } = await import("../lib/profile.ts");
  const preview = guest.guestAuthPreview();
  const profile = guest.guestProfileResponse().profile;
  const summary = guest.guestPortfolioSummary();
  // The shared derivation: cash + holdings at CURRENT value − debt.
  // ₹1,50,000 + ₹1,39,194.50 − ₹0 = ₹2,89,194.50 — the old
  // cost-basis figure (₹2,79,700) understated it by the +₹9,494.50
  // unrealised gain.
  assert.equal(preview.netWorth, netWorth(profile, summary.totals.totalValue));
  assert.equal(preview.netWorth, 289194.5);
  assert.equal(preview.cash, 150000);
  // The invested figure is the holdings' CURRENT value, not the
  // ₹1,29,700 cost total.
  assert.equal(preview.invested, summary.totals.totalValue);
  assert.equal(preview.invested, 139194.5);
  assert.equal(preview.holdingsCount, summary.holdings.length);
  assert.equal(preview.holdingsCount, 4);
  assert.equal(preview.cash + preview.invested, preview.netWorth);
});
