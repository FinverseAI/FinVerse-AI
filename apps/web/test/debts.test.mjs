import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);

process.env.BETTER_AUTH_URL = "https://app.example.com";
process.env.BACKEND_URL = "http://localhost:3001";

const { guestDebts, guestDebtSummary } = await import("../lib/guest-debts.ts");
const { parseDebtSummaryResponse, parseDebtsResponse } =
  await import("../lib/debts.ts");
const { GET: debtsGet, POST: debtsPost } =
  await import("../app/api/debts/route.ts");
const { GET: summaryGet } = await import("../app/api/debts/summary/route.ts");
const { PUT: debtPut, DELETE: debtDelete } =
  await import("../app/api/debts/[id]/route.ts");
const { POST: debtPaymentPost } =
  await import("../app/api/debts/[id]/payments/route.ts");

const GUEST_COOKIE = "finverse-guest=guest-demo";
const READ_ONLY_MESSAGE =
  "Guest demo is read-only. Sign in with Google to make changes.";

function getRequest(path, cookie) {
  return new Request(`https://app.example.com${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

function mutationRequest(path, cookie) {
  return new Request(`https://app.example.com${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify({}),
  });
}

function putRequest(path, cookie) {
  return new Request(`https://app.example.com${path}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify({}),
  });
}

function deleteRequest(path, cookie) {
  return new Request(`https://app.example.com${path}`, {
    method: "DELETE",
    headers: cookie ? { cookie } : {},
  });
}

function setGate(on) {
  if (on) process.env.GUEST_LOGIN_ENABLED = "true";
  else delete process.env.GUEST_LOGIN_ENABLED;
}

function params(id) {
  return { params: Promise.resolve({ id }) };
}

test("guestDebts serves four plausible Indian sample debts", () => {
  const debts = guestDebts();
  assert.equal(debts.length, 4);
  assert.deepEqual(
    debts.map((debt) => debt.name),
    ["Home loan", "Car loan", "Credit card", "Personal loan"],
  );
  for (const debt of debts) {
    assert.equal(typeof debt.id, "string");
    assert.ok(debt.id.startsWith("guest-debt-"));
    assert.equal(typeof debt.name, "string");
    assert.equal(typeof debt.lender, "string");
    assert.ok(debt.totalAmount > 0);
    assert.ok(debt.remainingAmount >= 0);
    assert.ok(debt.remainingAmount <= debt.totalAmount);
    assert.ok(["active", "paidOff"].includes(debt.status));
  }
  // Exactly one cleared debt, owing nothing.
  const paidOff = debts.filter((debt) => debt.status === "paidOff");
  assert.equal(paidOff.length, 1);
  assert.equal(paidOff[0].name, "Personal loan");
  assert.equal(paidOff[0].remainingAmount, 0);
  // The card and the home loan carry rates; the card has no EMI.
  const card = debts.find((debt) => debt.name === "Credit card");
  assert.equal(card.interestRateApr, 42);
  assert.equal(card.emiAmount, 0);
  assert.equal(card.dueDay, 18);
});

test("guestDebtSummary matches the fixtures with the backend formula", () => {
  const summary = guestDebtSummary();
  assert.deepEqual(summary, {
    totalRemaining: 3820000 + 410000 + 62000,
    totalOriginal: 4500000 + 850000 + 125000,
    totalMonthlyEmi: 42500 + 16800 + 0,
    payoffProgress: 1 - 4292000 / 5475000,
    activeCount: 3,
    paidOffCount: 1,
  });
});

test("guest fixtures parse through the shared debts parsers", () => {
  const parsed = parseDebtsResponse(guestDebts());
  assert.equal(parsed?.length, 4);
  assert.equal(parsed?.[0].name, "Home loan");
  const summary = parseDebtSummaryResponse(guestDebtSummary());
  assert.equal(summary?.totalRemaining, 4292000);
  assert.equal(summary?.totalMonthlyEmi, 59300);
  // The backend serves progress as a 0–1 fraction; the card reads it
  // as a percent.
  assert.ok(Math.abs(summary.payoffProgress - 21.6) < 0.1);
});

test("GET /api/debts returns the guest fixtures in guest mode", async () => {
  setGate(true);
  const response = await debtsGet(getRequest("/api/debts", GUEST_COOKIE));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.length, 4);
  assert.equal(body[0].name, "Home loan");
  setGate(false);
});

test("GET /api/debts/summary returns the guest summary in guest mode", async () => {
  setGate(true);
  const response = await summaryGet(
    getRequest("/api/debts/summary", GUEST_COOKIE),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), guestDebtSummary());
  setGate(false);
});

test("debt mutations return the 403 read-only response in guest mode", async () => {
  setGate(true);
  for (const response of [
    await debtsPost(mutationRequest("/api/debts", GUEST_COOKIE)),
    await debtPut(
      putRequest("/api/debts/debt-1", GUEST_COOKIE),
      params("debt-1"),
    ),
    await debtDelete(
      deleteRequest("/api/debts/debt-1", GUEST_COOKIE),
      params("debt-1"),
    ),
    await debtPaymentPost(
      mutationRequest("/api/debts/debt-1/payments", GUEST_COOKIE),
      params("debt-1"),
    ),
  ]) {
    assert.equal(response.status, 403);
    assert.equal((await response.json()).message, READ_ONLY_MESSAGE);
  }
  setGate(false);
});

test("POST /api/debts without a guest cookie does not take the guest read-only path", async () => {
  // No network is involved: without an Origin header the forwarder
  // refuses before any backend fetch, so this proves the 403 above
  // came from the guest check, not the forwarder.
  setGate(true);
  const response = await debtsPost(mutationRequest("/api/debts"));
  assert.equal(response.status, 403);
  assert.equal(
    (await response.json()).message,
    "This request must originate from FinVerse.",
  );
  setGate(false);
});
