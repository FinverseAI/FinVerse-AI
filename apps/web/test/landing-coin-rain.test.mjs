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
const CoinRain = (await import("../app/(module-one)/landing-rain.tsx")).default;
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);
const morphSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-hero.tsx"),
  "utf8",
);
const rainSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-rain.tsx"),
  "utf8",
);

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

const holdings = [
  { symbol: "RELIANCE.NS", value: 100 },
  { symbol: "INFY.NS", value: 50 },
];

// Note: the test loader stubs CSS modules as `export default {}`, so
// class names render as "undefined" in the SSR HTML — structure is
// asserted from source, values (inline custom props, ₹ glyphs) from
// the HTML, the way the existing morph tests do it.

test("Volt Coin Rain (1 Dec 2026): 30 rain nodes, 15 per gutter, ~60/25/15 mix", () => {
  // Two gutters of 15, each built from its own seed.
  assert.match(rainSource, /Array\.from\(\{ length: 15 \}/);
  assert.match(rainSource, /buildGutter\(20261201\)/);
  assert.match(rainSource, /buildGutter\(20261202\)/);
  assert.match(rainSource, /renderGutter\(left, styles\.rainGutterLeft\)/);
  assert.match(rainSource, /renderGutter\(right, styles\.rainGutterRight\)/);
  // Mix per gutter: 9 coins, 4 candles, 2 notes (60/27/13) — and the
  // first four are mixed, so the reduced-motion scatter is mixed too.
  assert.match(
    rainSource,
    /i === 3 \|\| i === 11 \? "note" : i % 4 === 2 \? "candle" : "coin"/,
  );
  // Rendered: 30 items, each carrying the randomised custom props the
  // keyframes read (counted from the inline style attributes).
  const html = render(createElement(CoinRain, { heroOpacity: 1 }));
  for (const prop of [
    "--x:",
    "--dur:",
    "--delay:",
    "--size:",
    "--spin:",
    "--rest:",
  ]) {
    assert.equal((html.match(new RegExp(prop, "g")) ?? []).length, 30, prop);
  }
  // Durations 1.2–2.2s, delays negative (rain already mid-fall on load).
  const durs = [...html.matchAll(/--dur:([0-9.]+)s/g)].map((m) => Number(m[1]));
  assert.equal(durs.length, 30);
  assert.ok(
    durs.every((d) => d >= 1.2 && d <= 2.2),
    `durations out of range: ${durs}`,
  );
  const delays = [...html.matchAll(/--delay:(-?[0-9.]+)s/g)].map((m) =>
    Number(m[1]),
  );
  assert.equal(delays.length, 30);
  assert.ok(
    delays.every((d) => d <= 0 && d >= -2.4),
    `delays out of range: ${delays}`,
  );
  // ₹ glyphs: 18 coins + 4 notes + 1 hero coin = 23 (candles carry none).
  assert.equal(html.match(/₹/g)?.length, 23);
  // Deterministic: two renders produce identical rain (seeded PRNG,
  // so SSR and hydration agree — Math.random() would differ).
  const again = render(createElement(CoinRain, { heroOpacity: 1 }));
  assert.equal(html, again);
});

test("Volt Coin Rain: gutters never cross the centre clear-zone or the caption band", () => {
  assert.match(css, /\.rainGutter \{[^}]*width: 33%;/s);
  assert.match(css, /\.rainGutterLeft \{\s*left: 0;/);
  assert.match(css, /\.rainGutterRight \{\s*right: 0;/);
  // The whole field is decorative and never intercepts clicks.
  assert.match(css, /\.rain \{[^}]*pointer-events: none;/s);
  assert.match(css, /\.rain \{[^}]*overflow: hidden;/s);
  assert.match(rainSource, /aria-hidden="true"/);
  // The bottom-fade mask thins the rain out well above the caption
  // band (the caption sits at bottom 8vh).
  const gutterCss = css.slice(css.indexOf(".rainGutter {"));
  assert.match(
    gutterCss,
    /mask-image: linear-gradient\(\s*to bottom,\s*transparent 0,\s*black 10%,\s*black 72%,\s*transparent 90%\s*\)/,
  );
  // The rain renders after the stages in the morph, so the
  // coins-stage ₹ count (5) the Fix 9 test slices is untouched.
  const html = render(createElement(HeroMorph, { holdings }));
  const coinsStage = html.slice(
    html.indexOf("--coin-scroll"),
    html.indexOf("Portfolio allocation donut"),
  );
  assert.equal(coinsStage.match(/₹/g)?.length, 5);
  assert.ok(
    morphSource.indexOf("<CoinRain heroOpacity={coinsOpacity} />") >
      morphSource.indexOf("<Trophy />"),
  );
});

test("Volt Coin Rain: one fall keyframe + one flip keyframe, transform/opacity only", () => {
  assert.match(css, /@keyframes rain-fall/);
  const fall = css.slice(css.indexOf("@keyframes rain-fall"));
  assert.match(fall, /transform: translateY\(-6rem\)/);
  assert.match(fall, /transform: translateY\(105vh\)/);
  // Fallen coins fade above the floor line.
  assert.match(fall, /88% \{\s*opacity: 1;\s*\}/);
  assert.match(
    fall,
    /to \{\s*transform: translateY\(105vh\);\s*opacity: 0;\s*\}/,
  );
  assert.match(
    css,
    /\.rainItem \{[^}]*animation: rain-fall var\(--dur, 1\.8s\) linear infinite;/s,
  );
  assert.match(css, /@keyframes rain-flip/);
  const flip = css.slice(css.indexOf("@keyframes rain-flip"));
  assert.match(flip, /transform: rotateY\(0deg\)/);
  assert.match(flip, /transform: rotateY\(var\(--spin, 360deg\)\)/);
  assert.match(
    css,
    /\.rainFlip \{[^}]*animation: rain-flip var\(--dur, 1\.8s\) linear infinite;/s,
  );
  // No top/left animation in the rain keyframes — transform only.
  // (Scoped per keyframe block: a bare [^@] span would run past the
  // block into the settle glow's left/top.)
  const fallBlock = css.slice(
    css.indexOf("@keyframes rain-fall"),
    css.indexOf("@keyframes rain-flip"),
  );
  const flipBlock = css.slice(
    css.indexOf("@keyframes rain-flip"),
    css.indexOf(".rainItemCoin {"),
  );
  const heroBlock = css.slice(
    css.indexOf("@keyframes rain-hero"),
    css.indexOf("/* The stack's settle dip"),
  );
  for (const block of [fallBlock, flipBlock, heroBlock]) {
    assert.doesNotMatch(block, /(^|[\s{])(top|left):/);
  }
});

test("Volt Coin Rain: hero coin arcs in every 6s, lands, stack dips + glows", () => {
  assert.match(
    css,
    /\.rainHeroCoin \{[^}]*animation: rain-hero 6s ease-in-out infinite;/s,
  );
  const hero = css.slice(css.indexOf("@keyframes rain-hero"));
  // Arcs in from the right gutter, up over the stack…
  assert.match(
    hero,
    /transform: translate\(38vw, 24vh\) rotate\(-120deg\) scale\(0\.7\);/,
  );
  assert.match(
    hero,
    /transform: translate\(7vw, -7vh\) rotate\(240deg\) scale\(1\);/,
  );
  // …lands on the top coin at 52%, squash-bounces at 55%, settles…
  assert.match(
    hero,
    /52% \{\s*transform: translate\(0, 0\) rotate\(360deg\) scale\(1\);/,
  );
  assert.match(
    hero,
    /55% \{\s*transform: translate\(0, 3px\) rotate\(360deg\) scale\(1, 0\.9\);/,
  );
  // …then fades as it joins the stack.
  assert.match(
    hero,
    /76%,\s*100% \{\s*transform: translate\(0, 0\) rotate\(360deg\) scale\(1\);\s*opacity: 0;\s*\}/,
  );
  // The stack dips 2–3px just after the landing, the glow peaks after that.
  assert.match(css, /@keyframes morph-coins-settle/);
  const settle = css.slice(css.indexOf("@keyframes morph-coins-settle"));
  assert.match(settle, /54% \{\s*transform: translateY\(3px\);\s*\}/);
  assert.match(css, /@keyframes morph-settle-glow/);
  const glow = css.slice(css.indexOf("@keyframes morph-settle-glow"));
  // Fix round 2: the 0.55 peak did not read live — stronger, held peak.
  assert.match(glow, /56%,\s*64% \{\s*opacity: 0\.85;\s*\}/);
  // The dip rides the stack's outer wrapper; the glow sits behind
  // the stack inside the coins stage.
  assert.match(morphSource, /styles\.morphCoinsSettle/);
  assert.match(morphSource, /styles\.morphSettleGlow/);
  assert.match(
    morphSource,
    /<span className=\{styles\.morphSettleGlow\} aria-hidden="true" \/>/,
  );
  // The hero coin fades with the coins stage (heroOpacity), while the
  // ambient rain keeps falling through donut and trophy.
  assert.match(morphSource, /<CoinRain heroOpacity=\{coinsOpacity\} \/>/);
  assert.match(rainSource, /heroOpacity: number/);
  assert.match(rainSource, /style=\{\{ opacity: heroOpacity \}\}/);
});

test("Volt Coin Rain: paused off-screen, fewer nodes on mobile", () => {
  assert.match(rainSource, /new IntersectionObserver\(/);
  assert.match(rainSource, /setPaused\(!first\.isIntersecting\)/);
  assert.match(
    css,
    /\.rainPaused \.rainItem,\s*\.rainPaused \.rainFlip,\s*\.rainPaused \.rainHeroCoin \{\s*animation-play-state: paused;/,
  );
  const mobile = css.slice(css.indexOf("@media (max-width: 767px)"));
  assert.match(mobile, /\.rainGutter \{\s*width: 11%;/);
  assert.match(
    mobile,
    /\.rainGutter \.rainItem:nth-child\(n \+ 9\) \{\s*display: none;/,
  );
  assert.match(mobile, /\.rainHero \{\s*width: 32px;/);
});

test("Coin Rain: real metal coins and paper notes, readable on both themes", () => {
  // 13 Dec 2026 (Vivek: "as animative and real as possible"): brass
  // coins (every third steel) with milled-edge thickness, falling with
  // gravity; banknote-paper notes that flutter down slowly. Metal and
  // paper read on cream and forest alike, so the old light-theme
  // inversions for coins and notes are gone; candles keep theirs.
  assert.match(
    css,
    /\.rainItemCoin \.rainFlip \{[^}]*--face: var\(--metal-gold\);[^}]*transform-style: preserve-3d;/s,
  );
  assert.match(
    css,
    /\.rainItemCoin:nth-child\(3n\) \.rainFlip \{[^}]*--face: var\(--metal-silver\);/s,
  );
  assert.match(
    css,
    /\.rainItemCoin \.rainFlip::before,\s*\.rainItemCoin \.rainFlip::after \{[^}]*repeating-conic-gradient/s,
  );
  assert.match(
    css,
    /\.rainItemCoin \{\s*animation-timing-function: cubic-bezier/,
  );
  assert.match(
    css,
    /\.rainItemNote \{\s*animation-duration: calc\(var\(--dur, 1\.8s\) \* 2\.6\);/,
  );
  assert.match(
    css,
    /\.rainItemNote \.rainFlip \{[^}]*--note-a: var\(--note-500-a\);[^}]*animation: rain-flutter/s,
  );
  assert.match(css, /@keyframes rain-flutter/);
  assert.doesNotMatch(css, /\[data-theme="light"\] \.rainItemCoin \.rainFlip/);
  assert.doesNotMatch(css, /\[data-theme="light"\] \.rainItemNote \.rainFlip/);
  assert.match(
    css,
    /\.rainItemCandle \.rainFlip \{[^}]*background: var\(--color-fv-volt\);/s,
  );
  assert.match(
    css,
    /\[data-theme="light"\] \.rainItemCandle \.rainFlip \{[^}]*background: #122d28;/s,
  );
  // Palette tokens only: no raw colours in the rain CSS.
  const rainCss = css.slice(
    css.indexOf("/* --- Hero morph coin rain"),
    css.indexOf(
      "@media (prefers-reduced-motion: reduce)",
      css.indexOf("/* --- Hero morph coin rain"),
    ),
  );
  const otherHex = rainCss
    .replaceAll("#122d28", "")
    .match(/#[0-9a-fA-F]{3,8}/g);
  assert.equal(otherHex, null);
});

test("Volt Coin Rain: reduced motion freezes to a static scatter", () => {
  const reduceAt = css.indexOf("@media (prefers-reduced-motion: reduce)");
  const reduceBlock = css.slice(reduceAt);
  assert.match(
    reduceBlock,
    /\.rainItem,\s*\.rainFlip,\s*\.rainHeroCoin,\s*\.morphCoinsSettle \{\s*animation: none;/,
  );
  assert.match(reduceBlock, /\.rainItem \{\s*top: var\(--rest\);/);
  assert.match(reduceBlock, /\.rainHero \{\s*display: none;/);
  // ~8 coins stay visible (first 4 per gutter).
  assert.match(
    reduceBlock,
    /\.rainGutter \.rainItem:nth-child\(n \+ 5\) \{\s*display: none;/,
  );
  // The JS static class kills the settle dip too.
  assert.match(
    css,
    /\.morphCoinsStatic\.morphCoinsSettle \{\s*animation: none;/,
  );
});
