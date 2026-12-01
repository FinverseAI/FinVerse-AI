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
const ShieldToy = (await import("../app/(module-one)/landing-shield.tsx"))
  .default;
const CashToy = (await import("../app/(module-one)/landing-cash.tsx")).default;
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);
const shieldSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-shield.tsx"),
  "utf8",
);
const cashSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-cash.tsx"),
  "utf8",
);
const landingSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-page.tsx"),
  "utf8",
);

// The Fix 12 follow-up toy CSS, sliced out so the token check is scoped.
const toysCss = css.slice(
  css.indexOf("/* --- Fix 12 follow-up (1 Dec 2026) — the shield"),
  css.indexOf("/* --- Proof strip"),
);

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("Fix 12 follow-up shield: renders the lock, the glow and the check", () => {
  const html = render(createElement(ShieldToy));
  assert.match(
    html,
    /A padlock and shield: the shackle snaps shut, the shield glows, and a check draws in/,
  );
  // The svg carries the volt glow gradient.
  assert.match(html, /shield-glow/);
  // The shackle, the lock body and the volt dot are all present.
  assert.match(html, /M144 116v-16a16 16 0 0 1 32 0v16/);
  assert.match(html, /x="136" y="116" width="48" height="40"/);
  assert.match(html, /cx="160" cy="134" r="5"/);
  // The check sits below the lock, inside the inner shield.
  assert.match(html, /M142 186l12 12 24-24/);
});

test("Fix 12 follow-up cash: renders three stacks and the hopping coin", () => {
  const html = render(createElement(CashToy));
  assert.match(
    html,
    /Stacks of cash climbing like steps, with a rupee coin hopping up them/,
  );
  // Three stack ₹ glyphs + the coin's ₹.
  assert.equal(html.match(/₹/g)?.length, 4);
  // The stacks climb like stairs: 72px right, 34px higher each step.
  assert.match(html, /translate\(48 150\)/);
  assert.match(html, /translate\(120 116\)/);
  assert.match(html, /translate\(192 82\)/);
});

test("Fix 12 follow-up: animated parts wired in the source", () => {
  // The tsx-loader stubs CSS modules to {}, so class names are
  // asserted on the source, like the Fix 12 vault test.
  for (const name of [
    "shieldGlow",
    "shieldPulse",
    "shieldShackle",
    "shieldCheck",
  ]) {
    assert.ok(
      shieldSource.includes(`styles.${name}`),
      `expected styles.${name} in the shield source`,
    );
  }
  for (const name of ["cashStack0", "cashStack1", "cashStack2", "cashCoin"]) {
    assert.ok(
      cashSource.includes(`styles.${name}`),
      `expected styles.${name} in the cash source`,
    );
  }
  // The animated wrapper <g> stays separate from the positioned inner
  // <g> — a CSS transform on the same element would override its
  // translate attribute.
  assert.match(cashSource, /<g key=\{stack\.x\} className=\{stack\.cls\}>/);
  assert.match(
    cashSource,
    /<g transform=\{`translate\(\$\{stack\.x\} \$\{stack\.y\}\)`}>/,
  );
});

test("Fix 12 follow-up shield: shackle snaps shut, glow pulses, check draws in", () => {
  assert.match(css, /@keyframes shield-shackle-snap/);
  const snap = css.slice(css.indexOf("@keyframes shield-shackle-snap"));
  // Open at the loop start, shut by 6%, shut through the loop.
  assert.match(snap, /0% \{\s*transform: rotate\(-32deg\);/);
  assert.match(snap, /6%,\s*90% \{\s*transform: rotate\(0deg\);/);
  assert.match(
    css,
    /\.shieldShackle \{[^}]*transform-box: fill-box[^}]*transform-origin: left bottom[^}]*animation: shield-shackle-snap 6s ease-in-out infinite/s,
  );
  // The glow peaks just after the snap, then settles dim.
  // Fix round 2: the 0.28 peak did not read live — stronger pulse.
  assert.match(css, /@keyframes shield-glow-pulse/);
  const glow = css.slice(css.indexOf("@keyframes shield-glow-pulse"));
  assert.match(glow, /14% \{[^}]*opacity: 0\.6;/);
  assert.match(glow, /30%,\s*90% \{\s*opacity: 0\.18;/);
  // The shield gives a small settle pulse at the snap.
  assert.match(css, /@keyframes shield-pulse/);
  const pulse = css.slice(css.indexOf("@keyframes shield-pulse"));
  assert.match(pulse, /14% \{\s*transform: scale\(1\.025\);/);
  // The check draws in after the snap and fades before the loop ends.
  assert.match(css, /@keyframes shield-check-draw/);
  const draw = css.slice(css.indexOf("@keyframes shield-check-draw"));
  assert.match(draw, /stroke-dashoffset: 52;/);
  assert.match(draw, /28%,\s*80% \{\s*stroke-dashoffset: 0;\s*opacity: 1;/);
  assert.match(draw, /92%,\s*100% \{\s*stroke-dashoffset: 0;\s*opacity: 0;/);
});

test("Fix 12 follow-up cash: stacks build one by one, coin hops up the steps", () => {
  for (const [stack, rise] of [
    ["cashStack0", "cash-stack-rise-a"],
    ["cashStack1", "cash-stack-rise-b"],
    ["cashStack2", "cash-stack-rise-c"],
  ]) {
    assert.match(
      css,
      new RegExp(
        `\\.${stack} \\{[^}]*animation: ${rise} 6s ease-in-out infinite`,
      ),
    );
    assert.match(css, new RegExp(`@keyframes ${rise}`));
  }
  // Each stack rises from below and settles with a small bounce.
  for (const rise of [
    "cash-stack-rise-a",
    "cash-stack-rise-b",
    "cash-stack-rise-c",
  ]) {
    const frames = css.slice(css.indexOf(`@keyframes ${rise}`));
    assert.match(frames, /transform: translateY\(28px\);/);
    assert.match(frames, /transform: translateY\(-4px\);/);
  }
  // Staggered windows: the lowest step builds first, the top step last.
  const aFrames = toysCss.slice(
    toysCss.indexOf("@keyframes cash-stack-rise-a"),
    toysCss.indexOf("@keyframes cash-stack-rise-b"),
  );
  const bFrames = toysCss.slice(
    toysCss.indexOf("@keyframes cash-stack-rise-b"),
    toysCss.indexOf("@keyframes cash-stack-rise-c"),
  );
  const cFrames = toysCss.slice(
    toysCss.indexOf("@keyframes cash-stack-rise-c"),
  );
  assert.match(aFrames, /12% \{\s*transform: translateY\(0\);/);
  assert.match(bFrames, /20% \{\s*transform: translateY\(0\);/);
  assert.match(cFrames, /28% \{\s*transform: translateY\(0\);/);
  // The coin hops the three stack tops, squashing on each landing,
  // and rests on the top step.
  assert.match(css, /@keyframes cash-coin-hop/);
  const hop = css.slice(css.indexOf("@keyframes cash-coin-hop"));
  assert.match(hop, /transform: translate\(86px, 112px\);/);
  assert.match(
    hop,
    /transform: translate\(158px, 78px\) scale\(1\.12, 0\.88\);/,
  );
  assert.match(
    hop,
    /transform: translate\(230px, 44px\) scale\(1\.12, 0\.88\);/,
  );
  assert.match(
    hop,
    /72%,\s*85% \{\s*transform: translate\(230px, 44px\) scale\(1\);/,
  );
});

test("Fix 12 follow-up: transform / opacity only — no layout animation", () => {
  for (const name of [
    "shield-glow-pulse",
    "shield-pulse",
    "shield-shackle-snap",
    "shield-check-draw",
    "cash-stack-rise-a",
    "cash-stack-rise-b",
    "cash-stack-rise-c",
    "cash-coin-hop",
  ]) {
    const start = toysCss.indexOf(`@keyframes ${name}`);
    assert.ok(start > -1, `expected @keyframes ${name}`);
    const next = toysCss.indexOf("@keyframes", start + 1);
    const block = toysCss.slice(
      start,
      next === -1 ? toysCss.indexOf(".shieldStatic") : next,
    );
    for (const layout of ["width:", "height:", "top:", "left:", "margin"]) {
      assert.ok(!block.includes(layout), `${name} animates ${layout}`);
    }
  }
});

test("Fix 12 follow-up: reduced motion renders the locked / built states statically", () => {
  assert.match(shieldSource, /useReducedMotion\(\)/);
  assert.match(shieldSource, /styles\.shieldStatic/);
  assert.match(cashSource, /useReducedMotion\(\)/);
  assert.match(cashSource, /styles\.cashStatic/);
  // Static classes kill every loop animation and pin the end states.
  assert.match(
    css,
    /\.shieldStatic \.shieldGlow,\s*\.shieldStatic \.shieldPulse,\s*\.shieldStatic \.shieldShackle,\s*\.shieldStatic \.shieldCheck \{\s*animation: none;/,
  );
  assert.match(css, /\.shieldStatic \.shieldGlow \{\s*opacity: 0\.08;/);
  assert.match(
    css,
    /\.shieldStatic \.shieldCheck \{\s*stroke-dashoffset: 0;\s*opacity: 1;/,
  );
  assert.match(
    css,
    /\.cashStatic \.cashStack0,\s*\.cashStatic \.cashStack1,\s*\.cashStatic \.cashStack2,\s*\.cashStatic \.cashCoin \{\s*animation: none;/,
  );
  assert.match(
    css,
    /\.cashStatic \.cashCoin \{\s*transform: translate\(230px, 44px\);\s*opacity: 1;/,
  );
  // Media query kills the loops before hydration too.
  const reduceAt = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(reduceAt > -1);
  const reduceBlock = css.slice(reduceAt);
  assert.match(
    reduceBlock,
    /\.shieldGlow,\s*\.shieldPulse,\s*\.shieldShackle,\s*\.shieldCheck,\s*\.cashStack0,\s*\.cashStack1,\s*\.cashStack2,\s*\.cashCoin \{\s*animation: none;/,
  );
});

test("Fix 12 follow-up: Forest & Volt tokens only, no new colours", () => {
  const otherHex = toysCss
    .replaceAll("#122d28", "")
    .match(/#[0-9a-fA-F]{3,8}/g);
  assert.equal(otherHex, null);
  // The toy sources use only the four brand literals the static toys used.
  for (const source of [shieldSource, cashSource]) {
    const other = source
      .replaceAll("#C7D3BA", "")
      .replaceAll("#F4F6F1", "")
      .replaceAll("#122D28", "")
      .replaceAll("#D5FC65", "")
      .match(/#[0-9a-fA-F]{3,8}/g);
    assert.equal(other, null);
  }
  assert.ok(
    shieldSource.includes("--color-fv-volt"),
    "expected the volt token in the shield glow gradient",
  );
});

test("Fix 12 follow-up: landing page uses the new toys, inline statics gone", () => {
  assert.match(landingSource, /import ShieldToy from "\.\/landing-shield";/);
  assert.match(landingSource, /import CashToy from "\.\/landing-cash";/);
  assert.match(landingSource, /toy: <ShieldToy \/>,/);
  assert.match(landingSource, /toy: <CashToy \/>,/);
  assert.ok(
    !landingSource.includes("function ShieldToy()"),
    "the inline static ShieldToy must be gone",
  );
  assert.ok(
    !landingSource.includes("function CashToy()"),
    "the inline static CashToy must be gone",
  );
  assert.ok(
    !landingSource.includes("A padlock and shield"),
    "the old static shield aria-label must be gone",
  );
  assert.ok(
    !landingSource.includes("Stacks of cash"),
    "the old static cash aria-label must be gone",
  );
});
