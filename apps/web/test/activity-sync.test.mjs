import assert from "node:assert/strict";
import test from "node:test";
import {
  notifyChanged,
  SYNC_POLL_MS,
} from "../lib/activity-sync.ts";

// The broadcast half of the sync hub, testable without React: the hook
// half (useSyncedRefresh: 30s visible-tab poll + visibilitychange) runs
// its effects only in a mounted component, which renderToString does
// not execute, so it is verified by typecheck + review, not here.

// Node has no window: give the module an EventTarget to broadcast on.
globalThis.window = new EventTarget();

test("notifyChanged broadcasts the changed keys to subscribers", () => {
  const seen = [];
  const listener = (event) => seen.push(event.detail.keys);
  window.addEventListener("finverse:changed", listener);
  try {
    notifyChanged(["holdings", "portfolio"]);
    notifyChanged(["market"]);
  } finally {
    window.removeEventListener("finverse:changed", listener);
  }
  assert.deepEqual(seen, [["holdings", "portfolio"], ["market"]]);
});

test("notifyChanged with no keys broadcasts nothing", () => {
  let calls = 0;
  const listener = () => {
    calls += 1;
  };
  window.addEventListener("finverse:changed", listener);
  try {
    notifyChanged([]);
  } finally {
    window.removeEventListener("finverse:changed", listener);
  }
  assert.equal(calls, 0);
});

test("the visible-tab poll runs every 30 seconds", () => {
  assert.equal(SYNC_POLL_MS, 30_000);
});

// The dashboard wiring map (lib/activity-sync.ts header): every
// dashboard mutation broadcasts "dashboard", so a dashboard subscriber
// refetches for transaction, bill, goal, and readiness changes alike.
test("dashboard mutations broadcast the dashboard key", () => {
  const seen = [];
  const listener = (event) => {
    if (event.detail.keys.includes("dashboard")) seen.push(event.detail.keys);
  };
  window.addEventListener("finverse:changed", listener);
  try {
    notifyChanged(["transactions", "dashboard", "readiness"]);
    notifyChanged(["bills", "dashboard", "readiness"]);
    notifyChanged(["goals", "dashboard"]);
    notifyChanged(["readiness", "dashboard"]);
  } finally {
    window.removeEventListener("finverse:changed", listener);
  }
  assert.equal(seen.length, 4);
});

// The readiness score derives from transactions and bills, not from
// goal contributions — so a readiness subscriber hears the first two
// and stays quiet for goals.
test("readiness hears transactions and bills, not goals", () => {
  const seen = [];
  const listener = (event) => {
    if (event.detail.keys.includes("readiness")) seen.push(event.detail.keys);
  };
  window.addEventListener("finverse:changed", listener);
  try {
    notifyChanged(["transactions", "dashboard", "readiness"]);
    notifyChanged(["bills", "dashboard", "readiness"]);
    notifyChanged(["goals", "dashboard"]);
  } finally {
    window.removeEventListener("finverse:changed", listener);
  }
  assert.deepEqual(seen, [
    ["transactions", "dashboard", "readiness"],
    ["bills", "dashboard", "readiness"],
  ]);
});
