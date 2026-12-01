import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { stubProfileData } from "./fixtures.mjs";

await register("./tsx-loader.mjs", import.meta.url);

const render = (element) => renderToString(element);
const dash = "../app/(module-one)/dashboard";
const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const Dashboard = (await import(`${dash}/dashboard.tsx`)).default;
const source = readSource("app/(module-one)/dashboard/dashboard.tsx");
const insightsSource = readSource(
  "app/(module-one)/dashboard/finance-insights.tsx",
);
const stripSource = readSource("app/(module-one)/dashboard/widgets-strip.tsx");

test("dashboard reorganisation (1 Dec 2026): one vertical rhythm — tools, hero, §02–§08", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData }),
  );
  // The activity tools sit at the top, above the hero — never mid-page.
  const toolsAt = html.indexOf("FinVerse activity tools");
  const heroAt = html.indexOf("Your money");
  assert.ok(toolsAt > -1 && heroAt > -1);
  assert.ok(toolsAt < heroAt, "activity tools must precede the hero");
  assert.ok(source.indexOf("<Header") < source.indexOf("<TrackerOverview"));
  // The hero (§01 Overview) is clearly first, then the numbered
  // sections in order.
  const order = [
    "bills-due",
    "goals",
    "portfolio",
    "spending",
    "cash-flow",
    "financial-insights",
    "ask-finverse",
  ];
  let previous = heroAt;
  for (const id of order) {
    const at = html.indexOf(`id="${id}"`);
    assert.ok(at > -1, `expected section ${id}`);
    assert.ok(at > previous, `section ${id} is out of order`);
    previous = at;
  }
  // Every section is numbered, 02–08 in sequence (the hero is §01
  // Overview by position — data-fv-section="Overview" on the root).
  const nums = ["02", "03", "04", "05", "06", "07", "08"];
  let prevNum = -1;
  for (const num of nums) {
    const at = source.indexOf(`num="${num}"`);
    assert.ok(at > -1, `expected num="${num}"`);
    assert.ok(at > prevNum, `num="${num}" is out of order`);
    prevNum = at;
    assert.ok(html.includes(`>${num}<`), `expected ${num} in the render`);
  }
  // The Ask section is §08 and its #insights deep-link target is intact.
  assert.match(source, /num="08"\s*\n\s*title="Ask FinVerse"/);
  assert.ok(html.includes('id="insights"'), "expected the #insights target");
});

test("dashboard reorganisation: the widgets are folded into their sections", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData }),
  );
  // No unlabelled strip floating between sections.
  assert.doesNotMatch(html, /Live widgets/);
  assert.doesNotMatch(source, /WidgetsStrip/);
  assert.doesNotMatch(stripSource, /export default/);
  // The widgets hide while their data loads (the old strip did the
  // same as a whole), so their placement is asserted from the source:
  // the receipt lives in §02 (after bills-due, before goals), the
  // budget gauge in §03 (after goals, before portfolio), the net-flow
  // candles in §06 (after cash-flow, before financial-insights).
  // (Their content is covered by the standalone widget test.)
  const receiptAt = source.indexOf("<UpiReceiptWidget");
  const gaugeAt = source.indexOf("<BudgetGaugeWidget");
  const flowAt = source.indexOf("<NetFlowWidget");
  assert.ok(receiptAt > source.indexOf('id="bills-due"'));
  assert.ok(receiptAt < source.indexOf('id="goals"'));
  assert.ok(gaugeAt > source.indexOf('id="goals"'));
  assert.ok(gaugeAt < source.indexOf('id="portfolio"'));
  assert.ok(flowAt > source.indexOf('id="cash-flow"'));
  assert.ok(flowAt < source.indexOf('id="financial-insights"'));
});

test("dashboard reorganisation: cash flow is out of the collapsed details, insights is numbered", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData }),
  );
  // No important card hides inside a collapsed element any more.
  assert.doesNotMatch(html, /<details/);
  assert.doesNotMatch(html, /Cash flow history and planned expenses/);
  assert.doesNotMatch(source, /<details/);
  // The two cards render in the open in §06.
  assert.ok(html.includes('aria-label="Balance and planned expenses"'));
  // FinanceInsights carries no second heading of its own — its title
  // is the dashboard's numbered §07 header.
  assert.doesNotMatch(insightsSource, /PanelHeading/);
  assert.match(source, /num="07"\s*\n\s*title="Financial insights"/);
});

test("dashboard reorganisation: one section gap, one card gap, one content width", () => {
  // Top-level blocks are separated by one gap (space-y-4 on the main);
  // everything inside a section uses the one card gap (space-y-3 /
  // gap-3). The seven section divs all use space-y-3.
  assert.match(source, /className={`\$\{styles\.trackerMain\} space-y-4`}/);
  assert.equal((source.match(/className="space-y-3"/g) ?? []).length, 7);
  assert.doesNotMatch(source, /className="space-y-4"/);
  // One content width: every section lives inside the same centred
  // trackerMain column — no section sets its own width.
  assert.doesNotMatch(source, /max-w-|w-full.*mx-auto/);
});
