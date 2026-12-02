/**
 * Forest & Volt contrast gate (Phase 0).
 *
 * Parses the --color-fv-* tokens out of apps/web/app/globals.css (dark
 * base in @theme, light overrides in [data-theme="light"]) and computes
 * WCAG 2.1 relative-luminance contrast ratios for every text/surface
 * pair the system uses. Required pairs must reach AA (>= 4.5:1 for
 * normal text); the forbidden pairs must stay below it — they are
 * documented as never-use in DESIGN.md and on the token page, not
 * shipped silently. Run: node scripts/check-contrast.mjs
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GLOBALS = join(ROOT, "apps/web/app/globals.css");

export function relativeLuminance(hex) {
  const channels = [0, 2, 4].map(
    (i) => parseInt(hex.slice(i + 1, i + 3), 16) / 255,
  );
  const linear = channels.map((v) =>
    v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4),
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function contrastRatio(foreground, background) {
  const light = relativeLuminance(foreground);
  const dark = relativeLuminance(background);
  const hi = Math.max(light, dark);
  const lo = Math.min(light, dark);
  return (hi + 0.05) / (lo + 0.05);
}

/** { dark: {token: hex}, light: {token: hex} } parsed from globals.css. */
export function parseTokens(css = readFileSync(GLOBALS, "utf8")) {
  // Read the BASE theme blocks only — the @theme block (dark base) and
  // the first [data-theme="light"] block (light overrides). Scoped
  // overrides appended later in the file (e.g. the editorial-band
  // rules, which flip tokens inside .fv-band--sage / .fv-band--forest)
  // must not leak into the base tokens: the old split-at-first-light-
  // marker read took the LAST occurrence in each half, so a band
  // override silently replaced the base paper/ink values.
  const extractBlock = (marker) => {
    const start = css.indexOf(marker);
    if (start === -1) return "";
    const open = css.indexOf("{", start);
    if (open === -1) return "";
    let depth = 0;
    for (let i = open; i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") {
        depth -= 1;
        if (depth === 0) return css.slice(open + 1, i);
      }
    }
    return "";
  };
  const read = (source) => {
    const tokens = {};
    for (const match of source.matchAll(
      /--color-fv-([a-z]+):\s*(#[0-9a-fA-F]{6})/g,
    )) {
      tokens[match[1]] = match[2].toLowerCase();
    }
    return tokens;
  };
  return {
    dark: read(extractBlock("@theme {")),
    light: read(extractBlock('[data-theme="light"] {')),
  };
}

// [text token, surface token, theme] — every pair must reach AA 4.5:1.
// A "#" value is a literal hex, not a token: volt surfaces always carry
// forest text (#122D28) in both themes, even though the ink token flips
// to off-white in dark mode.
export const REQUIRED_PAIRS = [
  ["ink", "canvas", "light"],
  ["ink", "paper", "light"],
  ["ink", "volt", "light"],
  ["ink", "sage", "light"],
  ["muted", "canvas", "light"],
  ["muted", "paper", "light"],
  ["gain", "canvas", "light"],
  ["gain", "paper", "light"],
  ["loss", "canvas", "light"],
  ["loss", "paper", "light"],
  ["ink", "canvas", "dark"],
  ["ink", "paper", "dark"],
  ["volt", "canvas", "dark"],
  ["volt", "paper", "dark"],
  ["#122d28", "volt", "dark"],
  ["muted", "canvas", "dark"],
  ["muted", "paper", "dark"],
  ["gain", "canvas", "dark"],
  ["gain", "paper", "dark"],
  ["loss", "canvas", "dark"],
  ["loss", "paper", "dark"],
];

// [text token, surface token, theme] — known failures, forbidden by rule.
export const FORBIDDEN_PAIRS = [
  ["volt", "canvas", "light"],
  ["sage", "canvas", "light"],
];

export function checkTokens(tokens = parseTokens()) {
  const results = [];
  for (const [text, surface, theme] of REQUIRED_PAIRS) {
    const foreground = text.startsWith("#") ? text : tokens[theme][text];
    const ratio = contrastRatio(foreground, tokens[theme][surface]);
    results.push({
      text,
      surface,
      theme,
      ratio,
      required: true,
      pass: ratio >= 4.5,
    });
  }
  for (const [text, surface, theme] of FORBIDDEN_PAIRS) {
    const foreground = text.startsWith("#") ? text : tokens[theme][text];
    const ratio = contrastRatio(foreground, tokens[theme][surface]);
    results.push({
      text,
      surface,
      theme,
      ratio,
      required: false,
      pass: ratio < 4.5,
    });
  }
  return results;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tokens = parseTokens();
  const missing = [
    "canvas",
    "ink",
    "volt",
    "sage",
    "paper",
    "gain",
    "loss",
    "muted",
  ].filter((token) => !tokens.dark[token] || !tokens.light[token]);
  if (missing.length > 0) {
    console.error(
      `missing Forest & Volt tokens in globals.css: ${missing.join(", ")}`,
    );
    process.exit(1);
  }
  let failed = false;
  for (const result of checkTokens(tokens)) {
    const mark = result.pass ? "PASS" : "FAIL";
    if (!result.pass) failed = true;
    console.log(
      `${mark}  ${result.ratio.toFixed(2)}:1  ${result.theme} ${result.text} on ${result.surface} (${result.required ? "AA required" : "forbidden, must stay below AA"})`,
    );
  }
  process.exit(failed ? 1 : 0);
}
