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
const read = (file) =>
  readFileSync(join(webRoot, file), "utf8").replaceAll("\r\n", "\n");
const landingCss = read("app/(module-one)/landing.module.css");
const depthCss = landingCss.slice(
  landingCss.indexOf("13 Dec 2026 — depth layer"),
);
const pageSource = read("app/(module-one)/landing-page.tsx");
const depthSource = read("app/(module-one)/landing-depth.tsx");

const PricingCard = (
  await import("../app/(module-one)/landing-pricing-card.tsx")
).default;
const Coin3D = (await import("../app/(module-one)/landing-coin3d.tsx")).default;

test("Depth layer: mounted once on the landing page, with the coin and pricing card", () => {
  for (const name of ["<LandingDepth />", "<Coin3D />", "<PricingCard />"]) {
    assert.equal(pageSource.split(name).length - 1, 1, `expected one ${name}`);
  }
});

test("Depth layer: pricing card states the real price and nothing invented", () => {
  const html = renderToString(createElement(PricingCard));
  assert.match(html, /₹0/);
  assert.match(html, /no paid plan/);
  assert.match(html, /aria-pressed="false"/);
  for (const item of ["Budgets and bills", "Goals", "Alerts", "FinVerse AI"]) {
    assert.ok(html.includes(item), `expected ${item}`);
  }
  assert.doesNotMatch(html, /₹[1-9]/);
});

test("Depth layer: the coin is decorative", () => {
  const html = renderToString(createElement(Coin3D));
  assert.match(html, /^<div[^>]*aria-hidden="true"/);
});

test("Depth layer: content is never hidden and reduced motion goes flat", () => {
  // Item 15: the scroll entrance animates depth only, never opacity.
  const keyframes = depthCss.slice(
    depthCss.indexOf("@keyframes fv-depth-enter"),
    depthCss.indexOf("/* --- Spotlight"),
  );
  assert.doesNotMatch(keyframes, /opacity/);
  assert.match(depthCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(depthCss, /@media \(prefers-reduced-motion: no-preference\)/);
  // JS listeners: fine pointers only, and off under reduced motion.
  assert.match(depthSource, /\(hover: hover\) and \(pointer: fine\)/);
  assert.match(depthSource, /if \(reducedMotion\) return;/);
});
