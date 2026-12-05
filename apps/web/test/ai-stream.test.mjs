import assert from "node:assert/strict";
import test from "node:test";
import { parseChatStreamEvent } from "../lib/ai.ts";

test("parseChatStreamEvent parses model and template chunks", () => {
  assert.deepEqual(
    parseChatStreamEvent(
      JSON.stringify({ type: "chunk", text: "Hello ", source: "model" }),
    ),
    { type: "chunk", text: "Hello ", source: "model" },
  );
  assert.deepEqual(
    parseChatStreamEvent(
      JSON.stringify({ type: "chunk", text: "Summary.", source: "template" }),
    ),
    { type: "chunk", text: "Summary.", source: "template" },
  );
  // No source (older backend) defaults to model, never to template.
  assert.deepEqual(
    parseChatStreamEvent(JSON.stringify({ type: "chunk", text: "Hi" })),
    { type: "chunk", text: "Hi", source: "model" },
  );
});

test("parseChatStreamEvent parses done with citations, fallback, verification, metrics and model", () => {
  const done = parseChatStreamEvent(
    JSON.stringify({
      type: "done",
      citations: [
        {
          text: "You spent ₹8,200 on Food & Dining.",
          source: "getCategorySpending",
          label: "Category spending",
          values: { totalSpent: 8200 },
          fetchedAt: "2026-12-05T00:00:00.000Z",
          verified: true,
        },
        // A malformed citation is dropped, not rendered.
        { text: "broken" },
      ],
      fallback: false,
      fallbackReason: null,
      verification: { status: "verified", checksPassed: 3, checksFailed: 0 },
      metrics: { symbol: "RELIANCE" },
      model: "qwen/qwen-2.5-72b-instruct",
    }),
  );
  assert.equal(done?.type, "done");
  if (done?.type !== "done") return;
  assert.equal(done.citations.length, 1);
  assert.equal(done.citations[0]?.text, "You spent ₹8,200 on Food & Dining.");
  assert.equal(done.fallback, false);
  assert.deepEqual(done.verification, {
    status: "verified",
    checksPassed: 3,
    checksFailed: 0,
  });
  assert.deepEqual(done.metrics, { symbol: "RELIANCE" });
  assert.equal(done.model, "qwen/qwen-2.5-72b-instruct");
});

test("parseChatStreamEvent parses a fallback done with no chunks", () => {
  const done = parseChatStreamEvent(
    JSON.stringify({
      type: "done",
      citations: [],
      fallback: true,
      fallbackReason: "AI is not configured yet.",
      verification: { status: "unavailable", checksPassed: 0, checksFailed: 0 },
      metrics: { getBudgetStatus: { available: true } },
      model: null,
    }),
  );
  assert.equal(done?.type, "done");
  if (done?.type !== "done") return;
  assert.equal(done.fallback, true);
  assert.equal(done.fallbackReason, "AI is not configured yet.");
  assert.deepEqual(done.metrics, { getBudgetStatus: { available: true } });
  assert.equal(done.model, null);
});

test("parseChatStreamEvent parses error events with a default message", () => {
  assert.deepEqual(
    parseChatStreamEvent(
      JSON.stringify({ type: "error", message: "Too fast." }),
    ),
    { type: "error", message: "Too fast." },
  );
  assert.deepEqual(parseChatStreamEvent(JSON.stringify({ type: "error" })), {
    type: "error",
    message: "The AI service is unavailable right now.",
  });
});

test("parseChatStreamEvent returns null for malformed or unknown events", () => {
  assert.equal(parseChatStreamEvent("not json"), null);
  assert.equal(parseChatStreamEvent("[1,2]"), null);
  assert.equal(parseChatStreamEvent(JSON.stringify({ type: "nope" })), null);
  assert.equal(parseChatStreamEvent(JSON.stringify({ type: "chunk" })), null);
  assert.equal(
    parseChatStreamEvent(JSON.stringify({ type: "chunk", text: 42 })),
    null,
  );
});
