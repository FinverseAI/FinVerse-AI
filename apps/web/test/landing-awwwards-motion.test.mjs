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
const { AiChatProvider } = await import("../components/global-ai-chat.tsx");
const LandingPage = (await import("../app/(module-one)/landing-page.tsx"))
  .default;
const Reveal = (await import("../app/(module-one)/landing-reveal.tsx")).default;
const PageTransition = (await import("../components/page-transition.tsx"))
  .default;
const globalsCss = readFileSync(join(webRoot, "app/globals.css"), "utf8");
const landingCss = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);
const landingSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-page.tsx"),
  "utf8",
);
const revealSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-reveal.tsx"),
  "utf8",
);
const transitionSource = readFileSync(
  join(webRoot, "components/page-transition.tsx"),
  "utf8",
);
const layoutSource = readFileSync(join(webRoot, "app/layout.tsx"), "utf8");

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

function renderLanding() {
  return render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
}

test("Fix 10 hero: headline rises word by word out of masks, volt phrase one unit", () => {
  // The six word units in reading order, with the volt phrase as a
  // single mask. Source order, because the CSS-module classes render
  // as {} in the test loader — the rendered text order is asserted
  // below instead.
  const words = landingSource.slice(
    landingSource.indexOf('<h1 id="hero-heading">'),
    landingSource.indexOf("</h1>"),
  );
  for (const [i, word] of [
    [0, "Every"],
    [1, "rupee"],
    [2, "has a job"],
    [3, "in"],
    [4, "one"],
    [5, "place."],
  ]) {
    assert.ok(
      words.includes(`"--fv-word-i": ${i}`),
      `expected word index ${i}`,
    );
    assert.ok(words.includes(word), `expected word ${word}`);
  }
  // Indices ascend in source order.
  const indices = [...words.matchAll(/"--fv-word-i": (\d)/g)].map((m) =>
    Number(m[1]),
  );
  assert.deepEqual(indices, [0, 1, 2, 3, 4, 5]);
  // The volt highlight lives on the rising inner span, so its bar
  // arrives with the word instead of sitting empty above it.
  assert.match(
    words,
    /className=\{`\$?\{styles\.heroWordInner\} \$?\{styles\.heroVoltInner\}`?\}/,
  );
  // Rendered headline reads in order, with the spaces explicit.
  const html = renderLanding();
  const h1 = html
    .slice(html.indexOf("hero-heading"), html.indexOf("</h1>"))
    .replace(/<[^>]+>/g, " ");
  assert.match(h1, /Every\s+rupee\s+has a job\s+in\s+one\s+place\./);
});

test("Fix 10 hero: word-rise keyframes, mask, expressive ease, reduced-motion static", () => {
  assert.match(
    landingCss,
    /\.heroWord \{[^}]*display: inline-block;[^}]*overflow: hidden;/s,
  );
  assert.match(landingCss, /@keyframes fv-hero-word-rise/);
  const rise = landingCss.slice(
    landingCss.indexOf("@keyframes fv-hero-word-rise"),
  );
  assert.match(rise, /transform: translateY\(110%\)/);
  assert.match(rise, /transform: translateY\(0\)/);
  assert.match(
    landingCss,
    /\.heroWordInner \{[^}]*animation: fv-hero-word-rise 550ms var\(--fv-ease-expressive\) both;/s,
  );
  assert.match(
    landingCss,
    /\.heroWordInner \{[^}]*animation-delay: calc\(var\(--fv-word-i, 0\) \* 50ms\)/s,
  );
  // Descenders clear the mask: bottom padding + compensating margin.
  assert.match(landingCss, /\.heroWord \{[^}]*padding-bottom: 0\.12em;/s);
  assert.match(landingCss, /\.heroWord \{[^}]*margin-bottom: -0\.12em;/s);
  // The highlight is on the inner span: padding + volt background
  // travel with the rising word, never an empty bar on the mask.
  assert.match(
    landingCss,
    /\.heroVoltInner \{[^}]*padding: 0\.02em 0\.18em 0\.14em;[^}]*background: var\(--color-fv-volt\);/s,
  );
  // The expressive ease token is the hand-tuned curve, not a default.
  assert.match(
    globalsCss,
    /--fv-ease-expressive: cubic-bezier\(0\.16, 1, 0\.3, 1\);/,
  );
  // Reduced motion: the rise is explicitly killed (the globals.css
  // blanket covers it too, but the Fix 9 pattern is explicit).
  const reduceAt = landingCss.indexOf(
    "@media (prefers-reduced-motion: reduce)",
  );
  assert.ok(reduceAt > -1);
  assert.match(
    landingCss.slice(reduceAt),
    /\.heroWordInner \{\s*animation: none;/,
  );
});

test("Fix 10 hero: load stagger on eyebrow, sub, actions, note", () => {
  for (const [cls, delay] of [
    ["styles.eyebrow", null],
    ["styles.heroSub", "50ms"],
    ["styles.heroActions", "120ms"],
    ["styles.heroNote", "190ms"],
  ]) {
    assert.ok(
      landingSource.includes(`fv-motion-reveal \${${cls}}`),
      `expected fv-motion-reveal on ${cls}`,
    );
    if (delay) {
      assert.ok(
        landingSource.includes(`"--fv-delay": "${delay}"`),
        `expected --fv-delay ${delay}`,
      );
    }
  }
  // The staggered pieces are the existing token reveal (blur-to-sharp
  // + fade-up, 500ms) — no new keyframes for the load sequence.
  assert.match(globalsCss, /@keyframes fv-motion-reveal/);
});

test("Fix 10 reveal: sections wrapped, content never hidden, once-only observer", () => {
  // Every major landing section enters through Reveal — preview,
  // tour, the three panels, proof, market, honesty, manifesto,
  // finale (pricing was removed 13 Dec 2026).
  assert.equal(landingSource.match(/<Reveal/g)?.length, 8);
  assert.equal(landingSource.match(/<\/Reveal>/g)?.length, 8);
  // The tour and the vault panel get entrance polish only — their
  // internals are untouched (Fix 11 / Fix 12 own them).
  assert.ok(landingSource.includes("Fix 11"));
  assert.ok(landingSource.includes("Fix 12"));
  assert.ok(landingSource.includes("Fix 13"));
  // Reveal: IntersectionObserver, once (disconnect on first
  // intersect), shared reduced-motion hook, and the class is only
  // added after mount — SSR HTML carries the children with no
  // reveal class, so no-JS shows everything.
  assert.match(revealSource, /new IntersectionObserver\(/);
  assert.match(revealSource, /threshold: 0\.12/);
  assert.match(revealSource, /observer\.disconnect\(\)/);
  assert.match(revealSource, /useReducedMotion\(\)/);
  assert.match(
    revealSource,
    /className=\{inView && !reducedMotion \? "fv-motion-reveal" : undefined\}/,
  );
  const html = render(createElement(Reveal, null, "Reveal me"));
  assert.match(html, /Reveal me/);
  assert.doesNotMatch(html, /fv-motion-reveal/);
});

test("Fix 10 page transition: pathname-keyed enter, backwards fill, reduced-motion static", () => {
  // The wrapper re-mounts on the pathname so the enter replays per
  // navigation; search-only navigations keep the pathname.
  assert.match(transitionSource, /const pathname = usePathname\(\);/);
  assert.match(
    transitionSource,
    /<div key=\{pathname\} className="fv-page-enter">/,
  );
  // No ViewTransition import or element: react 19.2.8 does not
  // export it (verified in the Fix 10 work), so the docs' pattern
  // is not used — the component says so in its header comment.
  assert.doesNotMatch(transitionSource, /import \{ ViewTransition \}/);
  assert.doesNotMatch(transitionSource, /return \([\s\S]*<ViewTransition/);
  assert.match(transitionSource, /ViewTransition.*NOT exported/);
  // The layout wraps children — and nothing else — in it.
  assert.match(layoutSource, /import PageTransition from/);
  assert.match(layoutSource, /<PageTransition>\{children\}<\/PageTransition>/);
  // CSS: fade + 14px rise, 350ms, expressive ease, backwards-only
  // fill (no transform persists to trap sticky/fixed descendants).
  assert.match(
    globalsCss,
    /\.fv-page-enter \{\s*animation: fv-page-enter 350ms var\(--fv-ease-expressive\) backwards;/,
  );
  assert.match(globalsCss, /@keyframes fv-page-enter/);
  const enter = globalsCss.slice(
    globalsCss.indexOf("@keyframes fv-page-enter"),
  );
  assert.match(enter, /opacity: 0;/);
  assert.match(enter, /transform: translateY\(14px\)/);
  assert.match(enter, /transform: translateY\(0\)/);
  const reduceBlocks = [
    ...globalsCss.matchAll(
      /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.fv-page-enter \{\s*animation: none;/gs,
    ),
  ];
  assert.equal(reduceBlocks.length, 1);
  // Renders the stub pathname's children.
  const html = render(createElement(PageTransition, null, "Page body"));
  assert.match(html, /fv-page-enter/);
  assert.match(html, /Page body/);
});

test("Fix 10 buttons: arrow nudge on the three pill actions, volt underline sweeps", () => {
  // Arrow slides 4px on hover — transform only, fill-invert kept.
  assert.match(
    landingCss,
    /\.heroPrimary svg,\s*\.login svg,\s*\.finalePrimary svg \{\s*transition: transform 200ms var\(--fv-ease-out\);/s,
  );
  assert.match(
    landingCss,
    /\.heroPrimary:hover svg,\s*\.login:hover svg,\s*\.finalePrimary:hover svg \{\s*transform: translateX\(4px\);/s,
  );
  assert.match(
    landingCss,
    /\.heroPrimary:hover \{\s*background: var\(--color-fv-ink\);/,
  );
  // Secondary link: underline sweeps to volt and drops.
  assert.match(
    landingCss,
    /\.textLink:hover \{\s*text-decoration-color: var\(--color-fv-volt\);\s*text-underline-offset: 0\.45rem;/s,
  );
  // Footer links: volt underline sweeps in from the left (scaleX),
  // replacing the instant underline.
  assert.match(
    landingCss,
    /\.footerGrid a::after,\s*\.footerBottom a::after \{[^}]*transform: scaleX\(0\);[^}]*transform-origin: left;/s,
  );
  assert.match(
    landingCss,
    /\.footerGrid a:hover::after,\s*\.footerBottom a:hover::after \{\s*transform: scaleX\(1\);/s,
  );
  assert.doesNotMatch(
    landingCss,
    /\.footer a:hover \{\s*color: var\(--color-fv-ink\);\s*text-decoration: underline;/s,
  );
});

test("Fix 10 tokens only: no new colours in the new motion CSS", () => {
  // The new CSS, sliced between the markers that bound each added
  // block — a broad slice would sweep in unrelated rules (the
  // finale's near-black hex, the toy note's ink) that predate Fix 10.
  function slice(text, start, end) {
    const from = text.indexOf(start);
    assert.ok(from > -1, `expected marker ${start}`);
    const to = end ? text.indexOf(end, from) : text.length;
    assert.ok(to > from, `expected end marker ${end}`);
    return text.slice(from, to);
  }
  const newBlocks = [
    slice(
      globalsCss,
      '/* --- Fix 10 — Awwwards "Page Transition"',
      "/* --- Fix 7 follow-up (1 Dec 2026) — the AI edge tag",
    ),
    slice(
      landingCss,
      '/* --- Fix 10 — Awwwards "Text Morphing"',
      '/* Fix 10 — Awwwards "Button" micro-interaction',
    ),
    slice(
      landingCss,
      '/* Fix 10 — Awwwards "Button" micro-interaction',
      ".heroNote {",
    ),
    slice(
      landingCss,
      "/* Fix 10 — the secondary link's underline sweeps",
      "/* --- Header --- */",
    ),
    slice(landingCss, '/* Fix 10 — Awwwards "List Hover"', ".trustStrip {"),
    slice(
      landingCss,
      "/* Fix 10: the hero word rise goes static too. */",
      null,
    ),
  ].join("\n");
  // #122d28 is the ink token value, already in the palette (the
  // coins test strips it the same way); anything else is a new colour.
  const hex = newBlocks.replaceAll("#122d28", "").match(/#[0-9a-fA-F]{3,8}/g);
  assert.equal(hex, null);
  for (const token of ["--color-fv-volt", "--fv-ease-expressive"]) {
    assert.ok(newBlocks.includes(token), `expected ${token}`);
  }
});
