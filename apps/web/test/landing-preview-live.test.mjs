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
const previewSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-preview.tsx"),
  "utf8",
);
const landingSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-page.tsx"),
  "utf8",
);
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("Dec 2026 preview: two-column section — intro text left, card right", () => {
  // The section is a 2fr/3fr grid (text ~40%, card ~60%) and stacks
  // below 900px, text first.
  assert.match(
    css,
    /\.previewSection \{\s*display: grid;\s*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 3fr\);/,
  );
  const stackAt = css.indexOf(
    "@media (max-width: 900px)",
    css.indexOf(".previewIntro"),
  );
  assert.ok(stackAt > -1, "expected the 900px preview stack breakpoint");
  const stack = css.slice(stackAt, css.indexOf("}", stackAt) + 1);
  assert.match(
    stack,
    /\.previewSection \{\s*grid-template-columns: minmax\(0, 1fr\);/,
  );
  // The card body is shorter than the old 21.5rem full-width slab.
  assert.match(css, /\.previewBody \{\s*\/\*[^]*?\*\/\s*min-height: 15rem;/s);
  // The page renders the intro before the card, labelled by its heading.
  assert.match(landingSource, /<PreviewIntro \/>/);
  assert.match(landingSource, /<LandingPreview data=\{preview\} \/>/);
  assert.ok(
    landingSource.indexOf("<PreviewIntro />") <
      landingSource.indexOf("<LandingPreview data={preview} />"),
    "intro must render before the card",
  );
  assert.match(landingSource, /aria-labelledby="preview-intro-heading"/);
});

test("Dec 2026 preview: intro copy is landing-grade and true of the product", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  assert.match(html, /Watch your month add up, live\./);
  assert.match(html, /Monthly cash flow/);
  assert.match(html, /Holdings at a glance/);
  assert.match(html, /AI answers on your numbers/);
  // The CTAs reuse the existing entry points — no invented route.
  assert.match(html, /href="\/auth\/login"/);
  assert.match(html, /href="\/auth\/sign-up"/);
  assert.ok(!previewSource.includes("/auth/demo"), "no invented route");
  // The intro heading carries the id the section is labelled by.
  assert.match(previewSource, /id="preview-intro-heading"/);
});

test("Dec 2026 preview: live bars — 8s grow/settle loop, sweep, Live dot", () => {
  // The bars keep their true data heights (inline height from the
  // fixture scale); the loop is a scaleY presentation animation.
  assert.match(
    previewSource,
    /className=\{`\$\{styles\.bars\} \$\{styles\.barsLive\}`\}/,
  );
  assert.match(previewSource, /styles\.barsSweep/);
  assert.match(previewSource, /styles\.liveBadge/);
  assert.match(css, /@keyframes preview-bar-grow/);
  const grow = css.slice(css.indexOf("@keyframes preview-bar-grow"));
  assert.match(grow, /transform: scaleY\(0\.12\)/);
  assert.match(grow, /transform: scaleY\(1\.02\)/);
  assert.match(grow, /transform: scaleY\(0\.97\)/);
  assert.match(
    css,
    /\.barsLive li > div span \{[^}]*animation: preview-bar-grow 8s ease-in-out infinite;/,
  );
  // The two months stagger; expenses trail income within each month.
  assert.match(
    css,
    /\.barsLive li:nth-child\(2\) \{\s*--fv-bar-delay: 0\.45s;/,
  );
  assert.match(
    css,
    /\.barsLive li > div span \+ span \{\s*animation-delay: calc\(var\(--fv-bar-delay, 0s\) \+ 0\.18s\);/,
  );
  // The volt sweep travels the bars area on the same 8s loop.
  assert.match(css, /@keyframes preview-sweep/);
  assert.match(
    css,
    /\.barsSweep \{[^}]*animation: preview-sweep 8s ease-in-out infinite;/,
  );
  // The Live dot pulses on a 2s loop.
  assert.match(css, /@keyframes preview-live-dot/);
  // Accessibility survives: bar aria-labels and title tooltips stay.
  assert.match(previewSource, /aria-label=\{`\$\{month\}, income/);
  assert.match(previewSource, /title=\{`\$\{month\} • /);
});

test("Dec 2026 preview: reduced motion freezes the live graph", () => {
  const reduced = css.slice(
    css.indexOf(
      "@media (prefers-reduced-motion: reduce)",
      css.indexOf(".phoneGoalFill"),
    ),
  );
  assert.match(
    reduced,
    /\.barsLive li > div span,\s*\.liveDot \{\s*animation: none;/,
  );
  assert.match(reduced, /\.barsSweep \{\s*display: none;/);
});

test("Dec 2026 preview: the three tabs still switch views", () => {
  assert.match(previewSource, /useState<\(typeof views\)\[number\]\["id"\]>/);
  assert.match(
    previewSource,
    /view === "money" && <MoneyPreview data=\{data\} \/>/,
  );
  assert.match(previewSource, /view === "markets" &&/);
  assert.match(previewSource, /view === "ai" && <AiPreview data=\{data\} \/>/);
  // Markets stays honestly labelled as an example series.
  assert.match(previewSource, /Example price history/);
  // No invented data for the animation — every figure arrives via props.
  assert.ok(
    !previewSource.includes("Math.random"),
    "the live animation must not invent data",
  );
});
