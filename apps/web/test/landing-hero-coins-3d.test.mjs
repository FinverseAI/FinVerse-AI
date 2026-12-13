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
const HeroMorph = (await import("../app/(module-one)/landing-hero.tsx"))
  .default;
const HeroMoney = (await import("../app/(module-one)/landing-hero-money.tsx"))
  .default;
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);
const morphSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-hero.tsx"),
  "utf8",
);
const moneySource = readFileSync(
  join(webRoot, "app/(module-one)/landing-hero-money.tsx"),
  "utf8",
);

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

const holdings = [
  { symbol: "RELIANCE.NS", value: 100 },
  { symbol: "INFY.NS", value: 50 },
];

test("Fix 9 morph coins: five ₹ coins in the 3D stack, scroll var present", () => {
  const html = render(createElement(HeroMorph, { holdings }));
  assert.match(html, /A stack of rupee coins/);
  // The morph stage holds five ₹ glyphs (the donut + trophy carry
  // their own ₹ in the trophy glyph only — count the coins stage by
  // slicing from its --coin-scroll style up to the donut. The slice
  // starts at the style, not the aria-label: the label sits after
  // the style in the rendered div, and the Fix 6 doodle behind the
  // stage carries its own ₹ coin glyph.)
  const coinsStage = html.slice(
    html.indexOf("--coin-scroll"),
    html.indexOf("Portfolio allocation donut"),
  );
  assert.equal(coinsStage.match(/₹/g)?.length, 5);
  // The stage passes its scroll progress to the stack as a CSS var.
  assert.match(coinsStage, /--coin-scroll:0/);
  // Nesting in the source: float > tilt > spin > coins, shadow
  // alongside the tilt (flat, under the stack). Exact class
  // references — "morphCoin" is a substring of "morphCoins", so a
  // bare indexOf would match the wrong token.
  for (const [outer, inner] of [
    ["styles.morphCoinsFloat}", "styles.morphCoinsTilt}"],
    ["styles.morphCoinsTilt}", "styles.morphCoinsSpin}"],
    ["styles.morphCoinsSpin}", "styles.morphCoin}"],
    ["styles.morphCoinsFloat}", "styles.morphCoinsShadow}"],
  ]) {
    assert.ok(
      morphSource.indexOf(outer) < morphSource.indexOf(inner),
      `expected ${outer} before ${inner}`,
    );
  }
});

test("Fix 9 morph coins: real 3D — perspective, preserve-3d, tilt, spin, per-coin depth", () => {
  assert.match(css, /\.morphCoins \{[^}]*perspective: 900px/s);
  assert.match(
    css,
    /\.morphCoinsTilt \{[^}]*transform: rotateY\(var\(--coin-orbit, 0deg\)\)\s*rotateX\(calc\(var\(--coin-tilt[^}]*rotateY\(var\(--coin-ry[^}]*scale3d\(/s,
  );
  assert.match(css, /\.morphCoinsTilt \{[^}]*transform-style: preserve-3d/s);
  assert.match(css, /\.morphCoinsSpin \{[^}]*transform-style: preserve-3d/s);
  assert.match(css, /\.morphCoin \{[^}]*transform-style: preserve-3d/s);
  // Scroll-scrubbed exploded view: the tilt steepens as the stack
  // explodes, then again as it flies off.
  assert.match(
    css,
    /--coin-tilt: calc\(\s*44deg \+ var\(--coin-explode, 0\) \* 26deg \+ var\(--coin-fly, 0\) \* 8deg\s*\)/,
  );
  // The stack spins around its own axis (in-plane rotateZ, so the ₹
  // glyphs rotate but never mirror).
  assert.match(css, /@keyframes morph-coins-spin/);
  const spin = css.slice(css.indexOf("@keyframes morph-coins-spin"));
  assert.match(spin, /rotateZ\(0deg\)/);
  assert.match(spin, /rotateZ\(360deg\)/);
  assert.match(
    css,
    /\.morphCoinsSpin \{[^}]*animation: morph-coins-spin 16s linear infinite/s,
  );
  // Each coin bobs in depth on its own translateZ layer, at its own
  // rate and phase; spacing opens as the stage scrolls away.
  assert.match(
    css,
    /--coin-z: calc\(var\(--coin-i\) \* var\(--coin-gap, 14px\)\)/,
  );
  assert.match(css, /@keyframes morph-coin-bob/);
  const bob = css.slice(css.indexOf("@keyframes morph-coin-bob"));
  assert.match(bob, /translateZ\(calc\(var\(--coin-z\) - 3px\)\)/);
  assert.match(bob, /translateZ\(calc\(var\(--coin-z\) \+ 3px\)\)/);
  // Exploded coins fan apart and wobble on their own axes.
  assert.match(
    bob,
    /rotateZ\(var\(--coin-fan\)\)\s+rotateX\(var\(--coin-wob\)\)/,
  );
  assert.match(
    css,
    /\.morphCoin \{[^}]*animation: morph-coin-bob calc\(3\.4s \+ var\(--coin-i\) \* 0\.8s\)/s,
  );
  assert.match(
    css,
    /\.morphCoin \{[^}]*animation-delay: calc\(var\(--coin-i\) \* -0\.9s\)/s,
  );
  // The whole stack floats. 13 Dec 2026: each coin is solid brass —
  // four milled-edge discs 3px apart behind the face give it real
  // thickness, and the face's sheen counter-rotates against the
  // stack spin so the light stays put.
  assert.match(css, /@keyframes morph-coins-float/);
  assert.match(
    css,
    /\.morphCoinEdge \{[^}]*repeating-conic-gradient[^}]*transform: translateZ\(calc\(var\(--edge-k\) \* -3px\)\)/s,
  );
  assert.match(
    css,
    /\.morphCoinFace::after \{[^}]*animation: morph-coins-spin 16s linear infinite reverse/s,
  );
  assert.match(morphSource, /styles\.morphCoinEdge/);
  assert.match(morphSource, /styles\.morphCoinFace/);
  assert.match(
    css,
    /\.morphCoinsShadow \{[^}]*border-radius: 50%[^}]*filter: blur\(6px\)/s,
  );
});

test("Fix 9 morph coins: scroll reaction + rAF mouse parallax in source", () => {
  // Scroll: the coins stage's own progress (0 → 1 across its window)
  // is passed to the stack.
  assert.match(
    morphSource,
    /const coinsScroll = Math\.min\(1, Math\.max\(0, p \/ 0\.4\)\)/,
  );
  assert.match(
    morphSource,
    /<Coins scroll=\{coinsScroll\} reducedMotion=\{reducedMotion\} \/>/,
  );
  assert.match(morphSource, /"--coin-scroll": scroll/);
  // Parallax: skipped on touch-only devices, rAF-throttled, sets tilt vars on the stack.
  assert.match(morphSource, /window\.matchMedia\("\(pointer: coarse\)"\)/);
  assert.match(morphSource, /window\.addEventListener\("pointermove", onMove/);
  assert.match(morphSource, /requestAnimationFrame\(\(\) => \{/);
  assert.match(morphSource, /setProperty\("--coin-ry"/);
  assert.match(morphSource, /setProperty\("--coin-rx"/);
  // The parallax effect is skipped under reduced motion.
  assert.match(morphSource, /if \(reducedMotion\) return;/);
});

test("Fix 9 morph coins: reduced motion renders the final arrangement statically", () => {
  assert.match(morphSource, /useReducedMotion\(\)/);
  assert.match(morphSource, /morphCoinsStatic/);
  assert.match(css, /\.morphCoinsStatic \{\s*--coin-tilt: 62deg;/);
  assert.match(
    css,
    /\.morphCoinsStatic \.morphCoinsFloat,\s*\.morphCoinsStatic \.morphCoinsSpin,\s*\.morphCoinsStatic \.morphCoin,\s*\.morphCoinsStatic \.morphCoinFace::after \{\s*animation: none;/,
  );
  // Media query kills the stack animations before hydration too.
  const reduceAt = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(reduceAt > -1);
  const reduceBlock = css.slice(reduceAt);
  assert.match(
    reduceBlock,
    /\.morphCoinsFloat,\s*\.morphCoinsSpin,\s*\.morphCoin,\s*\.morphCoinFace::after \{\s*animation: none;/,
  );
});

test("Fix 9 morph coins: staging untouched — coins → donut → trophy by scroll progress", () => {
  // The three stage opacities and their fade windows are unchanged.
  assert.match(morphSource, /const coinsOpacity = 1 - fade\(0\.18, 0\.4\)/);
  assert.match(
    morphSource,
    /const donutOpacity = fade\(0\.28, 0\.45\) \* \(1 - fade\(0\.62, 0\.78\)\)/,
  );
  assert.match(morphSource, /const trophyOpacity = fade\(0\.66, 0\.85\)/);
  assert.match(morphSource, /Coins — every rupee in/);
  assert.match(morphSource, /Portfolio — every rupee invested/);
  assert.match(morphSource, /Goal — every rupee with a job/);
  const html = render(createElement(HeroMorph, { holdings }));
  assert.match(html, /A stack of rupee coins/);
  assert.match(html, /Portfolio allocation donut/);
  assert.match(html, /Goal trophy/);
});

test("Fix 9 morph coins: palette tokens only, no raw colours in the rules", () => {
  // 13 Dec 2026: the stack is brass now (Vivek: "as real as
  // possible"); its colours come from the --metal-* palette declared
  // once on .home, never as hex inside the coin rules.
  const morphCss = css.slice(
    css.indexOf("/* --- Hero morph coins, 3D stack"),
    css.indexOf(".morphDonut {"),
  );
  const otherHex = morphCss
    .replaceAll("#122d28", "")
    .match(/#[0-9a-fA-F]{3,8}/g);
  assert.equal(otherHex, null);
  for (const token of ["--metal-gold", "--metal-gold-edge"]) {
    assert.ok(morphCss.includes(token), `expected ${token} in morph coin CSS`);
  }
  assert.match(css, /\.home \{[^}]*--metal-gold: #e3b94e;/s);
});

test("Fix 9 hero money: perspective scene, coins + notes sway in 3D", () => {
  assert.match(css, /\.heroMoney \{[^}]*perspective: 900px/s);
  // The cluster itself tilts toward the cursor (JS parallax vars).
  assert.match(
    css,
    /\.heroMoney \{[^}]*rotateY\(calc\(var\(--money-px, 0\) \* 4deg\)\)/s,
  );
  assert.match(
    css,
    /\.heroMoney \{[^}]*rotateX\(calc\(var\(--money-py, 0\) \* -3deg\)\)/s,
  );
  // Coins sway in 3D at their own rate (rotateY oscillation — a full
  // flip would mirror the ₹ glyph, so the sway stays short of
  // edge-on); notes sway gently alongside.
  assert.match(css, /@keyframes hero-money-coin-sway/);
  const coinSway = css.slice(css.indexOf("@keyframes hero-money-coin-sway"));
  assert.match(coinSway, /rotateY\(-24deg\) rotateX\(8deg\)/);
  assert.match(coinSway, /rotateY\(24deg\) rotateX\(-8deg\)/);
  assert.match(
    css,
    /\.heroMoneyCoin \{[^}]*animation: hero-money-coin-sway calc\(var\(--money-float-duration\) \* 1\.7\)/s,
  );
  assert.match(css, /@keyframes hero-money-note-sway/);
  const noteSway = css.slice(css.indexOf("@keyframes hero-money-note-sway"));
  assert.match(noteSway, /rotateY\(-10deg\)/);
  assert.match(noteSway, /rotateY\(10deg\)/);
  assert.match(
    css,
    /\.heroMoneyNote \{[^}]*animation: hero-money-note-sway calc\(var\(--money-float-duration\) \* 1\.9\)/s,
  );
});

test("Fix 9 hero money: rAF mouse parallax + static reduced-motion state", () => {
  assert.match(moneySource, /window\.matchMedia\("\(pointer: coarse\)"\)/);
  assert.match(moneySource, /window\.addEventListener\("pointermove", onMove/);
  assert.match(moneySource, /requestAnimationFrame\(\(\) => \{/);
  assert.match(moneySource, /setProperty\(\s*"--money-px"/);
  assert.match(moneySource, /setProperty\(\s*"--money-py"/);
  assert.match(moneySource, /if \(reducedMotion\) return;/);
  // The sway + cluster tilt go static with the pop + float (separate
  // rules so the Fix 3 static rules keep their exact shape).
  assert.match(
    css,
    /\.heroMoneyStatic \.heroMoneyCoin,\s*\.heroMoneyStatic \.heroMoneyNote \{\s*animation: none;/,
  );
  assert.match(css, /\.heroMoneyStatic \{\s*transform: none;/);
  const reduceAt = css.indexOf("@media (prefers-reduced-motion: reduce)");
  const reduceBlock = css.slice(reduceAt);
  assert.match(
    reduceBlock,
    /\.heroMoneyCoin,\s*\.heroMoneyNote \{\s*animation: none;/,
  );
  // The layer still renders its currency pieces (3 notes x2
  // denominations + 4 coin centres = ten ₹ glyphs).
  const html = render(createElement(HeroMoney));
  assert.equal(html.match(/₹/g)?.length, 10);
});

test("Follow-up fix (1 Dec 2026): coin-stack section filled — bigger stack, doodle behind, shorter scroll", () => {
  // The 220px stack in a 300vh wrap read as a small stack in a very
  // tall, otherwise empty section.
  assert.match(css, /\.morphWrap \{\s*height: 240vh;/);
  assert.match(css, /\.morphCoins \{[^}]*width: min\(300px, 86vw\);/s);
  assert.match(css, /\.morphCoin \{[^}]*width: 150px;/s);
  assert.match(css, /\.morphCoinFace \{[^}]*font-size: 3\.75rem;/s);
  // The Fix 6 doodle tile at canvas tone fills the stage behind
  // the stack.
  assert.match(morphSource, /DoodlePattern tone="canvas"/);
  assert.match(morphSource, /import DoodlePattern from "\.\/landing-doodle"/);
  const html = render(createElement(HeroMorph, { holdings }));
  assert.ok((html.match(/data-testid="doodle-pattern"/g) ?? []).length >= 1);
  assert.match(html, /A stack of rupee coins/);
});
