import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import {
  checkTokens,
  contrastRatio,
  parseTokens,
} from "../../../scripts/check-contrast.mjs";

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
  assert.equal(tokens.light.canvas, "#faf6ec");
  assert.equal(tokens.light.paper, "#fdfbf5");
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

// Editorial bands (2 Dec 2026): the base tokens do not cover every
// band surface — the light muted (#5f6b6a) fails AA on sage (3.54:1)
// and the light gain (#1a7f37) fails AA on sage too (3.25:1), while
// the forest band flips ink/muted to the dark values. The band rules
// therefore pin AA-passing overrides; this test pins them so a later
// token change cannot silently re-break band text.
test("editorial band token overrides keep band text at WCAG AA", () => {
  const sage = css.match(/\.fv-band--sage \{[^}]*\}/);
  assert.ok(sage, "expected a .fv-band--sage rule");
  assert.match(sage[0], /--color-fv-muted: #43524b/);
  assert.ok(
    contrastRatio("#43524b", "#c7d3ba") >= 4.5,
    `sage-band muted on sage is ${contrastRatio("#43524b", "#c7d3ba").toFixed(2)}:1, below AA 4.5:1`,
  );
  // Documents why the pin exists: the base light muted fails on sage.
  assert.ok(contrastRatio("#5f6b6a", "#c7d3ba") < 4.5);
  const forest = css.match(/\.fv-band--forest \{[^}]*\}/);
  assert.ok(forest, "expected a .fv-band--forest rule");
  assert.match(forest[0], /--color-fv-ink: #f4f6f1/);
  assert.match(forest[0], /--color-fv-muted: #a8b5a0/);
  assert.match(forest[0], /--color-fv-gain: #4ade80/);
  assert.match(forest[0], /--color-fv-loss: #ff8a7a/);
  for (const surface of ["#122d28", "#16342c"]) {
    for (const text of ["#f4f6f1", "#a8b5a0", "#4ade80", "#ff8a7a"]) {
      assert.ok(
        contrastRatio(text, surface) >= 4.5,
        `forest-band ${text} on ${surface} is ${contrastRatio(text, surface).toFixed(2)}:1, below AA 4.5:1`,
      );
    }
  }
});

// Phase 6: prefers-reduced-motion disables the motion system —
// reveal, count-up, hero morph, tour-deck snap, manifesto fill,
// constellation settle and deck flip — with instant state swaps
// remaining. The CSS blanket kills every transition/animation and
// the smooth scroll; the JS-driven animations gate on matchMedia.
test("reduced motion disables every animation, including the JS-driven ones", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /scroll-behavior: auto/);
  assert.match(css, /transition: none !important/);
  assert.match(css, /animation: none !important/);
  // No explicit smooth scroll may bypass the blanket: every
  // scrollIntoView with behavior "smooth" must gate on the query.
  const smoothScrolls = [
    "app/(module-one)/landing-tour.tsx",
    "app/(module-one)/onboarding/onboarding-form.tsx",
    // dashboard.tsx had the balance-history jump here; the §06 Cash
    // flow section (and its jump) went away in the 1 Dec 2026
    // restructure, so there is no smooth scroll left to gate.
  ];
  for (const rel of smoothScrolls) {
    const source = readFileSync(join(webRoot, rel), "utf8");
    assert.ok(
      source.includes('behavior: reduced ? "auto" : "smooth"'),
      `expected ${rel} to gate its smooth scroll on reduced motion`,
    );
    assert.ok(
      source.includes('"(prefers-reduced-motion: reduce)"'),
      `expected ${rel} to check prefers-reduced-motion`,
    );
  }
  // JS-driven motion gates on the same query: count-up (shared +
  // dashboard) and the chart tween check it inline; the hero morph,
  // manifesto fill and sync counter read it from the shared store
  // (asserted below).
  const gated = [
    "components/fv-money.tsx",
    "app/(module-one)/dashboard/tracker-overview.tsx",
    "app/(module-one)/dashboard/balance-breakdown-card.tsx",
  ];
  for (const rel of gated) {
    const source = readFileSync(join(webRoot, rel), "utf8");
    assert.ok(
      source.includes('"(prefers-reduced-motion: reduce)"'),
      `expected ${rel} to respect prefers-reduced-motion`,
    );
  }
  // The constellation renders static SVG (selection is a state
  // change, no settle animation) and the deck flip is a conditional
  // content swap — neither animates, so neither needs a gate; the
  // CSS blanket covers any transition either one ever gains.
  const portfolio = readFileSync(
    join(webRoot, "app/(module-two)/market/portfolio.tsx"),
    "utf8",
  );
  assert.match(portfolio, /Selection is a state change only/);
  // Phase 6: no component may read matchMedia in a useState lazy
  // initializer — the server renders the non-reduced value, so a
  // reduced-motion client would hydrate different markup (React
  // #418). The preference comes from the shared external store
  // (lib/reduced-motion.ts), whose server snapshot is false.
  const store = readFileSync(join(webRoot, "lib/reduced-motion.ts"), "utf8");
  assert.match(store, /useSyncExternalStore/);
  assert.match(store, /\(\) => false/);
  for (const rel of [
    "app/(module-one)/landing-hero.tsx",
    "app/(module-one)/landing-hero-money.tsx",
    "app/(module-one)/landing-manifesto.tsx",
    "components/sync-screen.tsx",
  ]) {
    const source = readFileSync(join(webRoot, rel), "utf8");
    assert.doesNotMatch(
      source,
      /typeof window !== "undefined" &&\s*\n\s*window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)/,
      `expected ${rel} not to initialise state from matchMedia`,
    );
    assert.match(
      source,
      /useReducedMotion\(\)/,
      `expected ${rel} to read the preference from the shared store`,
    );
  }
  // Phase 6: the display preferences (lib/density.tsx) initialise
  // to the SSR defaults and sync from storage in a mount effect — a
  // lazy storage reader in a useState initializer renders different
  // markup on a client with stored non-defaults than the server
  // rendered, which fails hydration (React #418: a stored dark
  // preference made the landing theme toggle render "☀ Light"
  // client-side vs "☾ Dark" server-side; same class for compact
  // density, compact money and 24h clock). The dataset effect skips
  // its first run so the before-paint script's stored theme is never
  // flashed back to light for one frame.
  const density = readFileSync(join(webRoot, "lib/density.tsx"), "utf8");
  assert.doesNotMatch(
    density,
    /useState<ThemePreference>\(\s*\(\) =>/,
    "expected no lazy storage read for the theme preference",
  );
  assert.doesNotMatch(
    density,
    /useState<Density>\(\(\) =>/,
    "expected no lazy storage read for density",
  );
  assert.match(density, /useState<Density>\("comfortable"\)/);
  assert.match(density, /useState<ThemePreference>\("light"\)/);
  assert.match(density, /useState<MoneyFormat>\("full"\)/);
  assert.match(density, /useState<ClockFormat>\("12h"\)/);
  // Item 7: the mount sync builds one local object from storage (so
  // the server copy can overlay it on login) before applying it — the
  // storage read still happens in the mount effect, never in a lazy
  // initializer.
  assert.match(density, /themePreference: readThemePreference\(\)/);
  assert.match(density, /datasetFirstRun/);
  // The landing's own theme toggle (lib/density.tsx does not own it)
  // had the same lazy read — it initialised from the data-theme the
  // pre-paint script had already set, so a stored dark preference
  // rendered "☀ Light" against the SSR "☾ Dark".
  const toggle = readFileSync(
    join(webRoot, "app/(module-one)/landing-theme-toggle.tsx"),
    "utf8",
  );
  assert.doesNotMatch(
    toggle,
    /useState<"light" \| "dark">\(\(\) =>/,
    "expected the landing toggle not to initialise from data-theme",
  );
  assert.match(toggle, /useState<"light" \| "dark">\("light"\)/);
  assert.match(toggle, /document\.documentElement\.dataset\.theme === "dark"/);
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
