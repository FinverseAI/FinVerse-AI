// The regime classifier + guest forwarder stay (backend endpoint
// unchanged); only the Market regime section UI was removed from
// /market on 9 Dec 2026, so there are no panel render tests here.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";

await register("./tsx-loader.mjs", import.meta.url);

const { classifyRegime, isMarketRegimeResponse, REGIME_METHOD } =
  await import("../lib/market-regime.ts");

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

/** Deterministic daily closes: constant drift plus a repeating noise pattern. */
function closes(count, start, dailyReturn, noise = []) {
  const out = [];
  let price = start;
  for (let i = 0; i < count; i++) {
    out.push(price);
    const extra = noise.length ? noise[i % noise.length] : 0;
    price *= 1 + dailyReturn + extra;
  }
  return out;
}

function bullResponse() {
  return {
    symbol: "^NSEI",
    source: "Yahoo Finance",
    ...classifyRegime(closes(250, 20000, 0.001), "2026-12-04"),
  };
}

test("classifyRegime reads bull / bear / sideways / high-vol", () => {
  const bull = classifyRegime(closes(250, 20000, 0.001), "2026-12-04");
  assert.equal(bull.available, true);
  assert.equal(bull.regime, "bull");
  assert.equal(bull.asOf, "2026-12-04");
  assert.equal(bull.method, REGIME_METHOD);

  const bear = classifyRegime(closes(250, 26000, -0.001));
  assert.equal(bear.regime, "bear");

  const flat = classifyRegime(closes(250, 24000, 0));
  assert.equal(flat.regime, "sideways");

  const calm = closes(230, 20000, 0.001);
  const choppy = closes(20, calm[calm.length - 1], 0, [0.05, -0.05]);
  const highVol = classifyRegime([...calm, ...choppy.slice(1)]);
  assert.equal(highVol.regime, "high-vol");
  assert.ok(highVol.volatilityAnnualisedPct >= 25);
});

test("classifyRegime is unavailable with too few closes, never a guess", () => {
  const few = classifyRegime(closes(100, 24000, 0.001));
  assert.equal(few.available, false);
  assert.equal(few.regime, null);
  assert.match(few.reason, /at least 200 daily closes/);
  assert.equal(classifyRegime([]).available, false);
});

test("classifyRegime matches the backend formula text", () => {
  assert.match(REGIME_METHOD, /50-day SMA vs 200-day SMA/);
  assert.match(REGIME_METHOD, /25%/);
  assert.match(REGIME_METHOD, /at least 200 daily closes/);
});

test("isMarketRegimeResponse accepts the backend shape and rejects junk", () => {
  assert.equal(isMarketRegimeResponse(bullResponse()), true);
  assert.equal(isMarketRegimeResponse({ symbol: "^NSEI" }), false);
  assert.equal(
    isMarketRegimeResponse({ ...bullResponse(), regime: "moon" }),
    false,
  );
  assert.equal(
    isMarketRegimeResponse({ ...bullResponse(), available: "yes" }),
    false,
  );
});

test("market overview no longer renders the Market regime section", () => {
  const market = readSource("app/(module-two)/market/market.tsx");
  const panels = readSource("app/(module-two)/market/overview-panels.tsx");
  assert.doesNotMatch(market, /RegimePanel/);
  assert.doesNotMatch(panels, /aria-label="Market regime"/);
});
