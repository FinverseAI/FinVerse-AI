import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import { checkTokens, parseTokens } from "../../../scripts/check-contrast.mjs";

await register("./tsx-loader.mjs", import.meta.url);

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const repoRoot = join(here, "..", "..", "..");
const css = readFileSync(join(webRoot, "app/globals.css"), "utf8");

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("Forest & Volt tokens exist in both themes", () => {
  const tokens = parseTokens(css);
  for (const token of [
    "canvas",
    "ink",
    "volt",
    "sage",
    "paper",
    "gain",
    "loss",
    "muted",
  ]) {
    assert.ok(tokens.dark[token], `dark --color-fv-${token} is defined`);
    assert.ok(tokens.light[token], `light --color-fv-${token} is defined`);
  }
  assert.equal(tokens.light.canvas, "#f4f6f1");
  assert.equal(tokens.light.ink, "#122d28");
  assert.equal(tokens.light.volt, "#d5fc65");
  assert.equal(tokens.dark.canvas, "#122d28");
  assert.equal(tokens.dark.ink, "#f4f6f1");
  assert.equal(tokens.dark.paper, "#1a3a33");
});

test("every required Forest & Volt text pair passes WCAG AA", () => {
  const results = checkTokens(parseTokens(css));
  for (const result of results.filter((entry) => entry.required)) {
    assert.ok(
      result.pass,
      `${result.theme} ${result.text} on ${result.surface} is ${result.ratio.toFixed(2)}:1, below AA 4.5:1`,
    );
  }
});

test("the forbidden pairs stay below AA and are documented, not used", () => {
  const results = checkTokens(parseTokens(css));
  for (const result of results.filter((entry) => !entry.required)) {
    assert.ok(
      result.pass,
      `${result.theme} ${result.text} on ${result.surface} unexpectedly passes AA — it must stay forbidden`,
    );
  }
  assert.match(css, /--color-fv-volt/);
  assert.match(
    readFileSync(join(repoRoot, "DESIGN.md"), "utf8"),
    /Forbidden pairs/,
  );
});

test("dark volt is the measured deepened value, not the light one", () => {
  const tokens = parseTokens(css);
  assert.equal(tokens.dark.volt, "#b8e62e");
  const darkVolt = checkTokens(tokens).find(
    (entry) =>
      entry.theme === "dark" &&
      entry.text === "volt" &&
      entry.surface === "canvas",
  );
  assert.ok(darkVolt && darkVolt.ratio >= 4.5);
  assert.ok(Math.abs(darkVolt.ratio - 10.06) < 0.01);
});

test("Forest & Volt fonts are self-hosted woff2 in the repo", () => {
  for (const file of [
    "Manrope-Variable.woff2",
    "PlayfairDisplay-Variable.woff2",
    "PlayfairDisplay-Italic-Variable.woff2",
  ]) {
    const path = join(webRoot, "app/fonts", file);
    assert.ok(existsSync(path), `${file} is self-hosted`);
    assert.equal(readFileSync(path).subarray(0, 4).toString("ascii"), "wOF2");
  }
  assert.match(css, /@font-face[\s\S]*Manrope/);
  assert.match(css, /@font-face[\s\S]*Playfair Display/);
});

test("the token page renders every section with the theme toggle", async () => {
  const { PreferencesProvider } = await import("../lib/density.tsx");
  const DesignTokensPage = (await import("../app/design-tokens/page.tsx"))
    .default;
  const html = render(
    createElement(PreferencesProvider, null, createElement(DesignTokensPage)),
  );
  assert.match(html, /Forest &amp; Volt/);
  assert.match(html, /01 \/ Colour/);
  assert.match(html, /02 \/ Type/);
  assert.match(html, /03 \/ Shape/);
  assert.match(html, /04 \/ Motion/);
  assert.match(html, /05 \/ Contrast/);
  assert.match(html, /10\.06/);
  // Phase 1: light is the default canvas, so the toggle offers dark.
  assert.match(html, /Switch to dark/);
  assert.match(html, /Replay reveal/);
  assert.match(html, /Run count-up/);
  assert.doesNotMatch(
    html,
    /₹/,
    "token page shows token values only, no money figures",
  );
});

test("DESIGN.md carries the dated override note", () => {
  const design = readFileSync(join(repoRoot, "DESIGN.md"), "utf8");
  assert.match(
    design,
    /Overridden by Vivek Bartwal, team leader, 30 Nov 2026 — the 30 Nov lock \(dark #141518, teal-only accent\) was replaced by the Forest & Volt system by his explicit order \('Abhi banao — lock override karke', 30 Nov 23:07 IST\)\. Rollback risk accepted by him\./,
  );
});
