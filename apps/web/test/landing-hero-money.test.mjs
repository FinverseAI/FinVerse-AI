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
const LandingPage = (await import("../app/(module-one)/landing-page.tsx"))
  .default;
// Fix 7 — the landing header carries the global AI chat FAB, which
// reads its open state from the provider the root layout renders.
const { AiChatProvider } = await import("../components/global-ai-chat.tsx");
const HeroMoney = (await import("../app/(module-one)/landing-hero-money.tsx"))
  .default;
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);
const source = readFileSync(
  join(webRoot, "app/(module-one)/landing-hero-money.tsx"),
  "utf8",
);

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("Fix 3 hero money: decorative Indian currency layer, aria-hidden", () => {
  const html = render(createElement(HeroMoney));
  assert.match(html, /data-testid="hero-money"/);
  assert.match(html, /aria-hidden="true"/);
  // 9 Dec 2026: detailed Indian currency — ₹100/₹200/₹500 banknotes
  // (denomination printed small + big, RBI line on each) and
  // 10/5/2/1 rupee coins (embossed ₹ + rim denomination text); the
  // two sparks stay plain lime dots.
  for (const denom of ["₹100", "₹200", "₹500"]) {
    assert.equal(html.split(denom).length - 1, 2, `expected ${denom} twice`);
  }
  // 14 Dec 2026: FinVerse's own notes — the FINVERSE line replaces
  // the RBI line, and no real-institution text or portrait remains.
  assert.equal(html.split("FINVERSE").length - 1, 3);
  assert.doesNotMatch(html, /RESERVE BANK|Reserve Bank/);
  for (const rim of ["10 RUPEES", "5 RUPEES", "2 RUPEES", "1 RUPEE"]) {
    assert.ok(html.includes(rim), `expected coin rim ${rim}`);
  }
  // ₹ glyphs: 3 notes x2 denominations + 4 coin centres.
  assert.equal(html.match(/₹/g)?.length, 10);
});

test("Fix 3 hero money: inside the hero, before the pinned morph", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  const moneyAt = html.indexOf('data-testid="hero-money"');
  assert.ok(moneyAt > -1, "expected the hero money layer in the markup");
  assert.ok(
    html.indexOf("Try the demo") < moneyAt,
    "expected the money layer after the hero CTAs in DOM order",
  );
  // The morph is a separate section below the hero — the money layer
  // must not swallow it.
  assert.ok(
    moneyAt < html.indexOf("A stack of rupee coins"),
    "expected the money layer before the morph stages",
  );
  assert.ok(html.includes("Portfolio allocation donut"));
  assert.ok(html.includes("Goal trophy"));
});

test("Fix 3 hero money: pop-in + float are transform/opacity only, pointer-events none", () => {
  assert.match(css, /@keyframes hero-money-pop/);
  assert.match(css, /@keyframes hero-money-float/);
  const pop = css.slice(
    css.indexOf("@keyframes hero-money-pop"),
    css.indexOf("@keyframes hero-money-float"),
  );
  assert.match(pop, /opacity: 0/);
  assert.match(pop, /transform: scale\(0\.3\)/);
  assert.doesNotMatch(pop, /left|top|width|height|margin|padding/);
  const float = css.slice(css.indexOf("@keyframes hero-money-float"));
  assert.match(float, /transform: translateY/);
  assert.doesNotMatch(
    float.slice(0, float.indexOf("}")),
    /left|top|width|height|margin|padding/,
  );
  assert.match(css, /\.heroMoney \{[^}]*pointer-events: none/s);
  assert.match(css, /\.heroMoneyItem \{[^}]*animation: hero-money-pop/s);
  assert.match(css, /\.heroMoneyFloat \{[^}]*animation: hero-money-float/s);
});

test("Fix 3 hero money: reduced motion renders the pieces once, statically", () => {
  // JS gate: the shared external store (hydration-safe, server
  // snapshot false) switches the layer to its static class.
  assert.match(source, /useReducedMotion\(\)/);
  assert.match(source, /from "\.\.\/\.\.\/lib\/reduced-motion"/);
  assert.match(source, /heroMoneyStatic/);
  // CSS gate: both the module's own reduced-motion block and the
  // static class kill the pop + float loops.
  assert.match(
    css,
    /\.heroMoneyStatic \.heroMoneyItem,\s*\.heroMoneyStatic \.heroMoneyFloat \{\s*animation: none;/,
  );
  const reduceAt = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(reduceAt > -1);
  const reduceBlock = css.slice(reduceAt);
  assert.match(
    reduceBlock,
    /\.heroMoneyItem,\s*\.heroMoneyFloat \{\s*animation: none;/,
  );
});

test("Hero money: currency colours are CSS art, sparks keep volt/sage tokens", () => {
  const moneyCss = css.slice(
    css.indexOf("/* --- Hero money animation"),
    css.indexOf("/* --- Hero morph"),
  );
  // 9 Dec 2026: banknote/coin colours are intentional currency
  // colours (lavender ₹100, orange ₹200, grey-green ₹500, metallic
  // coins) drawn in pure CSS — never external images.
  assert.doesNotMatch(moneyCss, /url\(/);
  for (const cls of [
    ".heroMoneyNote100",
    ".heroMoneyNote200",
    ".heroMoneyNote500",
    ".heroMoneyCoin10",
    ".heroMoneyCoinSilver",
    ".heroMoneyCoinGold",
  ]) {
    assert.ok(moneyCss.includes(cls), `expected ${cls} in hero money CSS`);
  }
  // The lime sparks still use the Forest & Volt tokens.
  for (const token of ["--color-fv-volt", "--color-fv-sage"]) {
    assert.ok(moneyCss.includes(token), `expected ${token} in hero money CSS`);
  }
});
