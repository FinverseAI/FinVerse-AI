import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { fileURLToPath } from "node:url";

await register("./tsx-loader.mjs", import.meta.url);

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const guest = await import("../lib/guest.ts");
const { formatINR } = await import("../lib/money-format.ts");
const LandingManifesto = (
  await import("../app/(module-one)/landing-manifesto.tsx")
).default;
const LandingPage = (await import("../app/(module-one)/landing-page.tsx"))
  .default;
// Fix 7 — the landing header carries the global AI chat FAB, which
// reads its open state from the provider the root layout renders.
const { AiChatProvider } = await import("../components/global-ai-chat.tsx");
const manifestoSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-manifesto.tsx"),
  "utf8",
);
const landingSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-page.tsx"),
  "utf8",
);
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);

// The Fix 13 phone CSS, sliced out so the token check is scoped.
const phoneCss = css.slice(
  css.indexOf("/* --- Fix 13 — manifesto phone"),
  css.indexOf("/* --- Final screen"),
);

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

/**
 * The demo day, re-derived from the fixtures here — never copied
 * from the implementation. Net worth is guestAuthPreview() (cash +
 * holdings at current value − debt); the two demo-day expenses are
 * the Café Aaram and Metro card recharge fixture transactions; the
 * goals are the real saved/target pairs.
 */
function expectedDay() {
  const preview = guest.guestAuthPreview();
  const transactions = guest.guestTransactions();
  const expenses = ["guest-tx-cafe", "guest-tx-metro"].map((id) => {
    const tx = transactions.find((item) => item.id === id);
    assert.ok(tx, `expected fixture transaction ${id}`);
    return { name: tx.name, amount: tx.amount, category: tx.category };
  });
  const goals = guest.guestProfileResponse().goals.map((goal) => ({
    name: goal.name,
    saved: Number(goal.saved_amount),
    target: Number(goal.target_amount),
  }));
  return {
    netWorth: preview.netWorth,
    cash: preview.cash,
    invested: preview.invested,
    debt: Number(
      guest.guestProfileResponse().profile?.existing_debt_total ?? 0,
    ),
    expenses,
    spentToday: expenses.reduce((sum, tx) => sum + -tx.amount, 0),
    goals,
    goalsSaved: goals.reduce((sum, goal) => sum + goal.saved, 0),
    goalsTarget: goals.reduce((sum, goal) => sum + goal.target, 0),
  };
}

test("Fix 13 phone: fixture figures are the ones the task states", () => {
  const day = expectedDay();
  assert.equal(day.netWorth, 289194.5);
  assert.equal(day.cash, 150000);
  assert.equal(day.invested, 139194.5);
  assert.equal(day.debt, 0);
  // Café Aaram ₹450 (Food & Dining) and Metro card recharge ₹500
  // (Transport) — the fixtures' closest fit for chai and a commute.
  assert.deepEqual(day.expenses, [
    { name: "Café Aaram", amount: -450, category: "Food & Dining" },
    { name: "Metro card recharge", amount: -500, category: "Transport" },
  ]);
  assert.equal(day.spentToday, 950);
  assert.deepEqual(day.goals, [
    { name: "Emergency fund", saved: 150000, target: 300000 },
    { name: "Goa trip", saved: 24000, target: 60000 },
    { name: "New laptop", saved: 15000, target: 90000 },
  ]);
  assert.equal(day.goalsSaved, 189000);
  assert.equal(day.goalsTarget, 450000);
  assert.equal(Math.round((day.goalsSaved / day.goalsTarget) * 100), 42);
});

test("Fix 13 phone: SSR renders the morning beat with the real net worth", () => {
  const html = render(createElement(LandingManifesto, { day: expectedDay() }));
  assert.match(html, /NET WORTH \/ THIS MORNING/);
  assert.match(html, /8:00 AM/);
  assert.match(html, /Morning/);
  assert.ok(html.includes(formatINR(289194.5)));
  assert.ok(html.includes(formatINR(150000)));
  assert.ok(html.includes(formatINR(139194.5)));
  assert.ok(html.includes(formatINR(0)));
  assert.match(html, /Savings \+ investments − debt/);
  // The demo-data tag is on the phone in every beat.
  assert.match(html, /Demo data/);
});

test("Fix 13 phone: all four beats exist, evening last, with real content", () => {
  for (const [label, time] of [
    ["Morning", "8:00 AM"],
    ["Midday", "1:00 PM"],
    ["Afternoon", "5:00 PM"],
    ["Evening", "9:00 PM"],
  ]) {
    assert.ok(
      manifestoSource.includes(`label: "${label}"`),
      `expected beat ${label}`,
    );
    assert.ok(
      manifestoSource.includes(`time: "${time}"`),
      `expected beat time ${time}`,
    );
  }
  // Beat order in the source: morning first, evening last.
  const morningAt = manifestoSource.indexOf('label: "Morning"');
  const eveningAt = manifestoSource.indexOf('label: "Evening"');
  assert.ok(morningAt > -1 && eveningAt > morningAt);
  // The beat screens carry the real content, not filler.
  for (const text of [
    "NET WORTH / THIS MORNING",
    "ADD EXPENSE / MIDDAY",
    "GOALS / AFTERNOON",
    "TODAY / EVENING",
    "Two spends, logged in seconds",
    "The day, added up",
    "Every rupee, where you can see it.",
  ]) {
    assert.ok(manifestoSource.includes(text), `expected "${text}"`);
  }
  // The goal bars and the evening summary derive their figures from
  // the day prop, never from literals.
  assert.match(manifestoSource, /day\.goalsSaved \/ day\.goalsTarget/);
  assert.match(manifestoSource, /day\.goals\.map/);
  assert.match(manifestoSource, /day\.expenses\.map/);
  assert.match(manifestoSource, /day\.spentToday/);
});

test("Fix 13 phone: no invented amounts — figures arrive as props", () => {
  // The component source carries no fixture figure as a literal.
  for (const literal of [
    "289194",
    "150000",
    "139194",
    "189000",
    "450000",
    "Café Aaram",
    "Metro card recharge",
  ]) {
    assert.ok(
      !manifestoSource.includes(literal),
      `expected no literal ${literal} in the manifesto source`,
    );
  }
  // The landing page wires the day from the fixtures: net worth
  // from guestAuthPreview(), the two real transactions by id, and
  // the real goals.
  assert.match(landingSource, /guestAuthPreview\(\)/);
  assert.match(landingSource, /guest-tx-cafe/);
  assert.match(landingSource, /guest-tx-metro/);
  assert.match(landingSource, /<LandingManifesto day=\{manifesto\} \/>/);
});

test("Fix 13 phone: reduced motion renders the evening summary, static", () => {
  // The tour's useLoop pattern: reduced motion returns the last
  // step with no timers, and Replay is a no-op.
  assert.match(manifestoSource, /useReducedMotion\(\)/);
  assert.match(
    manifestoSource,
    /if \(reduced\) return \[steps\[steps\.length - 1\]!, NOOP_REPLAY\];/,
  );
  // The last beat is the evening summary — a complete, readable
  // frame on its own: spent today, net worth, goals funded, cash.
  const eveningAt = manifestoSource.indexOf("function EveningBeat");
  const evening = manifestoSource.slice(eveningAt);
  for (const text of [
    "Spent today",
    "Net worth",
    "Goals funded",
    "Cash &amp; savings",
    "Every rupee, where you can see it.",
  ]) {
    assert.ok(evening.includes(text), `expected "${text}" in EveningBeat`);
  }
  // The goal bars arrive filled under reduced motion.
  const reduceAt = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(reduceAt > -1);
  const reduceBlock = css.slice(reduceAt);
  assert.match(reduceBlock, /\.phoneGoalFill \{\s*animation: none;/);
});

test("Fix 13 phone: layout — two-column grid at 900px, stacked below", () => {
  assert.match(css, /\.manifestoGrid \{\s*display: grid;/);
  const gridAt = css.indexOf(".manifestoGrid {");
  const wideAt = css.indexOf("@media (min-width: 900px)", gridAt);
  assert.ok(wideAt > -1, "expected the 900px manifesto breakpoint");
  const wide = css.slice(wideAt, css.indexOf("}", wideAt) + 1);
  assert.match(wide, /grid-template-columns: minmax\(0, 1fr\) auto;/);
  // The phone never exceeds its column and never overflows a
  // 390px viewport: min(19rem, 100%) is 304px at most.
  assert.match(css, /\.phone \{\s*width: min\(19rem, 100%\);/);
  // The screen keeps one height across beats so the phone does not
  // resize as the loop advances. Dec 2026: 24rem → 15.5rem — the
  // beats' content is ~13rem, so 24rem carried ~11rem of empty slab
  // at the bottom; 15.5rem still fits the tallest beat (afternoon,
  // 3 goal rows) with a little air.
  assert.match(
    css,
    /\.phoneScreen \{\s*(?:\/\*[^]*?\*\/\s*)?min-height: 15\.5rem;/,
  );
});

test("Fix 13 phone: goal bars fill with transform only, never width", () => {
  assert.match(
    css,
    /\.phoneGoalFill \{[^}]*transform: scaleX\(var\(--fill, 0\)\)[^}]*animation: phone-goal-fill 600ms var\(--fv-ease-out\) both;/,
  );
  assert.match(css, /@keyframes phone-goal-fill/);
  const frames = css.slice(css.indexOf("@keyframes phone-goal-fill"));
  assert.match(frames, /transform: scaleX\(0\)/);
  assert.ok(!frames.slice(0, frames.indexOf("}")).includes("width:"));
});

test("Fix 13 phone: Forest & Volt tokens only, no new colours", () => {
  // The phone CSS slice carries only the demo tag's forest text —
  // the same hardcoded forest the FAB / demo replay already use.
  const otherHex = phoneCss
    .replaceAll("#122d28", "")
    .match(/#[0-9a-fA-F]{3,8}/g);
  assert.equal(otherHex, null);
  // "(React #418)" in the Phase 6 hydration comment is an issue
  // number, not a colour — strip it before the hex scan.
  const sourceHex = manifestoSource
    .replaceAll("React #418", "")
    .match(/#[0-9a-fA-F]{3,8}/g);
  assert.equal(sourceHex, null);
  for (const token of [
    "--color-fv-volt",
    "--color-fv-sage",
    "--color-fv-paper",
    "--color-fv-hairline",
    "--color-fv-muted",
  ]) {
    assert.ok(phoneCss.includes(token), `expected ${token} in phone CSS`);
  }
});

test("Fix 13 manifesto fill untouched: word-by-word spans still render", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  const text = html.replace(/<[^>]+>/g, "");
  assert.match(text, /Money is not a number on a screen/);
  // The fill logic is unchanged: progress-derived `filled` and the
  // on/off word classes.
  assert.match(
    manifestoSource,
    /Math\.round\(\(reducedMotion \? 1 : progress\) \* WORDS\.length\)/,
  );
  assert.match(manifestoSource, /styles\.manifestoWordOn/);
  assert.match(manifestoSource, /styles\.manifestoWordOff/);
  // The phone renders on the landing page too, next to the fill.
  assert.match(html, /NET WORTH \/ THIS MORNING/);
  assert.ok(html.includes(formatINR(289194.5)));
  assert.match(html, /A demo day, built from the guest profile/);
});

test("Follow-up fix (1 Dec 2026): manifesto fill completes once the paragraph is in view", () => {
  // The fill must reach 1 when the paragraph's bottom crosses the
  // 85% line — the old denominator (height + 30% of the viewport)
  // demanded the bottom reach 55% of the viewport, so the final
  // lines stayed pale at a normal reading scroll position.
  assert.match(
    manifestoSource,
    /\(viewport \* 0\.85 - rect\.top\) \/ rect\.height/,
  );
  assert.ok(
    !manifestoSource.includes("rect.height + viewport * 0.3"),
    "old stretched denominator must be gone",
  );
});

test("Dec 2026 phone: cream in dark mode, like the other landing paper cards", () => {
  // The phone joins the 1 Dec dark-cream scope — paper #fdfbf5,
  // forest ink — so the manifesto region stops reading as one big
  // dark slab. It is NOT in the light sage scope: the phone stays
  // cream in both themes.
  const darkScope = css.slice(
    css.indexOf('[data-theme="dark"] .panelPaper'),
    css.indexOf('[data-theme="dark"] .panelPaper .doodleCanvas'),
  );
  assert.ok(
    darkScope.includes('[data-theme="dark"] .phone'),
    "expected .phone in the dark cream scope",
  );
  const lightStart = css.indexOf('[data-theme="light"] .panelPaper');
  const lightScope = css.slice(
    lightStart,
    css.indexOf(".panelPaper {", lightStart),
  );
  assert.ok(
    !lightScope.includes(".phone"),
    "the phone must NOT join the light sage scope",
  );
});

test("Dec 2026 phone: realistic status bar, frame and home indicator", () => {
  // Status bar: time, centred dynamic island, signal + battery +
  // the Demo data pill on the right. (CSS-module classes render as
  // nothing under the test loader — it stubs .css as {} — so the
  // island/pill classes are asserted on the source, and the SVGs
  // plus the pill text on the rendered HTML.)
  const html = render(
    createElement(
      AiChatProvider,
      null,
      createElement(LandingManifesto, { day: expectedDay() }),
    ),
  );
  assert.match(manifestoSource, /styles\.phoneIsland/);
  assert.match(manifestoSource, /styles\.phoneStatusRight/);
  assert.match(html, /<svg width="17" height="11" viewBox="0 0 17 11"/);
  assert.match(html, /<svg width="25" height="12" viewBox="0 0 25 12"/);
  assert.match(html, /Demo data/);
  // A 2px forest bezel, not a hairline — --color-fv-ink is forest
  // in both themes (cream-scoped in dark).
  assert.match(
    css,
    /\.phone \{\s*width: min\(19rem, 100%\);\s*\/\*[^]*?\*\/\s*border: 2px solid var\(--color-fv-ink\);/s,
  );
  // The home indicator is a solid ink pill on the cream screen.
  assert.match(css, /\.phoneHomeBar \{[^}]*background: var\(--color-fv-ink\);/);
});
