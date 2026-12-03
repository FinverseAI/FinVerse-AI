import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

// Type scale (3 Dec 2026): one scale, floor 11px (0.6875rem). The
// caption token is the smallest readable text anywhere in the app —
// micro-labels, chart axes, badge counts, scale ticks, pot notes.
// Every sub-11px size found by the 3 Dec audit (dashboard tracker,
// landing demo mock, market rankings, nav badges, SVG chart labels)
// was raised to this floor or to xs (12px) for figures.
const FLOOR_REM = 0.6875;
const cssFiles = [
  "app/globals.css",
  "app/(module-one)/dashboard/dashboard.module.css",
  "app/(module-one)/dashboard/tracker-overview.module.css",
  "app/(module-one)/landing.module.css",
  "app/(module-two)/market/market.css",
];

function tokenValue(css, name) {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  assert.ok(m, `token --${name} is defined`);
  return m[1].trim();
}

// Plain-rem tokens and the min of each clamp token, resolved from the
// live @theme block so the scan below uses the scale as defined.
function tokenRems(css) {
  const map = new Map();
  for (const m of css.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    const value = m[2].trim();
    const plain = value.match(/^([\d.]+)rem$/);
    if (plain) {
      map.set(m[1], Number(plain[1]));
      continue;
    }
    const clamp = value.match(/^clamp\(([\d.]+)rem,/);
    if (clamp) map.set(m[1], Number(clamp[1]));
  }
  return map;
}

// Drop @media print blocks: print uses pt sizes, not the screen scale.
function stripPrint(css) {
  let out = css;
  for (;;) {
    const at = out.indexOf("@media print");
    if (at < 0) return out;
    const open = out.indexOf("{", at);
    let depth = 0;
    let i = open;
    for (; i < out.length; i++) {
      if (out[i] === "{") depth++;
      if (out[i] === "}") {
        depth--;
        if (depth === 0) break;
      }
    }
    out = out.slice(0, at) + out.slice(i + 1);
  }
}

// Resolve var(--token) to its rem value, then return the smallest rem
// in a font-size value (the min of a clamp, or the single value).
// px values convert at the 16px root. Returns null for the two
// runtime decorative-glyph sizes (landing hero coins/notes and the
// coin rain), whose --money-size / --size are set inline per piece
// and are decorative ₹ glyphs, not readable text.
function minRem(value, tokens) {
  const runtimeGlyph = /var\(--(money-size|size)\)/.test(value);
  if (runtimeGlyph) return null;
  const resolved = value.replace(/var\(--([\w-]+)\)/g, (_, name) => {
    assert.ok(tokens.has(name), `token --${name} resolves in ${value}`);
    return `${tokens.get(name)}rem`;
  });
  const rems = [...resolved.matchAll(/([\d.]+)rem/g)].map((m) => Number(m[1]));
  const pxs = [...resolved.matchAll(/([\d.]+)px/g)].map(
    (m) => Number(m[1]) / 16,
  );
  const nums = [...rems, ...pxs];
  assert.ok(nums.length > 0, `font-size has a rem/px value: ${value}`);
  return Math.min(...nums);
}

test("the type scale is pinned: floor 11px, then 12 / 14 / 16 / 28–32 / 40–56 / 64–110", () => {
  const css = readSource("app/globals.css");
  assert.equal(tokenValue(css, "text-fv-caption"), "0.6875rem");
  assert.equal(tokenValue(css, "text-fv-eyebrow"), "0.6875rem");
  assert.equal(tokenValue(css, "text-xs"), "0.75rem");
  assert.equal(tokenValue(css, "text-sm"), "0.875rem");
  assert.equal(tokenValue(css, "text-base"), "1rem");
  assert.equal(tokenValue(css, "text-title"), "clamp(1.75rem, 3vw, 2rem)");
  assert.equal(tokenValue(css, "text-fv-title"), "clamp(2.5rem, 4vw, 3.5rem)");
  assert.equal(
    tokenValue(css, "text-fv-section"),
    "clamp(1.75rem, 2.5vw, 2rem)",
  );
  assert.equal(tokenValue(css, "text-fv-hero"), "clamp(4rem, 8vw, 6.875rem)");
});

test("no font-size below the 11px floor in the main UI CSS", () => {
  const globals = readSource("app/globals.css");
  const tokens = tokenRems(globals);
  assert.ok(tokens.get("text-fv-caption") === FLOOR_REM);
  for (const file of cssFiles) {
    const css = stripPrint(readSource(file));
    for (const m of css.matchAll(/font-size:\s*([^;]+);/g)) {
      const value = m[1].trim();
      const floor = minRem(value, tokens);
      // null = a runtime decorative glyph (see minRem); everything
      // else must sit on or above the 11px floor.
      if (floor === null) continue;
      assert.ok(
        floor >= FLOOR_REM,
        `${file}: font-size ${value} is below the 11px floor`,
      );
    }
  }
});

function walkTsx(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walkTsx(full, out);
    else if (full.endsWith(".tsx")) out.push(full);
  }
  return out;
}

test("no text-[10px] and no sub-11px SVG fontSize remain in the app", () => {
  const files = [
    ...walkTsx(path.join(root, "..", "app")),
    ...walkTsx(path.join(root, "..", "components")),
  ];
  assert.ok(files.length > 50, "walks the app and component trees");
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    assert.doesNotMatch(
      src,
      /text-\[10px\]/,
      `${file} still has a 10px Tailwind size`,
    );
    for (const m of src.matchAll(/fontSize=\{?["']?(\d+)["']?\}?/g)) {
      assert.ok(
        Number(m[1]) >= 11,
        `${file} still has an SVG fontSize of ${m[1]}px`,
      );
    }
  }
});

test("ProofStrip count values render at 24px, money values at 36px", () => {
  // 3 Dec 2026: bare single-digit counts ("1" / "2" / "3") and
  // "3 of 3" rendered at text-4xl (36px) — the same size as money
  // figures — and dominated their stat. Count items opt into
  // text-2xl (24px); money stays text-4xl.
  const fvMoney = readSource("components/fv-money.tsx");
  assert.match(fvMoney, /item\.count \? "text-2xl" : "text-4xl"/);
  const bills = readSource("app/bills/bills-view.tsx");
  assert.equal(
    (bills.match(/count: true/g) ?? []).length,
    3,
    "Bills passes count: true for Overdue / Due in 7 days / Due in 30 days",
  );
  const goals = readSource("app/goals/goals-view.tsx");
  assert.equal(
    (goals.match(/count: true/g) ?? []).length,
    1,
    "Goals passes count: true for On track",
  );
  const planning = readSource("app/planning/planning-view.tsx");
  assert.doesNotMatch(
    planning,
    /count: true/,
    "Planning has only money values, so no count items",
  );
});
