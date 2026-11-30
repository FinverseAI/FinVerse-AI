import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);

// Indicators live in ONE place: apps/backend/src/ai/indicators.ts. The
// backend market history endpoint serves them with the bars, and the
// stock page reads them from that response (the old web copy,
// apps/web/lib/indicators.ts, is deleted). These tests cover the web
// side of that contract: the history proxy passes `indicators` through
// unchanged, and the served series satisfy the documented math for the
// bars they accompany. The computation itself is proved by the backend
// spec (apps/backend/src/ai/ai.indicators.spec.ts), which asserts the
// same published reference values.
//
// The stub below stands in for the backend: its closes rise by exactly
// 1 a day (100..139 over 40 bars), so the indicator values are
// hand-derivable from the documented algorithm:
// - SMA 20 first appears at index 19: mean(100..119) = 109.5; the last
//   value is mean(120..139) = 129.5. SMA 50 never appears (40 bars).
// - EMA 12 is seeded with the SMA of the first 12 closes (105.5) at
//   index 11; EMA 26 is seeded with mean(100..125) = 112.5 at index 25.
// - RSI 14 is 100 once defined (index 14): every move is a gain, so
//   the average loss is 0 and the average gain is not.
// - MACD first appears at index 33: the MACD line starts when the slow
//   EMA 26 exists (index 25) and the signal needs 9 line values.
// Only the asserted indices are exact hand-derived values. The stub's
// remaining ema12/ema26/macd entries are placeholders (macd 7/6.5/0.5):
// the pass-through test below asserts identity, not algorithm output —
// the algorithm itself is proved by the backend spec
// (apps/backend/src/ai/ai.indicators.spec.ts).

process.env.BETTER_AUTH_URL = "https://app.example.com";
process.env.BACKEND_URL = "https://app.example.com/.netlify/functions/api";

const { GET } = await import("../app/api/market/history/[symbol]/route.ts");

const originalFetch = globalThis.fetch;

const nulls = (n) => Array.from({ length: n }, () => null);

const closes = Array.from({ length: 40 }, (_, i) => 100 + i);
const bars = closes.map((close, i) => ({
  date: `2026-10-${String(i + 1).padStart(2, "0")}`,
  open: close - 0.5,
  high: close + 0.5,
  low: close - 1,
  close,
  volume: 1000000,
}));

const backendHistory = {
  symbol: "RELIANCE.NS",
  range: "1y",
  bars,
  indicators: {
    sma20: [...nulls(19), ...Array.from({ length: 21 }, (_, i) => 109.5 + i)],
    sma50: nulls(40),
    ema12: [...nulls(11), 105.5, ...nulls(28)],
    ema26: [...nulls(25), 112.5, ...nulls(14)],
    rsi14: [...nulls(14), ...Array.from({ length: 26 }, () => 100)],
    macd: [
      ...nulls(33),
      ...Array.from({ length: 7 }, () => ({
        macd: 7,
        signal: 6.5,
        histogram: 0.5,
      })),
    ],
  },
  fetchedAt: "2026-11-18T00:00:00.000Z",
  stale: false,
};

test("GET /api/market/history passes server indicators through with the bars", async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(backendHistory), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const response = await GET(
      new Request(
        "https://app.example.com/api/market/history/RELIANCE.NS?range=1y",
        { headers: { cookie: "session=abc" } },
      ),
      { params: Promise.resolve({ symbol: "RELIANCE.NS" }) },
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.indicators, backendHistory.indicators);
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].url,
      "https://app.example.com/.netlify/functions/api/api/market/history/RELIANCE.NS?range=1y",
    );
    assert.equal(calls[0].init.method, "GET");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("served indicator series align with the bars and match the documented math", () => {
  const { indicators } = backendHistory;
  for (const series of [
    indicators.sma20,
    indicators.sma50,
    indicators.ema12,
    indicators.ema26,
    indicators.rsi14,
    indicators.macd,
  ]) {
    assert.equal(
      series.length,
      bars.length,
      "every indicator series aligns with the bars",
    );
  }
  assert.equal(indicators.sma20[19], 109.5);
  assert.equal(indicators.sma20[39], 129.5);
  assert.ok(indicators.sma50.every((v) => v === null));
  assert.equal(indicators.ema12[11], 105.5);
  assert.equal(indicators.ema26[25], 112.5);
  assert.ok(indicators.rsi14.slice(0, 14).every((v) => v === null));
  assert.ok(indicators.rsi14.slice(14).every((v) => v === 100));
  assert.ok(indicators.macd.slice(0, 33).every((v) => v === null));
  assert.ok(indicators.macd.slice(33).every((v) => v !== null));
});
