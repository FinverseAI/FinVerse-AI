#!/usr/bin/env node
/**
 * Fails CI when a production dependency has a high or critical npm
 * advisory that is not listed in security/audit-exceptions.json, or
 * whose exception is past its review date.
 *
 *   npm audit --omit=dev --json > audit.json || true
 *   node scripts/audit-check.mjs audit.json [exceptions.json]
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BLOCKING = new Set(["high", "critical"]);

/** Advisories (one per GHSA id) at high or critical severity. */
export function blockingAdvisories(audit) {
  const found = new Map();
  for (const [name, entry] of Object.entries(audit.vulnerabilities ?? {})) {
    for (const via of entry.via ?? []) {
      if (typeof via !== "object" || via === null) continue;
      const severity = via.severity ?? entry.severity;
      if (!BLOCKING.has(severity)) continue;
      const id =
        String(via.url ?? "")
          .split("/")
          .pop() || String(via.source);
      if (!found.has(id))
        found.set(id, { id, package: name, severity, title: via.title ?? "" });
    }
  }
  return [...found.values()];
}

/** Splits advisories into accepted and failing ones. */
export function checkAudit(audit, exceptionsFile, today) {
  const exceptions = new Map(
    (exceptionsFile.exceptions ?? []).map((e) => [e.id, e]),
  );
  const accepted = [];
  const failing = [];
  for (const advisory of blockingAdvisories(audit)) {
    const exception = exceptions.get(advisory.id);
    if (!exception || !exception.reason) {
      failing.push({ ...advisory, why: "not reviewed" });
    } else if (!(exception.reviewBy >= today)) {
      failing.push({
        ...advisory,
        why: `exception expired on ${exception.reviewBy}`,
      });
    } else {
      accepted.push({ ...advisory, reviewBy: exception.reviewBy });
    }
  }
  return { accepted, failing };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [auditPath, exceptionsPath = "security/audit-exceptions.json"] =
    process.argv.slice(2);
  if (!auditPath) {
    console.error("usage: audit-check.mjs <audit.json> [exceptions.json]");
    process.exit(2);
  }
  const audit = JSON.parse(readFileSync(auditPath, "utf8"));
  if (audit.error) {
    console.error("npm audit did not run:", audit.error.summary ?? audit.error);
    process.exit(2);
  }
  const exceptions = JSON.parse(readFileSync(exceptionsPath, "utf8"));
  const today = new Date().toISOString().slice(0, 10);
  const { accepted, failing } = checkAudit(audit, exceptions, today);
  for (const a of accepted)
    console.log(
      `accepted ${a.id} ${a.severity} ${a.package} (review by ${a.reviewBy})`,
    );
  for (const f of failing)
    console.error(
      `FAIL ${f.id} ${f.severity} ${f.package}: ${f.title} [${f.why}]`,
    );
  console.log(
    `${failing.length} blocking, ${accepted.length} accepted high/critical advisories`,
  );
  process.exit(failing.length > 0 ? 1 : 0);
}
