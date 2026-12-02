import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const tourSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-tour.tsx"),
  "utf8",
);
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);

test("Dec 2026 tour: left copy reveals in phases when its slide is active", () => {
  // Eyebrow → headline → body, each step 140ms apart, driven by the
  // slide's existing `active` state (the IntersectionObserver that
  // already isolates one slide per viewport).
  assert.match(tourSource, /index === active && !reducedMotion/);
  assert.match(tourSource, /"fv-motion-reveal"/);
  assert.match(tourSource, /"--fv-delay": "0ms"/);
  assert.match(tourSource, /"--fv-delay": "140ms"/);
  assert.match(tourSource, /"--fv-delay": "280ms"/);
  // All three copy elements take part — eyebrow, h3 and body.
  const copyAt = tourSource.indexOf("styles.tourCopy");
  const copy = tourSource.slice(copyAt, tourSource.indexOf("</div>", copyAt));
  assert.ok(copy.includes("fv-motion-reveal"), "eyebrow must reveal");
  assert.ok(
    (copy.match(/fv-motion-reveal/g) ?? []).length >= 3,
    "eyebrow, headline and body must all reveal",
  );
  // The class is removed when the slide goes inactive, so re-entering
  // a slide replays the sequence (no once-only Reveal wrapper here —
  // the file only mentions Reveal in a comment pointing at its rule).
  assert.ok(
    !tourSource.includes("<Reveal"),
    "the tour copy must not use the once-only Reveal wrapper",
  );
  assert.ok(
    !tourSource.includes('from "./landing-reveal"'),
    "no import of the Reveal component",
  );
});

test("Dec 2026 tour: reduced motion shows the copy with no staged hiding", () => {
  assert.match(tourSource, /const reducedMotion = useReducedMotion\(\);/);
  // The reveal class is only ever added when !reducedMotion.
  const gated = tourSource.match(/index === active && !reducedMotion/g) ?? [];
  assert.ok(gated.length >= 3, "all three phases must be reduced-motion gated");
});

test("Dec 2026 tour: demo frames are already cream in dark mode", () => {
  // The 1 Dec cream scope reaches the tour frames — this pins it so
  // a later refactor cannot silently re-darken them. The frames
  // carry no second override on top of the scope.
  const darkScope = css.slice(
    css.indexOf('[data-theme="dark"] .panelPaper'),
    css.indexOf('[data-theme="dark"] .panelPaper .doodleCanvas'),
  );
  assert.ok(
    darkScope.includes('[data-theme="dark"] .demoFrame'),
    "expected .demoFrame in the dark cream scope",
  );
  assert.ok(
    !css.includes('[data-theme="dark"] .tourDemo'),
    "no extra tour-only override on top of the scope",
  );
});
