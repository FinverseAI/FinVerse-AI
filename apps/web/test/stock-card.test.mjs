import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);

const { stockCardHref, stockCardClick, stockCardKeyDown } =
  await import("../lib/stock-card.ts");

const root = new URL(".", import.meta.url).pathname;
function source(relative) {
  return readFileSync(`${root}../${relative}`, "utf8");
}

/** Minimal stand-in for a DOM element: only closest() matters here. */
class FakeElement {
  constructor(closestResult) {
    this._closest = closestResult;
  }
  closest() {
    return this._closest;
  }
}
globalThis.Element = FakeElement;

function fakeLink() {
  let clicks = 0;
  return {
    link: { click: () => clicks++ },
    clicks: () => clicks,
  };
}

function fakeCard(link, target) {
  return {
    currentTarget: { querySelector: () => link },
    target,
  };
}

test("stockCardHref encodes symbols that need it (^, =) and leaves plain ones alone", () => {
  assert.equal(stockCardHref("^NSMIDCP"), "/market/stock/%5ENSMIDCP");
  assert.equal(stockCardHref("^NSEI"), "/market/stock/%5ENSEI");
  assert.equal(stockCardHref("GC=F"), "/market/stock/GC%3DF");
  assert.equal(stockCardHref("NVDA"), "/market/stock/NVDA");
  assert.equal(stockCardHref("BRK-B"), "/market/stock/BRK-B");
  assert.equal(stockCardHref("HDFCBANK.NS"), "/market/stock/HDFCBANK.NS");
});

test("stockCardClick opens the card link when the click lands on plain card content", () => {
  const { link, clicks } = fakeLink();
  stockCardClick(fakeCard(link, new FakeElement(null)));
  assert.equal(clicks(), 1);
});

test("stockCardClick does nothing when the click lands on an inner button or link", () => {
  const { link, clicks } = fakeLink();
  const button = new FakeElement({});
  stockCardClick(fakeCard(link, button));
  assert.equal(clicks(), 0);
});

test("stockCardClick does nothing while text is selected", () => {
  const { link, clicks } = fakeLink();
  globalThis.window = { getSelection: () => ({ toString: () => "NIFTY" }) };
  try {
    stockCardClick(fakeCard(link, new FakeElement(null)));
  } finally {
    delete globalThis.window;
  }
  assert.equal(clicks(), 0);
});

test("stockCardKeyDown opens the link on Enter and Space only", () => {
  const { link, clicks } = fakeLink();
  const card = {
    currentTarget: { querySelector: () => link },
    preventDefault: () => {},
  };
  stockCardKeyDown({ ...card, key: "Enter" });
  stockCardKeyDown({ ...card, key: " " });
  stockCardKeyDown({ ...card, key: "a" });
  stockCardKeyDown({ ...card, key: "ArrowDown" });
  assert.equal(clicks(), 2);
});

test("benchmark cards (index + commodity) are whole-card clickable", () => {
  const file = source("app/(module-two)/market/benchmarks.tsx");
  assert.equal(
    file.split(
      'className="benchmark benchmark-subcard fv4-index-card stock-card"',
    ).length - 1,
    2,
  );
  assert.ok(file.includes("onClick={stockCardClick}"));
  assert.ok(file.includes("onKeyDown={stockCardKeyDown}"));
});

test("Global Top 10 rows are whole-row clickable", () => {
  const file = source("app/(module-two)/market/global-top10.tsx");
  assert.ok(file.includes('className="stock-card"'));
  assert.ok(file.includes("onClick={stockCardClick}"));
  assert.ok(file.includes("onKeyDown={stockCardKeyDown}"));
});

test("mover rows, mover deck cards and the screener/stock table use the shared handlers", () => {
  const file = source("app/(module-two)/market/market-board.tsx");
  assert.ok(file.includes("onClick={stockCardClick}"));
  assert.ok(file.includes("onKeyDown={stockCardKeyDown}"));
  // The StockTable row no longer inlines its own click/key handlers.
  assert.ok(!file.includes("onClick={(event) => {"));
  assert.equal(file.split("stock-card").length - 1, 4);
});

test("holdings showcase, grid, deck and table rows are whole-card clickable", () => {
  const file = source("app/(module-two)/market/holdings.tsx");
  assert.equal(file.split("stock-card").length - 1, 5);
  assert.ok(file.includes("onClick={stockCardClick}"));
  assert.ok(file.includes("onKeyDown={stockCardKeyDown}"));
});

test("watchlist rows are whole-row clickable", () => {
  const file = source("app/(module-two)/market/watchlist.tsx");
  assert.ok(file.includes('className="stock-card"'));
  assert.ok(file.includes("onClick={stockCardClick}"));
  assert.ok(file.includes("onKeyDown={stockCardKeyDown}"));
});

test("stock-card has pointer cursor, hover and focus styles", () => {
  const css = source("app/(module-two)/market/market.css");
  assert.ok(css.includes(".stock-card {"));
  assert.ok(css.includes(".stock-card:hover"));
  assert.ok(css.includes(".stock-card:focus-visible"));
});
