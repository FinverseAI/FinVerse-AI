import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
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
const DoodlePattern = (await import("../app/(module-one)/landing-doodle.tsx"))
  .default;
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);
const source = readFileSync(
  join(webRoot, "app/(module-one)/landing-doodle.tsx"),
  "utf8",
);
const doodleCss = css.slice(
  css.indexOf("/* --- Doodle pattern background"),
  css.indexOf("/* --- Hero morph"),
);

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("Fix 6 doodle: nine FinVerse line-art motifs in one 320 tile, decorative", () => {
  const html = render(createElement(DoodlePattern));
  assert.match(html, /data-testid="doodle-pattern"/);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /data-tone="canvas"/);
  // One 320×320 user-space tile, repeated by the <rect> fill.
  assert.match(html, /width="320"/);
  assert.match(html, /height="320"/);
  assert.match(html, /patternUnits="userSpaceOnUse"/);
  // Nine doodle groups, one per motif.
  assert.equal(html.match(/transform="translate\(/g)?.length, 9);
  // The ₹ glyph is the only mark on the coin — no amounts anywhere.
  assert.equal(html.match(/₹/g)?.length, 1);
  for (const motif of [
    "Candlestick chart",
    "₹ coin",
    "Piggy bank",
    "Wallet",
    "Pie chart",
    "Upward-trend arrow",
    "Calculator",
    "Vault / safe",
    "Target",
  ]) {
    assert.ok(source.includes(motif), `expected ${motif} in the tile`);
  }
});

test("Fix 6 doodle: each instance gets its own pattern id", () => {
  const html = render(
    createElement("div", null, [
      createElement(DoodlePattern, { key: "a", tone: "canvas" }),
      createElement(DoodlePattern, { key: "b", tone: "forest" }),
    ]),
  );
  const ids = [...html.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
  assert.ok(html.includes(`url(#${ids[0]})`));
  assert.ok(html.includes(`url(#${ids[1]})`));
  assert.match(html, /data-tone="forest"/);
});

test("Fix 11 doodle: hero + morph + tour demos + three panels + finale", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  const at = [...html.matchAll(/data-testid="doodle-pattern"/g)].map(
    (m) => m.index,
  );
  // Fix 11 extends the Fix 6 scope on purpose (Vivek: the tour
  // slides felt too empty): hero (canvas) + six demo frames
  // (canvas) + goals/security/payouts panels (forest/canvas/forest)
  // + finale (night) = 11 — and the follow-up fix (1 Dec 2026)
  // adds the morph stage (canvas) behind the coin stack, so 12.
  assert.equal(at.length, 12);
  assert.deepEqual(
    [...html.matchAll(/data-tone="([^"]+)"/g)].map((m) => m[1]),
    [
      "canvas",
      "canvas",
      "canvas",
      "canvas",
      "canvas",
      "canvas",
      "canvas",
      "canvas",
      "forest",
      "canvas",
      "forest",
      "night",
    ],
  );
  assert.ok(at[0] < html.indexOf('id="hero-heading"'));
  // The hero money layer still floats above the pattern in the hero.
  assert.ok(html.includes('data-testid="hero-money"'));
  assert.ok(at[0] < html.indexOf('data-testid="hero-money"'));
  // The morph pattern sits before the coins stage (first child of
  // the sticky stage, behind the stack); the six tour patterns sit
  // between the tour and the panels.
  const morphAt = html.indexOf("A stack of rupee coins");
  const tourAt = html.indexOf('id="tour"');
  const panelsAt = html.indexOf('id="goals-panel"');
  assert.ok(morphAt > -1 && tourAt > morphAt && panelsAt > tourAt);
  assert.ok(at[1] < morphAt);
  assert.ok(!at.some((i) => i > morphAt && i < tourAt));
  assert.equal(at.filter((i) => i > tourAt && i < panelsAt).length, 6);
  // The finale pattern sits before the final heading.
  assert.ok(at[11] < html.indexOf('id="start-heading"'));
});

test("Fix 6 doodle: behind content, pointer-events none, opacity ≤ 0.10", () => {
  assert.match(css, /\.doodle \{[^}]*position: absolute/s);
  assert.match(css, /\.doodle \{[^}]*inset: 0/s);
  assert.match(css, /\.doodle \{[^}]*pointer-events: none/s);
  // Every opacity in the doodle block is a barely-there value.
  const opacities = [...doodleCss.matchAll(/opacity: ([0-9.]+)/g)].map((m) =>
    Number(m[1]),
  );
  assert.ok(opacities.length >= 5, "expected an opacity per tone + variant");
  for (const value of opacities) {
    assert.ok(value > 0 && value <= 0.1, `opacity ${value} out of bounds`);
  }
  // Content stacks above the layer: hero container, panel inner,
  // finale inner — and the tour demo bar/body (Fix 11) — are
  // positioned (an absolute layer paints above non-positioned
  // content otherwise).
  assert.match(css, /\.heroContainer \{[^}]*position: relative/s);
  assert.match(css, /\.panelInner \{[^}]*position: relative/s);
  assert.match(css, /\.finaleInner \{[^}]*position: relative/s);
  assert.match(css, /\.demoBar \{[^}]*position: relative/s);
  assert.match(css, /\.demoBody \{[^}]*position: relative/s);
});

test("Fix 6 doodle: theme variants per surface, static, tokens only", () => {
  // Canvas tone flips ink → sage in dark; forest tone flips the other
  // way because the panel inverts in dark — and the dark forest tone
  // is the literal #122d28, since the ink token IS the off-white panel
  // background in dark; night stays sage always.
  assert.match(
    css,
    /\[data-theme="dark"\] \.doodleCanvas \{[^}]*color: var\(--color-fv-sage\)/s,
  );
  assert.match(css, /\.doodleForest \{[^}]*color: var\(--color-fv-sage\)/s);
  assert.match(
    css,
    /\[data-theme="dark"\] \.doodleForest \{[^}]*color: #122d28/s,
  );
  assert.match(css, /\.doodleNight \{[^}]*color: var\(--color-fv-sage\)/s);
  // Static: no animation or keyframes in the doodle rules (comments
  // stripped — the header comment mentions animation in prose).
  assert.doesNotMatch(
    doodleCss.replace(/\/\*[\s\S]*?\*\//g, ""),
    /animation|@keyframes/,
  );
  // No new colours: the only hex in the doodle rules (comments
  // stripped) is the #122d28 forest the hero CTAs / morph coins
  // already hardcode.
  assert.deepEqual(
    doodleCss.replace(/\/\*[\s\S]*?\*\//g, "").match(/#[0-9a-fA-F]{3,8}/g),
    ["#122d28"],
  );
  // And the component itself hardcodes no colour (its header comment
  // names the literal forest value in prose — strip comments first).
  assert.equal(
    source.replace(/\/\*[\s\S]*?\*\//g, "").match(/#[0-9a-fA-F]{3,8}/g),
    null,
  );
});

test("Fix 6 doodle: landing-only — nothing leaks to dashboard/planning", () => {
  const hits = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(tsx?|css)$/.test(entry)) {
        if (readFileSync(path, "utf8").includes("DoodlePattern")) {
          hits.push(path.replace(webRoot, ""));
        }
      }
    }
  };
  walk(join(webRoot, "app"));
  // Fix 11 extends the Fix 6 scope: the tour demos use the canvas
  // tone too — still landing-only, nothing on any app page.
  // Follow-up fix (1 Dec 2026): the hero morph stage uses the
  // canvas tone behind the coin stack too.
  assert.deepEqual(hits.sort(), [
    "/app/(module-one)/landing-doodle.tsx",
    "/app/(module-one)/landing-hero.tsx",
    "/app/(module-one)/landing-page.tsx",
    "/app/(module-one)/landing-tour.tsx",
  ]);
});
