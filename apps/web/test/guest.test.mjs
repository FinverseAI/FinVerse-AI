import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  "Guest demo is read-only. Create an account or sign in to make changes.";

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

test("Fix 8 (1 Dec 2026): the demo watchlist is 16 NSE large-caps, all priced", () => {
  // The guest watchlist was 4 stocks; Vivek wants ~15–16. The 12
  // new rows are the rest of the 17-stock sample universe
  // (ULTRACEMCO stays universe-only), so every one already has a
  // fixture quote and none can render a zero/blank quote.
  const overview = guest.guestMarketOverview();
  assert.equal(overview.watchlist.length, 16);
  const symbols = overview.watchlist.map((item) => item.symbol);
  assert.equal(new Set(symbols).size, 16);
  for (const item of overview.watchlist) {
    assert.ok(item.quote, `${item.symbol} has a quote`);
    assert.notEqual(item.quote.price, null, `${item.symbol} is priced`);
    assert.notEqual(
      item.quote.changePercent,
      null,
      `${item.symbol} has a day change`,
    );
    assert.notEqual(item.quote.name, null, `${item.symbol} is named`);
  }
  // The original four keep their real notes/alerts; the new rows
  // carry none (note null).
  const bySymbol = new Map(symbols.map((s, i) => [s, overview.watchlist[i]]));
  assert.equal(bySymbol.get("RELIANCE.NS").alertPrice, 1500);
  assert.equal(bySymbol.get("SBIN.NS").alertPrice, 850);
  assert.equal(bySymbol.get("TCS.NS").note, null);
  assert.equal(bySymbol.get("ITC.NS").note, null);
  for (const symbol of [
    "INFY.NS",
    "HDFCBANK.NS",
    "HINDUNILVR.NS",
    "TATAMOTORS.NS",
    "HCLTECH.NS",
    "WIPRO.NS",
    "BAJFINANCE.NS",
    "MARUTI.NS",
    "SUNPHARMA.NS",
    "AXISBANK.NS",
    "KOTAKBANK.NS",
    "LT.NS",
  ]) {
    assert.ok(bySymbol.has(symbol), `watchlist holds ${symbol}`);
    assert.equal(bySymbol.get(symbol).note, null);
  }
});

test("Fix 8 (1 Dec 2026): the watchlist table has no vertical inner scroll", () => {
  // All 16 rows must render with page scroll only — the table
  // wrapper is horizontal-scroll-only (narrow screens), with no
  // max-height and no vertical overflow cap anywhere on it.
  const css = readFileSync(
    new URL("../app/(module-two)/market/market.css", import.meta.url),
    "utf8",
  );
  const block = css.slice(
    css.indexOf(".stock-table-scroll {"),
    css.indexOf("}", css.indexOf(".stock-table-scroll {")),
  );
  assert.match(block, /overflow-x:\s*auto/);
  assert.doesNotMatch(block, /overflow-y/);
  assert.doesNotMatch(block, /max-height/);
});

test("Groww G11 (5 Dec 2026): the three new benchmark indices are priced in the guest demo", () => {
  // The Phase 3 index cards (NIFTY MIDCAP 50, NIFTY NEXT 50, NASDAQ)
  // showed "Quote unavailable" in guest mode: no seed existed for
  // them. The seeds are real 2 Dec 2026 closes (NSE / Reuters-AP),
  // so the cards and their stock pages render a price, a day change
  // and a name in the demo instead of a blank.
  const overview = guest.guestMarketOverview();
  const bySymbol = new Map(
    overview.indices.map((quote) => [quote.symbol, quote]),
  );
  for (const [symbol, price, previousClose] of [
    ["^NSEMDCP50", 17948.3, 18147.6],
    ["^NSMIDCP", 73433.0, 73801.1],
    ["^IXIC", 24689.01, 24800.05],
  ]) {
    const quote = bySymbol.get(symbol);
    assert.ok(quote, `${symbol} is in the guest overview indices`);
    assert.equal(quote.price, price, `${symbol} is priced`);
    assert.equal(quote.previousClose, previousClose);
    assert.notEqual(quote.name, null, `${symbol} is named`);
    assert.notEqual(quote.changePercent, null, `${symbol} has a day change`);
  }
});
