import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");

function read(path) {
  return readFileSync(join(webRoot, path), "utf8");
}

// Count-up numbers on page open (2 Dec 2026): headline figures count
// up from 0 when the page opens (~600ms, instant under
// prefers-reduced-motion). The shared CountUp / AnimatedNumber do the
// work — nothing new is written from scratch. Only headline figures
// animate; list rows, table cells and counts stay static.

test("CountUp: the shared counter accepts a `from` value for mount animation", () => {
  const counter = read("components/fv-money.tsx");
  assert.match(
    counter,
    /export function CountUp\(\{\n {2}value,\n {2}format,\n {2}from,/,
  );
  assert.match(counter, /from\?: number;/);
  assert.match(counter, /const shown = useRef\(from \?\? value\);/);
  assert.match(
    counter,
    /const \[initialText\] = useState\(\(\) => format\(from \?\? value\)\);/,
  );
  assert.match(
    counter,
    /window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches/,
  );
});

test("CountUp: Money has an opt-in `animate` prop (static by default)", () => {
  const money = read("lib/money.tsx");
  assert.match(
    money,
    /import \{ CountUp \} from "\.\.\/components\/fv-money";/,
  );
  assert.match(money, /animate\?: boolean;/);
  assert.match(
    money,
    /<CountUp\s+value=\{value\}\s+format=\{\(current\) => formatINR\(current, compact\)\}\s+from=\{0\}/,
  );
});

test("CountUp: AnimatedNumber accepts `from` too (dashboard metrics)", () => {
  const tracker = read("app/(module-one)/dashboard/tracker-overview.tsx");
  assert.match(
    tracker,
    /function AnimatedNumber\(\{\n {2}value,\n {2}format,\n {2}from,/,
  );
  assert.match(tracker, /from\?: number;/);
});

test("CountUp: the dashboard's headline figures count up on mount", () => {
  const tracker = read("app/(module-one)/dashboard/tracker-overview.tsx");
  assert.match(tracker, /<CountUp\n\s+value=\{netRupees\}[\s\S]*?from=\{0\}/);
  assert.match(
    tracker,
    /<AnimatedNumber\s+value=\{actual\}\s+format=\{money\}\s+from=\{0\}/,
  );
  assert.match(
    tracker,
    /<AnimatedNumber\s+value=\{target\}\s+format=\{money\}\s+from=\{0\}/,
  );
  assert.match(
    tracker,
    /<AnimatedNumber\s+value=\{ratio\}\s+format=\{percent\}\s+from=\{0\}/,
  );
  assert.match(
    tracker,
    /<AnimatedNumber\s+value=\{Math\.abs\(item\.amount\)\}\s+format=\{money\}\s+from=\{0\}/,
  );
  assert.match(
    tracker,
    /<AnimatedNumber\s+value=\{groupTotal\}\s+format=\{money\}\s+from=\{0\}/,
  );
});

test("CountUp: bills, goals, planning and readiness headline figures animate", () => {
  assert.match(
    read("app/bills/bills-view.tsx"),
    /<Money value=\{forecast\.dueTotal\} animate \/>/,
  );
  assert.match(
    read("app/bills/bills-view.tsx"),
    /<Money value=\{forecast\.projectedCash\} animate \/>/,
  );
  assert.match(
    read("app/goals/goals-view.tsx"),
    /<Money value=\{pace\.saved\} animate \/>/,
  );
  assert.match(
    read("app/planning/planning-view.tsx"),
    /<Money value=\{plan\.income\} animate \/>/,
  );
  assert.match(
    read("app/planning/planning-view.tsx"),
    /<Money value=\{surplus\} animate \/>/,
  );
  const readiness = read("app/readiness/readiness-view.tsx");
  assert.match(
    readiness,
    /import \{ CountUp, FvRing \} from "\.\.\/\.\.\/components\/fv-money";/,
  );
  assert.match(
    readiness,
    /<CountUp\n\s+value=\{display\.score\}[\s\S]*?from=\{0\}/,
  );
});

test("CountUp: portfolio totals and the featured holding animate", () => {
  const portfolio = read("app/(module-two)/market/portfolio.tsx");
  assert.match(
    portfolio,
    /<CountUp\n\s+value=\{group\[pick\]\}[\s\S]*?from=\{0\}/,
  );
  const holdings = read("app/(module-two)/market/holdings.tsx");
  assert.match(
    holdings,
    /<CountUp\n\s+value=\{featured\.currentValue\}[\s\S]*?from=\{0\}/,
  );
});

test("CountUp: list rows and table cells stay static (no animate prop)", () => {
  // Bill amounts in the bills list and holding rows are plain Money.
  const bills = read("app/bills/bills-view.tsx");
  assert.match(bills, /\{<Money value=\{bill\.amount\} \/>\}/);
  const holdings = read("app/(module-two)/market/holdings.tsx");
  assert.doesNotMatch(
    holdings,
    /<Money value=\{holding\.currentValue\} animate/,
  );
});
