import assert from "node:assert/strict";
import test from "node:test";
import {
  isDemoPaymentId,
  MOCK_METHODS,
  parseMockPaymentsFlag,
} from "../lib/mock-payments.ts";

test("mock payments flag is off unless exactly true", () => {
  assert.equal(parseMockPaymentsFlag(undefined), false);
  assert.equal(parseMockPaymentsFlag(null), false);
  assert.equal(parseMockPaymentsFlag(""), false);
  assert.equal(parseMockPaymentsFlag("false"), false);
  assert.equal(parseMockPaymentsFlag("1"), false);
  assert.equal(parseMockPaymentsFlag("yes"), false);
  assert.equal(parseMockPaymentsFlag("true"), true);
  assert.equal(parseMockPaymentsFlag(" TRUE "), true);
});

test("demo ids are recognised by their demo_ prefix only", () => {
  assert.equal(isDemoPaymentId("demo_abc123"), true);
  assert.equal(isDemoPaymentId("demo_sub_abc123"), true);
  assert.equal(isDemoPaymentId("fv_abc123"), false);
  assert.equal(isDemoPaymentId(""), false);
  assert.equal(isDemoPaymentId(null), false);
  assert.equal(isDemoPaymentId(undefined), false);
});

test("mock checkout offers UPI, Card and NetBanking tabs", () => {
  assert.deepEqual(
    MOCK_METHODS.map((method) => method.id),
    ["UPI", "CARD", "NETBANKING"],
  );
});
