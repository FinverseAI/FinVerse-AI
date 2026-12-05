import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const { classifyRegime, isMarketRegimeResponse, REGIME_METHOD } =
  await import("../lib/market-regime.ts");
const { RegimePanel } =
  await import("../app/(module-two)/market/overview-panels.tsx");

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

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

test("RegimePanel renders the bull read with its numbers and the formula footnote", () => {
  const html = render(
    createElement(RegimePanel, {
      regime: bullResponse(),
      loading: false,
      error: "",
    }),
  );
  assert.match(html, /Bull market/);
  assert.match(html, /50-day average/);
  assert.match(html, /200-day average/);
  assert.match(html, /20-day realised volatility/);
  assert.match(html, /How it is computed: /);
  assert.match(html, /Source: Yahoo Finance\./);
});

test("RegimePanel shows the honest empty state when unavailable", () => {
  const html = render(
    createElement(RegimePanel, {
      regime: {
        symbol: "^NSEI",
        source: "Yahoo Finance",
        ...classifyRegime([], null),
        reason: "Market history could not be loaded.",
      },
      loading: false,
      error: "",
    }),
  );
  assert.match(html, /Regime unavailable — market data could not be loaded\./);
  assert.doesNotMatch(html, /Bull market|Bear market|Sideways market/);
});

test("RegimePanel shows the same empty state on a fetch error", () => {
  const html = render(
    createElement(RegimePanel, {
      regime: null,
      loading: false,
      error: "Unable to load market data.",
    }),
  );
  assert.match(html, /Regime unavailable — market data could not be loaded\./);
});

test("RegimePanel labels the guest demo read as demo, not live", () => {
  const html = render(
    createElement(RegimePanel, {
      regime: {
        ...bullResponse(),
        source: "Guest demo",
        demo: true,
      },
      loading: false,
      error: "",
    }),
  );
  assert.match(html, /Guest demo — computed from the seeded demo history/);
});

test("RegimePanel renders its loading state", () => {
  const html = render(
    createElement(RegimePanel, {
      regime: null,
      loading: true,
      error: "",
    }),
  );
  assert.match(html, /Loading market regime…/);
});
