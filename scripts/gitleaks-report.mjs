#!/usr/bin/env node
/**
 * Turns a gitleaks JSON report into GitHub annotations (file, line,
 * rule and commit only; never the secret) and fails if it found any.
 *
 *   node scripts/gitleaks-report.mjs gitleaks.json
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** One annotation line per finding, without the matched value. */
export function annotations(findings) {
  return findings.map(
    (f) =>
      `::error file=${f.File},line=${f.StartLine}::gitleaks ${f.RuleID} in commit ${String(f.Commit).slice(0, 7)}`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const findings = JSON.parse(readFileSync(process.argv[2], "utf8")) ?? [];
  for (const line of annotations(findings)) console.log(line);
  console.log(`${findings.length} possible secrets found`);
  process.exit(findings.length > 0 ? 1 : 0);
}
