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
const VaultToy = (await import("../app/(module-one)/landing-vault.tsx"))
  .default;
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);
const vaultSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-vault.tsx"),
  "utf8",
);
const landingSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-page.tsx"),
  "utf8",
);

// The Fix 12 vault CSS, sliced out so the token check is scoped.
const vaultCss = css.slice(
  css.indexOf("/* --- Fix 12 — live bank vault"),
  css.indexOf("/* --- Proof strip"),
);

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("Fix 12 vault: renders the live vault — dial, door, glow, ten ₹ coins", () => {
  const html = render(createElement(VaultToy));
  assert.match(
    html,
    /A live bank vault: the dial turns, the door swings open and rupee coins drop in/,
  );
  // Seven settled pile coins + three dropping coins, each one ₹.
  assert.equal(html.match(/₹/g)?.length, 10);
  // The svg carries the gradients the glow + halo need.
  assert.match(html, /vault-glow/);
  assert.match(html, /vault-halo/);
});

test("Fix 12 vault: animated parts wired in the source, door last (covers the interior shut)", () => {
  // The tsx-loader stubs CSS modules to {}, so class names are
  // asserted on the source, like the Fix 9 nesting test.
  for (const name of [
    "vaultDial",
    "vaultDoor",
    "vaultGlow",
    "vaultHalo",
    "vaultPile",
    "vaultDropA",
    "vaultDropB",
    "vaultDropC",
  ]) {
    assert.ok(
      vaultSource.includes(`styles.${name}`),
      `expected styles.${name} in the vault source`,
    );
  }
  // Paint order: halo behind, then body + cavity + glow, then the
  // dropping coins, the pile, and the door on top — scoped to the
  // animated return (StaticVault also uses <CoinPile />).
  const animated = vaultSource.slice(
    vaultSource.indexOf("export default function VaultToy()"),
  );
  for (const [outer, inner] of [
    ["styles.vaultHalo", "styles.vaultGlow"],
    ["styles.vaultGlow", "styles.vaultDropA"],
    ["styles.vaultDropC", "<CoinPile />"],
    ["<CoinPile />", "<VaultDoor />"],
  ]) {
    assert.ok(
      animated.indexOf(outer) < animated.indexOf(inner),
      `expected ${outer} before ${inner}`,
    );
  }
  // The dial lives on the door, so it swings with it.
  const doorAt = vaultSource.indexOf("function VaultDoor()");
  const dialAt = vaultSource.indexOf("<Dial />", doorAt);
  assert.ok(doorAt > -1 && dialAt > doorAt);
});

test("Fix 12 vault: bigger than the old static toy, with 3D perspective", () => {
  assert.match(css, /\.vault \{[^}]*max-width: 34rem/s);
  assert.match(css, /\.vault \{[^}]*perspective: 1000px/s);
  // The old 26rem toy stays for the shield / cash toys only.
  assert.match(css, /\.toy \{[^}]*max-width: 26rem/s);
});

test("Fix 12 vault: dial spins slowly for the whole 12s loop", () => {
  assert.match(css, /@keyframes vault-dial-spin/);
  const spin = css.slice(css.indexOf("@keyframes vault-dial-spin"));
  assert.match(spin, /rotateZ\(0deg\)/);
  assert.match(spin, /rotateZ\(360deg\)/);
  assert.match(
    css,
    /\.vaultDial \{[^}]*transform-box: fill-box[^}]*transform-origin: center[^}]*animation: vault-dial-spin 12s linear infinite/s,
  );
});

test("Fix 12 vault: door swings open on its left hinge, holds, swings shut", () => {
  assert.match(
    css,
    /\.vaultDoor \{[^}]*transform-box: fill-box[^}]*transform-origin: left center[^}]*animation: vault-door-swing 12s ease-in-out infinite/s,
  );
  assert.match(css, /@keyframes vault-door-swing/);
  const swing = css.slice(css.indexOf("@keyframes vault-door-swing"));
  // Closed at the loop start and end, open through the middle.
  assert.match(swing, /0%,\s*10% \{\s*transform: rotateY\(0deg\);/);
  assert.match(swing, /28%,\s*56% \{\s*transform: rotateY\(-72deg\);/);
  assert.match(swing, /74%,\s*100% \{\s*transform: rotateY\(0deg\);/);
});

test("Fix 12 vault: volt glow + halo brighten while the door is open", () => {
  assert.match(
    css,
    /\.vaultGlow \{[^}]*animation: vault-glow 12s ease-in-out infinite/s,
  );
  assert.match(
    css,
    /\.vaultHalo \{[^}]*animation: vault-halo 12s ease-in-out infinite/s,
  );
  const glow = css.slice(css.indexOf("@keyframes vault-glow"));
  assert.match(glow, /opacity: 0\.15/);
  assert.match(glow, /opacity: 0\.55/);
  const halo = css.slice(css.indexOf("@keyframes vault-halo"));
  assert.match(halo, /opacity: 0\.1/);
  assert.match(halo, /opacity: 0\.3/);
  // The pile settles with a small scale pulse as the coins land.
  assert.match(css, /@keyframes vault-pile-settle/);
  const settle = css.slice(css.indexOf("@keyframes vault-pile-settle"));
  assert.match(settle, /transform: scale\(1\.06\)/);
});

test("Fix 12 vault: three coins drop in staggered while the door is open", () => {
  for (const drop of ["a", "b", "c"]) {
    assert.match(
      css,
      new RegExp(
        `\\.vaultDrop${drop.toUpperCase()} \\{[^}]*animation: vault-coin-drop-${drop} 12s ease-in infinite`,
      ),
    );
    assert.match(css, new RegExp(`@keyframes vault-coin-drop-${drop}`));
  }
  // Each coin falls the full cavity height onto the pile, then fades
  // as the door closes (the closing door hides the reset).
  for (const drop of ["a", "b", "c"]) {
    const frames = css.slice(css.indexOf(`@keyframes vault-coin-drop-${drop}`));
    assert.match(frames, /transform: translateY\(148px\)/);
    assert.match(frames, /opacity: 0/);
  }
  // Staggered windows: A lands first, then B, then C.
  const aAt = vaultCss.indexOf("@keyframes vault-coin-drop-a");
  const bAt = vaultCss.indexOf("@keyframes vault-coin-drop-b");
  const cAt = vaultCss.indexOf("@keyframes vault-coin-drop-c");
  assert.ok(aAt < bAt && bAt < cAt);
  const aFrames = vaultCss.slice(aAt, bAt);
  const bFrames = vaultCss.slice(bAt, cAt);
  const cFrames = vaultCss.slice(cAt);
  assert.match(aFrames, /32%/);
  assert.match(bFrames, /38%/);
  assert.match(cFrames, /44%/);
});

test("Fix 12 vault: transform / opacity only — no layout animation", () => {
  for (const name of [
    "vault-dial-spin",
    "vault-door-swing",
    "vault-glow",
    "vault-halo",
    "vault-pile-settle",
    "vault-coin-drop-a",
    "vault-coin-drop-b",
    "vault-coin-drop-c",
  ]) {
    const start = vaultCss.indexOf(`@keyframes ${name}`);
    assert.ok(start > -1, `expected @keyframes ${name}`);
    // Up to the next keyframes block (or the static rules).
    const next = vaultCss.indexOf("@keyframes", start + 1);
    const block = vaultCss.slice(
      start,
      next === -1 ? vaultCss.indexOf(".vaultStatic") : next,
    );
    for (const layout of ["width:", "height:", "top:", "left:", "margin"]) {
      assert.ok(!block.includes(layout), `${name} animates ${layout}`);
    }
  }
});

test("Fix 12 vault: reduced motion renders the static vault, door open", () => {
  assert.match(vaultSource, /useReducedMotion\(\)/);
  assert.match(vaultSource, /if \(reducedMotion\) return <StaticVault \/>/);
  assert.match(vaultSource, /function StaticVault\(\)/);
  assert.match(
    vaultSource,
    /A bank vault with its door open, rupee coins inside/,
  );
  // The static door is a flat slab on the hinge, not an animation.
  assert.match(vaultSource, /translate\(64 56\) scale\(0\.32 1\)/);
  // Static class kills every loop animation and pins the glow on.
  assert.match(
    css,
    /\.vaultStatic \.vaultDial,\s*\.vaultStatic \.vaultDoor,\s*\.vaultStatic \.vaultGlow,\s*\.vaultStatic \.vaultHalo,\s*\.vaultStatic \.vaultPile,\s*\.vaultStatic \.vaultDropA,\s*\.vaultStatic \.vaultDropB,\s*\.vaultStatic \.vaultDropC \{\s*animation: none;/,
  );
  assert.match(css, /\.vaultStatic \.vaultGlow \{\s*opacity: 0\.55;/);
  // Media query kills the loop before hydration too.
  const reduceAt = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(reduceAt > -1);
  const reduceBlock = css.slice(reduceAt);
  assert.match(
    reduceBlock,
    /\.vaultDial,\s*\.vaultDoor,\s*\.vaultGlow,\s*\.vaultHalo,\s*\.vaultPile,\s*\.vaultDropA,\s*\.vaultDropB,\s*\.vaultDropC \{\s*animation: none;/,
  );
});

test("Fix 12 vault: Forest & Volt tokens only, no new colours", () => {
  // The CSS slice carries only the coin glyph's forest fill; the
  // volt / sage strokes live on the SVG attributes in the source.
  const otherHex = vaultCss
    .replaceAll("#122d28", "")
    .match(/#[0-9a-fA-F]{3,8}/g);
  assert.equal(otherHex, null);
  const sourceHex = vaultSource
    .replaceAll("#1A3A33", "")
    .replaceAll("#122D28", "")
    .match(/#[0-9a-fA-F]{3,8}/g);
  assert.equal(sourceHex, null);
  for (const token of ["--color-fv-volt", "--color-fv-sage"]) {
    assert.ok(vaultSource.includes(token), `expected ${token} in vault source`);
  }
});

test("Fix 12 vault: landing page uses the new vault, old static toy gone", () => {
  assert.match(landingSource, /import VaultToy from "\.\/landing-vault";/);
  assert.match(landingSource, /toy: <VaultToy \/>,/);
  assert.ok(
    !landingSource.includes("function VaultToy()"),
    "the inline static VaultToy must be gone",
  );
  assert.ok(
    !landingSource.includes("A vault holding a goal"),
    "the old static aria-label must be gone",
  );
});
