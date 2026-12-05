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

test("ProofStrip values share one size — counts and money alike", () => {
  // 3 Dec 2026 (hierarchy pass): the count split (counts at
  // text-2xl / 24px, money at text-4xl / 36px) was rejected by Vivek
  // — the smaller counts looked weak and empty in the strip. A stat
  // value is a stat value: counts and money render at the same size
  // (text-4xl / 36px) in one strip.
  const fvMoney = readSource("components/fv-money.tsx");
  assert.doesNotMatch(fvMoney, /item\.count/);
  assert.doesNotMatch(fvMoney, /count\?: boolean/);
  assert.match(fvMoney, /font-fv-serif text-4xl/);
  for (const [file, label] of [
    ["app/bills/bills-view.tsx", "Bills"],
    ["app/goals/goals-view.tsx", "Goals"],
    ["app/planning/planning-view.tsx", "Planning"],
  ]) {
    assert.doesNotMatch(
      readSource(file),
      /count: true/,
      `${label} passes no count flag to ProofStrip`,
    );
  }
});

// --- Hierarchy pass (3 Dec 2026): landing / planning / settings /
// onboarding, role-based. Same role = same size on these pages:
// lead body 16px (text-base), body/buttons/links 14px (text-sm),
// captions 12px (text-xs), mono micro-labels 11px (text-fv-caption).
// The landing's scattered 0.72–0.95rem sizes were normalised onto
// those steps; display type (hero, proof heading, panel sentences,
// manifesto, finale) keeps its deliberate size by role.

function landingFontSize(selector) {
  const css = readSource("app/(module-one)/landing.module.css");
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`${esc}\\s*\\{([^}]*)\\}`, "g");
  for (const m of css.matchAll(re)) {
    const f = m[1].match(/font-size:\s*([^;]+);/);
    if (f) return f[1].trim();
  }
  assert.fail(`no font-size found for landing selector ${selector}`);
}

test("landing: lead body 16px, body/buttons 14px, captions 12px, micro-labels 11px", () => {
  for (const sel of [
    ".sectionSub",
    ".proofIntro",
    ".honestyList",
    ".finale p:not(.eyebrow)",
  ]) {
    assert.equal(
      landingFontSize(sel),
      "var(--text-base)",
      `${sel} is lead body`,
    );
  }
  for (const sel of [
    ".textLink",
    ".navigation",
    ".themeToggle",
    ".login",
    ".previewPoints strong",
    ".previewPoints span:last-child",
    ".previewHeading h2",
    ".question",
    ".answer",
    ".tourRail button",
    ".demoChatBubble",
    ".demoCardTitle",
    ".demoCardRows",
    ".demoToast",
    ".demoList li",
    ".demoAction",
    ".demoGaugeLabel",
    ".demoAnswer",
    ".report summary",
    ".report h3",
    ".phoneNote",
    ".phoneRow",
    ".phoneFoot",
    ".footer",
    ".footerTitle",
  ]) {
    assert.equal(
      landingFontSize(sel),
      "var(--text-sm)",
      `${sel} is body/button`,
    );
  }
  for (const sel of [
    ".heroNote",
    ".previewNav button",
    ".answer dl",
    ".demoNote",
    ".demoChips span",
    ".finePrint",
    ".phoneRowSub",
    ".phoneCaption",
    ".footerBottom",
  ]) {
    assert.equal(landingFontSize(sel), "var(--text-xs)", `${sel} is a caption`);
  }
  for (const sel of [".morphCaption", ".previewTitle"]) {
    assert.equal(
      landingFontSize(sel),
      "var(--text-fv-caption)",
      `${sel} is a micro-label`,
    );
  }
});

test("landing: stat values and display type keep their role sizes", () => {
  assert.equal(
    landingFontSize(".heroPrimary"),
    "var(--text-base)",
    "hero primary CTA is 16px",
  );
  assert.equal(
    landingFontSize(".finalePrimary"),
    "1.125rem",
    "finale oversized CTA is 18px",
  );
  assert.equal(
    landingFontSize(".totals dd"),
    "clamp(0.875rem, 1.4vw, 1rem)",
    "mock totals strip stat is 14–16px",
  );
  assert.equal(
    landingFontSize(".phoneTitle"),
    "1.25rem",
    "phone mock title matches the phone wordmark at 20px",
  );
  assert.equal(
    landingFontSize(".heroStats dd"),
    "clamp(1.4rem, 2.4vw, 1.9rem)",
    "hero strip stat values share one fluid size",
  );
  assert.equal(
    landingFontSize(".proofValue"),
    "clamp(2rem, 3.4vw, 2.75rem)",
    "proof strip stat values share one fluid size",
  );
  // Display type earns its size by role — not shrunk for being large.
  assert.equal(landingFontSize(".hero h1"), "var(--text-fv-hero)");
  assert.equal(landingFontSize(".proofHeading"), "var(--text-fv-title)");
  assert.equal(
    landingFontSize(".panelSentence"),
    "clamp(2rem, 4.4vw, 3.25rem)",
  );
  assert.equal(landingFontSize(".manifestoText"), "clamp(1.9rem, 4vw, 3rem)");
  assert.equal(landingFontSize(".finale h2"), "clamp(2.5rem, 6vw, 4.5rem)");
});

test("landing: the 15 micro-labels raised 3 Dec stay at the 11px caption", () => {
  // Verdict on the previous fix's 15 raises: all 15 are mono
  // uppercase micro-labels (stat labels, chart axes, badge/chip
  // text, mock chrome) — 11px is the right size for every one, so
  // all stay. The mock window title (.previewTitle) joins them at
  // 11px, matching the tour demo bar.
  for (const sel of [
    ".heroStats dt",
    ".previewTitle > span:last-child",
    ".previewHeading > span",
    ".totals dt",
    ".bars li",
    ".liveBadge",
    ".tourTick",
    ".demoBar",
    ".demoSubhead",
    ".demoFact",
    ".demoTag",
    ".proofLabel",
    ".phoneStatus",
    ".phoneDemoTag",
    ".phoneEyebrow",
  ]) {
    assert.equal(
      landingFontSize(sel),
      "var(--text-fv-caption)",
      `${sel} stays at the 11px caption`,
    );
  }
});

test("planning: surplus stat line 18px, body 14px, captions 12px", () => {
  const planning = readSource("app/planning/planning-view.tsx");
  assert.ok(
    planning.includes('className="mt-3 text-lg"') &&
      planning.includes("Surplus to plan with:"),
    "the surplus stat line is text-lg (18px)",
  );
  assert.doesNotMatch(planning, /text-\[/, "no arbitrary text sizes");
  assert.match(planning, /text-xs/, "captions and the small Refresh button");
  assert.match(planning, /text-sm/, "body copy");
});

test("settings: six section titles, body 14px, captions 12px", () => {
  const settings = readSource("app/(module-one)/settings/settings-form.tsx");
  assert.equal(
    (settings.match(/className="fv-section-title"/g) ?? []).length,
    6,
    "Profile / Bank account / Display / Notifications / Data export / Delete account",
  );
  assert.doesNotMatch(settings, /text-\[/, "no arbitrary text sizes");
  assert.match(settings, /text-sm/, "body copy");
  assert.match(settings, /text-xs/, "captions and segmented controls");
});

test("onboarding: step titles 28–32px, completion stats 18px, income input stays plain", () => {
  const form = readSource("app/(module-one)/onboarding/onboarding-form.tsx");
  assert.equal(
    (form.match(/text-title/g) ?? []).length,
    4,
    "three step headings + the setup-complete heading",
  );
  assert.match(
    form,
    /className="mt-4 text-4xl leading-tight font-medium tracking-tight"/,
    "guide display headline is text-4xl (36px)",
  );
  assert.equal(
    (form.match(/fv-money mt-1 text-lg font-semibold/g) ?? []).length,
    3,
    "income / fixed expenses / savings target share one stat size",
  );
  // Commit 06fa143: the income input is a plain dash-input (14px) —
  // no size class on it, ever again.
  const income = form.match(
    /className="([^"]+)"\s+inputMode="decimal"\s+name="monthly_income"/,
  );
  assert.ok(income, "monthly income input found");
  assert.equal(income[1], "dash-input w-full");
  assert.doesNotMatch(form, /text-\[/, "no arbitrary text sizes");
});

// --- Hierarchy pass (3 Dec 2026): market / portfolio / screener /
// readiness, role-based. Same role = same size across these pages:
// page title 40–56px (text-fv-title), section eyebrow 11–12px mono
// uppercase, sub-section heading 20px (text-xl), panel-internal
// subsection title 16px (text-base semibold — below the shared
// 20px panel title), stat
// value 30px (text-3xl) in a primary strip / 24px (text-2xl) in a
// secondary strip with every value in one strip identical, stat
// label 11–12px, body/button/input/table cell 14px (text-sm),
// table header 11–12px, caption 12px (text-xs), badge 11px
// (text-fv-caption), chart label 11px, change pill 13px.
// Verdicts on the previous fix's raises: the readiness SVG labels
// 9→11 (axis ticks, month labels) are chart labels — 11px is the
// right size, all three stay; the market annual-range note
// 10.08→11 is a range-endpoint caption — 11px is right, it stays.

function marketFontSize(selector) {
  const css = readSource("app/(module-two)/market/market.css");
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`${esc}\\s*\\{([^}]*)\\}`, "g");
  let found;
  for (const m of css.matchAll(re)) {
    const f = m[1].match(/font-size:\s*([^;]+);/);
    if (f) found = f[1].trim();
  }
  // Last match wins: market.css carries dead first definitions
  // (.market-intro h1, .benchmark-price, .benchmark-change) that a
  // later rule overrides at equal specificity.
  assert.ok(found !== undefined, `no font-size found for ${selector}`);
  return found;
}

test("market: page title, eyebrow labels, card titles and stat values by role", () => {
  assert.equal(
    marketFontSize(".market-workspace .market-intro h1"),
    "var(--text-fv-title)",
    "page title is the 40–56px title token (Phase 4 rule wins over the dead 22–34px first rule)",
  );
  assert.equal(
    marketFontSize(".market-workspace .market-intro .finance-panel-title"),
    "var(--text-fv-eyebrow)",
    "page eyebrow is the 11px mono uppercase token",
  );
  assert.equal(
    marketFontSize(".benchmark h3"),
    "1.25rem",
    "index/commodity card name is a 20px card title",
  );
  assert.equal(
    marketFontSize(".fv4-index-price"),
    "clamp(1.75rem, 2.5vw, 2.25rem)",
    "index price is a 28–36px stat value (wins over the dead 1.25rem revamp .benchmark-price)",
  );
  assert.equal(
    marketFontSize(".fv4-movers-price"),
    "clamp(2rem, 3vw, 2.75rem)",
    "featured mover price is the deck's 32–44px hero stat",
  );
  assert.equal(
    marketFontSize(".fv4-case-price"),
    "clamp(3rem, 7vw, 4.5rem)",
    "stock case-study price is the 48–72px hero figure",
  );
  assert.equal(
    marketFontSize(".fv4-fact-grid dd"),
    "1.375rem",
    "fact-grid values share one 22px stat size",
  );
  assert.equal(
    marketFontSize(".fv4-section-num strong"),
    "1.5rem",
    "numbered-section numeral is a 24px sub-section figure",
  );
  assert.equal(
    marketFontSize(".fv4-change-pill"),
    "0.8125rem",
    "change pill is a compact 13px figure",
  );
  assert.equal(
    marketFontSize(".screen-results > h3"),
    "1.25rem",
    "screener results heading is a 20px sub-section heading",
  );
});

test("market: labels, captions and table roles on one scale", () => {
  const css = readSource("app/(module-two)/market/market.css");
  for (const sel of [
    ".stock-snapshot dt",
    ".benchmark-change",
    ".breadth-data > div:last-child",
    ".global-top10-name small",
  ]) {
    assert.equal(
      marketFontSize(sel),
      "0.75rem",
      `${sel} is a 12px label/caption`,
    );
  }
  // Combined selectors: the muted/caption block and the desk-label
  // block share one rule each — pin them by raw pattern.
  assert.match(
    css,
    /\.desk-muted,\s*\.benchmark small,\s*\.benchmark-chart figcaption,\s*\.stock-table small,\s*\.market-ranking small,\s*\.breadth-strip p \{[^}]*font-size: 0\.75rem;/,
    "desk-muted caption block is 12px",
  );
  assert.match(
    css,
    /\.desk-label,\s*\.market-ranking h4 \{[^}]*font-size: 0\.75rem;/,
    "desk-label / ranking subheading block is 12px",
  );
  assert.equal(
    marketFontSize(".stock-snapshot dd"),
    "1rem",
    "snapshot value is a 16px stat value over its 12px label",
  );
  assert.equal(
    marketFontSize(".market-ranking li a"),
    "0.875rem",
    "ranking ticker is 14px",
  );
  assert.equal(
    marketFontSize(".market-ranking li > .ranking-metric"),
    "0.875rem",
    "ranking metric is a 14px row value",
  );
  assert.equal(
    marketFontSize(".stock-table th"),
    "0.72rem",
    "table header stays 11.5px uppercase",
  );
  assert.equal(
    marketFontSize(".stock-table td"),
    "0.875rem",
    "table cell is 14px",
  );
  for (const sel of [
    ".stock-table small",
    ".stock-table td[data-label]::before",
    ".market-ranking .annual-range small",
  ]) {
    assert.equal(
      marketFontSize(sel),
      "var(--text-fv-caption)",
      `${sel} is an 11px caption (annual-range note: previous fix's raise stands)`,
    );
  }
  for (const sel of [
    ".screen-fields label",
    ".advanced-screen summary",
    ".market-status",
    ".breadth-counts",
    ".news-title",
    ".allocation-list li",
    ".holding-facts",
    ".allocation-list",
    ".ai-dock-guest",
    ".ai-message",
  ]) {
    assert.equal(marketFontSize(sel), "0.875rem", `${sel} is 14px body`);
  }
  for (const sel of [".row-actions", ".ai-fallback-note", ".ai-unverified"]) {
    assert.equal(
      marketFontSize(sel),
      "0.75rem",
      `${sel} is a 12px secondary note/action`,
    );
  }
  // Combined selector: the row-action links match their container.
  assert.match(
    css,
    /\.row-actions a,\s*\.row-actions button \{[^}]*font-size: 0\.75rem;/,
    "row-action links are 12px like their container",
  );
  // Section labels are 12px uppercase eyebrows, not 28px headings.
  assert.match(
    css,
    /\.market-workspace \.desk-heading h3,\s*\.market-rankings h3 \{[^}]*font-size: var\(--text-xs\);/,
    "desk/rankings headings are 12px eyebrow labels",
  );
});

test("market: Ask dock — panel heading 20px, buttons/body 14px, badges 11px", () => {
  assert.equal(
    marketFontSize(".ai-dock-header h2"),
    "1.25rem",
    "dock panel heading is a 20px sub-section heading",
  );
  for (const sel of [
    ".ai-dock-button",
    ".ai-dock-tabs button",
    ".ai-suggestions button",
  ]) {
    assert.equal(marketFontSize(sel), "0.875rem", `${sel} is a 14px button`);
  }
  assert.equal(
    marketFontSize(".ai-dock-context"),
    "0.6875rem",
    "dock context line is an 11px mono caption",
  );
  assert.equal(
    marketFontSize(".ai-citation-chip"),
    "var(--text-fv-caption)",
    "citation chip is an 11px badge",
  );
  assert.equal(
    marketFontSize(".ai-dock-quick button"),
    "0.75rem",
    "quick chips are 12px secondary buttons",
  );
});

test("portfolio / holdings / screener: one size per stat strip, titles by role", () => {
  const portfolio = readSource("app/(module-two)/market/portfolio.tsx");
  assert.equal(
    (portfolio.match(/font-fv-serif text-3xl leading-9/g) ?? []).length,
    5,
    "Current value / Day P&L / Gain-loss / XIRR / Estimated annual dividends all render at text-3xl (30px) in one strip",
  );
  assert.doesNotMatch(
    portfolio,
    /text-2xl leading-8/,
    "no 24px value is left in the portfolio strip",
  );
  assert.equal(
    (portfolio.match(/font-mono text-lg/g) ?? []).length,
    1,
    "analytics-grid secondary stat values share one 18px size",
  );
  const holdings = readSource("app/(module-two)/market/holdings.tsx");
  assert.equal(
    (holdings.match(/<h3 className="text-xl font-semibold">/g) ?? []).length,
    2,
    "featured + deck holding names are 20px card titles",
  );
  const profile = readSource(
    "app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
  );
  assert.equal(
    (profile.match(/<h2 className="text-xl font-semibold">/g) ?? []).length,
    1,
    "stock name is a 20px title under the hero price",
  );
  const screener = readSource("app/(module-two)/market/screener.tsx");
  assert.equal(
    (screener.match(/mt-0\.5 font-mono text-sm/g) ?? []).length,
    3,
    "screener mini-metrics (P/E / RSI / 1 month) are 14px values under 12px labels",
  );
});

test("optimizer / alerts / readiness: panel-internal titles 16px, SVG labels 11px", () => {
  const optimizer = readSource("app/(module-two)/market/optimizer.tsx");
  assert.equal(
    (optimizer.match(/className="text-base font-semibold"/g) ?? []).length,
    5,
    "all four step titles are 16px — above 14px body, below the 20px panel title — plus the step-4 no-suggestion title (5 Dec 2026: step 4 renders an honest empty state when no holding beats the risk-free rate)",
  );
  assert.match(
    optimizer,
    /min-w-\[420px\] text-left text-sm/,
    "frontier-values table cells are 14px",
  );
  assert.match(
    optimizer,
    /py-2\.5 text-sm leading-6 text-dash-muted/,
    "comparison reason cell is 14px",
  );
  const alerts = readSource("app/(module-two)/market/alerts-manager.tsx");
  assert.equal(
    (alerts.match(/mt-6 text-base font-semibold/g) ?? []).length,
    2,
    "Active / Triggered subsection titles are 16px",
  );
  assert.equal(
    (alerts.match(/font-fv-serif text-3xl leading-none/g) ?? []).length,
    2,
    "Active-alerts and Triggered-today counts share one 30px stat size",
  );
  const readiness = readSource("app/readiness/readiness-view.tsx");
  assert.equal(
    (readiness.match(/text-base font-semibold/g) ?? []).length,
    2,
    "Score history / What would move the score are 16px subsection titles",
  );
  assert.equal(
    (readiness.match(/fontSize=\{11\}/g) ?? []).length,
    3,
    "readiness SVG axis/month labels stay at 11px (previous fix's raise stands)",
  );
  assert.doesNotMatch(
    readiness,
    /fontSize=\{[0-9]\}/,
    "no single-digit SVG size",
  );
});

// --- Hierarchy pass (3 Dec 2026): dashboard / bills / goals /
// transactions, role-based. Same role = same size on these pages:
// page title 40–56px (text-fv-title), section heading 28–32px
// (text-fv-section, FvSectionHeader), sub-section / panel heading
// 20px, stat value = its strip's figure size, stat label 11px mono
// uppercase, body/buttons/inputs/table cells 14px (text-sm), table
// header 12px uppercase, caption 12px (text-xs), badge 11px,
// chart label 11px (text-fv-caption floor). The ProofStrip count
// sizing above is owned by the coordinator's revert.

// Return the declaration block for `selector { ... }` — the first
// match that starts a line (or the file), so a density override or
// a more specific selector never shadows the base rule.
function ruleBlock(css, selector) {
  const needle = `${selector} {`;
  let at = css.indexOf(needle);
  while (at > 0 && css[at - 1] !== "\n") {
    at = css.indexOf(needle, at + 1);
  }
  assert.ok(at >= 0, `${selector} exists`);
  return css.slice(at, css.indexOf("}", at));
}

test("dashboard/bills/goals/transactions: page titles are display size, 40–56px serif", () => {
  const shell = readSource("app/(module-one)/dashboard/app-shell.tsx");
  assert.match(
    shell,
    /<h1 className="font-fv-serif text-fv-title text-on-canvas">/,
    "AppShell h1 (Bills / Goals / Transactions / Rules) is text-fv-title",
  );
  const tracker = readSource("app/(module-one)/dashboard/tracker-overview.tsx");
  assert.match(
    tracker,
    /<h1 className="font-fv-serif text-fv-title text-on-canvas leading-none">/,
    "Dashboard 'Your money' stays text-fv-title",
  );
  const goal = readSource("app/goals/[id]/goal-view.tsx");
  assert.doesNotMatch(
    goal,
    /<h2 className="mt-3 font-fv-serif text-fv-title leading-none">/,
    "Goal detail hero does NOT repeat the name as a second 56px heading — the AppShell h1 is the single page title (hierarchy pass, 3 Dec 2026)",
  );
});

test("settings: PageHeader title is the same display size as other page titles", () => {
  // Hierarchy pass (3 Dec 2026): Settings was the only page whose
  // title used fv-page-title (28–32px) while every other page title
  // is text-fv-title (40–56px). Same role = same size.
  const states = readSource("components/states.tsx");
  assert.match(
    states,
    /<h1 className="font-fv-serif text-fv-title">/,
    "PageHeader h1 is text-fv-title, matching the AppShell page titles",
  );
});

test("panel headings are 20px app-wide (shared .finance-panel-title)", () => {
  // Hierarchy pass (3 Dec 2026): panel titles were 17px in globals
  // with a scoped 20px override on shell pages only — the same role
  // at two sizes. Unified to 20px in globals: clearly above 14px
  // body, clearly below 28–32px section headings, and matching the
  // 20px market panel titles (benchmark / results / dock headings).
  const globals = readSource("app/globals.css");
  assert.ok(
    ruleBlock(globals, ".finance-panel-title").includes("font-size: 1.25rem;"),
    "globals .finance-panel-title is 20px app-wide",
  );
  const dashModule = readSource(
    "app/(module-one)/dashboard/dashboard.module.css",
  );
  assert.doesNotMatch(
    dashModule,
    /\.root :global\(\.finance-panel-title\)/,
    "no scoped panel-title override remains — globals owns the size",
  );
});

test("dashboard: stat figures read as figures — metric 14px, goals rows 14px, overview base 14px", () => {
  const css = readSource(
    "app/(module-one)/dashboard/tracker-overview.module.css",
  );
  assert.ok(
    ruleBlock(css, ".overview").includes("font-size: 0.875rem;"),
    "tracker body text is 14px",
  );
  assert.ok(
    ruleBlock(css, ".metric dd").includes("font-size: 0.875rem;"),
    "metric Actual/Target figures are 14px, not label-sized 11px",
  );
  assert.ok(
    ruleBlock(css, ".goals").includes("font-size: 0.875rem;"),
    "goal-progress name and % are 14px",
  );
  assert.ok(
    ruleBlock(css, ".topSpendingRow strong").includes("font-size: 1rem;"),
    "top-spending row figures are 16px",
  );
  assert.ok(
    ruleBlock(css, ".topSpendingRow span").includes("font-size: 0.875rem;"),
    "top-spending row labels are 14px body",
  );
  assert.ok(
    ruleBlock(css, ".expenseTotal").includes("font-size: 0.875rem;"),
    "expense-breakdown total is 14px",
  );
  assert.ok(
    ruleBlock(css, ".highlight > span").includes("font-size: 0.875rem;"),
    "highest income/spending figures are 14px",
  );
  assert.ok(
    ruleBlock(css, ".highlight strong").includes("font-size: 0.875rem;"),
    "highlight item names are 14px body",
  );
  assert.ok(
    ruleBlock(css, ".inlineNotice").includes("font-size: 0.875rem;"),
    "empty-state notices are 14px sentences",
  );
  assert.ok(
    ruleBlock(css, ".bankDerivation").includes("font-size: 0.75rem;"),
    "net-worth derivation is 12px small text",
  );
  assert.ok(
    ruleBlock(css, ".snapshotStats .snapshotPayday dd").includes(
      "font-size: 0.875rem;",
    ),
    "payday line is 14px body",
  );
  // Density keeps its ordering around the new 14px base.
  assert.ok(
    ruleBlock(css, ':global([data-density="compact"]) .metric dd').includes(
      "font-size: 0.75rem;",
    ),
    "compact metric figures step down to 12px",
  );
  assert.ok(
    ruleBlock(css, ':global([data-density="comfortable"]) .metric dd').includes(
      "font-size: 1rem;",
    ),
    "comfortable metric figures step up to 16px",
  );
});

test("dashboard: Net/Gross toggle is a 14px button with columns wide enough for GROSS", () => {
  const css = readSource(
    "app/(module-one)/dashboard/tracker-overview.module.css",
  );
  assert.ok(
    ruleBlock(css, ".toggle button").includes("font-size: var(--text-sm);"),
    "toggle labels are 14px buttons",
  );
  assert.ok(
    ruleBlock(css, ".toggle").includes(
      "grid-template-columns: 4.5rem 1.65rem 4.5rem;",
    ),
    "toggle columns widen to 4.5rem so 14px GROSS fits",
  );
  assert.ok(
    ruleBlock(css, '.toggle button[aria-pressed="false"]::after').includes(
      "inset: 0.3rem 4.5rem 0;",
    ),
    "track overlay inset follows the widened columns",
  );
});

test("dashboard/bills/goals/transactions: buttons are 14px", () => {
  const globals = readSource("app/globals.css");
  assert.ok(
    ruleBlock(
      globals,
      "  .dash-small-button,\n  .dash-icon-button,\n  .dash-primary",
    ).includes("font-size: var(--text-sm);"),
    "dash buttons are 14px",
  );
  const fvMoney = readSource("components/fv-money.tsx");
  assert.match(
    fvMoney,
    /px-3\.5 py-1\.5 text-sm font-semibold transition-colors/,
    "MonthPills are 14px",
  );
  assert.match(
    fvMoney,
    /px-3\.5 py-1\.5 text-sm font-semibold whitespace-nowrap/,
    "FvSegmented is 14px",
  );
  assert.match(
    fvMoney,
    /px-5 py-2\.5 text-sm font-semibold text-fv-ink/,
    "FvGhostButton is 14px",
  );
  assert.match(
    fvMoney,
    /px-5 py-2\.5 text-sm font-bold transition-colors/,
    "FvVoltButton is 14px",
  );
  const dialog = readSource("components/fv-dialog.tsx");
  assert.match(
    dialog,
    /px-5 py-2\.5 text-sm font-semibold text-fv-ink/,
    "FvDialogActions Cancel is 14px",
  );
  assert.match(
    dialog,
    /px-5 py-2\.5 text-sm font-bold transition-colors/,
    "FvDialogActions primary is 14px",
  );
  const nav = readSource("components/pill-nav.tsx");
  assert.match(
    nav,
    /rounded-full px-3 py-2 text-sm font-medium whitespace-nowrap/,
    "pill-nav items are 14px",
  );
  assert.match(
    nav,
    /px-3\.5 py-2 text-sm font-bold whitespace-nowrap/,
    "pill-nav Add money is 14px",
  );
  assert.match(
    readSource("app/bills/bills-view.tsx"),
    /px-3 text-sm font-bold"\s*>\s*Add bill/,
    "Bills Add bill is 14px",
  );
  assert.match(
    readSource("app/goals/goals-view.tsx"),
    /px-3 text-sm font-bold"\s*>\s*Add goal/,
    "Goals Add goal is 14px",
  );
  assert.match(
    readSource("app/transactions/transactions-view.tsx"),
    /px-3 text-sm font-semibold text-on-canvas disabled:opacity-40"\s*>\s*Download CSV/,
    "Transactions Download CSV is 14px",
  );
});

test("bills/goals/transactions: form labels are 14px and inputs are 14px", () => {
  const bills = readSource("app/bills/bills-view.tsx");
  assert.match(bills, /flex items-center gap-2 text-sm text-fv-muted/);
  assert.match(bills, /className="fv-input py-2 text-sm"/);
  const goal = readSource("app/goals/[id]/goal-view.tsx");
  assert.equal(
    (goal.match(/<label className="text-sm text-fv-muted">/g) ?? []).length,
    3,
    "goal detail Amount / Date / Note labels are 14px",
  );
  const drawer = readSource("app/transactions/transaction-drawer.tsx");
  assert.equal(
    (drawer.match(/<label className="text-sm text-fv-muted">/g) ?? []).length,
    6,
    "drawer Merchant / Amount / Category / Date / split labels are 14px",
  );
  const rules = readSource("app/transactions/rules/rules-view.tsx");
  assert.match(rules, /min-w-64 flex-1 text-sm text-fv-muted/);
  assert.match(rules, /min-w-48 flex-1 text-sm text-fv-muted/);
  const tx = readSource("app/transactions/transactions-view.tsx");
  assert.doesNotMatch(tx, /fv-input ml-2 py-2 text-xs/);
  assert.doesNotMatch(tx, /<label className="text-xs text-fv-muted">/);
  const form = readSource("app/(module-one)/dashboard/dashboard-dialog.tsx");
  assert.match(
    form,
    /<p className="text-sm text-fv-muted">\n\s{8}Saved to your account/,
  );
  assert.match(form, /<label className="fv-form text-sm text-fv-muted">/);
});

test("dashboard/bills/goals/transactions: table headers 12px uppercase, cells 14px, badges 11px", () => {
  for (const file of [
    "app/(module-one)/dashboard/recent-transactions.tsx",
    "app/transactions/transactions-view.tsx",
    "app/goals/[id]/goal-view.tsx",
    "app/(module-one)/dashboard/dashboard-dialog.tsx",
  ]) {
    const src = readSource(file);
    assert.match(
      src,
      /<thead className="text-xs text-fv-muted uppercase">/,
      `${file}: table headers are 12px uppercase`,
    );
  }
  const recent = readSource(
    "app/(module-one)/dashboard/recent-transactions.tsx",
  );
  assert.match(recent, /<table className="w-full text-left text-sm">/);
  const tx = readSource("app/transactions/transactions-view.tsx");
  assert.match(tx, /px-2 py-0\.5 text-\[11px\] text-fv-muted/);
  assert.match(tx, /px-2\.5 py-0\.5 text-\[11px\] font-medium text-fv-ink/);
  const goals = readSource("app/goals/goals-view.tsx");
  assert.match(goals, /text-\[11px\] font-semibold/);
  const nav = readSource("app/(module-one)/dashboard/navigation.tsx");
  assert.match(nav, /px-1 text-\[11px\] font-semibold text-\[#122d28\]/);
});

test("dashboard/bills/goals/transactions: captions stay 12px and chart labels stay 11px", () => {
  const tx = readSource("app/transactions/transactions-view.tsx");
  assert.match(
    tx,
    /<p className="text-xs text-fv-muted">\n\s{16}Showing/,
    "Showing X of Y stays a 12px caption",
  );
  const goals = readSource("app/goals/goals-view.tsx");
  assert.match(
    goals,
    /<p className="mt-1\.5 text-xs leading-5 text-fv-muted">/,
    "goal card target/date sub-line stays 12px",
  );
  const css = readSource(
    "app/(module-one)/dashboard/tracker-overview.module.css",
  );
  assert.ok(
    ruleBlock(css, ".axis").includes("font-size: var(--text-fv-caption);"),
    "chart axis labels stay at the 11px floor",
  );
  assert.ok(
    ruleBlock(css, ".expenseAmounts").includes(
      "font-size: clamp(var(--text-fv-caption), 0.8vw, 0.75rem);",
    ),
    "expense bar amounts stay chart labels at the 11px floor",
  );
  assert.match(
    css,
    /\.goalScale \{\n\s{2}display: flex;[^}]*font-size: var\(--text-fv-caption\);/s,
    "goal 0/50/100 scale stays an 11px chart label (not the grouped .mono/.axis/.goalScale font rule)",
  );
});

test("bills: calendar cells deliberately stay 12px (dense 7-across grid)", () => {
  const bills = readSource("app/bills/bills-view.tsx");
  assert.match(
    bills,
    /className=\{`mt-1 block w-full rounded px-1 py-0\.5 text-left text-xs leading-4/,
    "calendar bill buttons stay 12px — 14px would overflow the ~50px cells at 390px",
  );
  assert.match(
    bills,
    /className=\{`text-xs font-medium \$\{isToday/,
    "calendar day numbers stay 12px",
  );
});

test("dashboard/goals/transactions: dialog sub-headings are 20px; quiet stats and segments are 14px", () => {
  const review = readSource("app/(module-one)/dashboard/review-step.tsx");
  assert.match(review, /<h3 className="text-xl font-semibold">/);
  const goal = readSource("app/goals/[id]/goal-view.tsx");
  assert.match(goal, /<h3 className="text-xl font-medium">Add savings<\/h3>/);
  const drawer = readSource("app/transactions/transaction-drawer.tsx");
  assert.match(drawer, /<p className="text-xl font-medium">\n\s{14}Split /);
  const ui = readSource("app/(module-one)/dashboard/ui.tsx");
  assert.match(ui, /font-mono text-sm font-medium whitespace-nowrap/);
  const dashModule = readSource(
    "app/(module-one)/dashboard/dashboard.module.css",
  );
  assert.ok(
    ruleBlock(dashModule, ".miniValue").includes("font-size: 14px;"),
    "quiet-stat values are 14px",
  );
  assert.ok(
    ruleBlock(dashModule, ".seg button").includes("font-size: 14px;"),
    "segmented-control buttons are 14px",
  );
});

test("dashboard/bills/goals/transactions: density month pills keep ordering around the 14px base", () => {
  const globals = readSource("app/globals.css");
  assert.ok(
    ruleBlock(globals, '[data-density="compact"] .month-pills button').includes(
      "font-size: 0.75rem;",
    ),
    "compact month pills step down to 12px",
  );
  assert.ok(
    ruleBlock(
      globals,
      '[data-density="comfortable"] .month-pills button',
    ).includes("font-size: 1rem;"),
    "comfortable month pills step up to 16px",
  );
  assert.ok(
    ruleBlock(globals, ".fv-customize-head p").includes("font-size: 0.875rem;"),
    "customizer drawer description is 14px body",
  );
  assert.ok(
    ruleBlock(globals, ".fv-customize-reset").includes("font-size: 0.875rem;"),
    "customizer reset is a 14px button",
  );
});
