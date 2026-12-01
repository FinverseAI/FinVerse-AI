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

test("Fix 3 hero money: decorative ₹ coins + notes layer, aria-hidden", () => {
  const html = render(createElement(HeroMoney));
  assert.match(html, /data-testid="hero-money"/);
  assert.match(html, /aria-hidden="true"/);
  // Five coins + two notes carry the ₹ glyph; the two sparks are plain
  // dots. No amounts anywhere — the glyph is the only mark (the digits
  // in the inline custom properties are layout values, not figures).
  assert.equal(html.match(/₹/g)?.length, 7);
  assert.doesNotMatch(html.replaceAll(/style="[^"]*"/g, ""), /\d/);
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

test("Fix 3 hero money: Forest & Volt tokens only, no new colours", () => {
  const moneyCss = css.slice(
    css.indexOf("/* --- Hero money animation"),
    css.indexOf("/* --- Hero morph"),
  );
  // Token colours only; the ink-on-volt glyph/border uses the same
  // hardcoded #122d28 the morph coins and hero CTAs already use —
  // that is the only hex value allowed here.
  const otherHex = moneyCss
    .replaceAll("#122d28", "")
    .match(/#[0-9a-fA-F]{3,8}/g);
  assert.equal(otherHex, null);
  for (const token of [
    "--color-fv-volt",
    "--color-fv-sage",
    "--color-fv-paper",
    "--color-fv-ink",
  ]) {
    assert.ok(moneyCss.includes(token), `expected ${token} in hero money CSS`);
  }
});
