import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { checkAudit } from "../../../scripts/audit-check.mjs";

const audit = {
  vulnerabilities: {
    next: {
      severity: "critical",
      via: [
        {
          url: "https://github.com/advisories/GHSA-aaaa",
          severity: "critical",
          title: "RCE",
        },
      ],
    },
    prisma: { severity: "high", via: ["@prisma/config"] },
    xlsx: {
      severity: "high",
      via: [
        {
          url: "https://github.com/advisories/GHSA-bbbb",
          severity: "high",
          title: "ReDoS",
        },
      ],
    },
    glob: {
      severity: "moderate",
      via: [
        {
          url: "https://github.com/advisories/GHSA-cccc",
          severity: "moderate",
        },
      ],
    },
  },
};

test("unlisted high or critical advisories fail; moderate ones are ignored", () => {
  const { failing, accepted } = checkAudit(
    audit,
    { exceptions: [] },
    "2026-12-21",
  );
  assert.deepEqual(failing.map((f) => f.id).sort(), ["GHSA-aaaa", "GHSA-bbbb"]);
  assert.equal(accepted.length, 0);
});

test("a reviewed exception is accepted until its review date", () => {
  const exceptions = {
    exceptions: [
      { id: "GHSA-bbbb", reason: "write only", reviewBy: "2027-03-31" },
    ],
  };
  assert.deepEqual(
    checkAudit(audit, exceptions, "2027-03-31").accepted.map((a) => a.id),
    ["GHSA-bbbb"],
  );
  const later = checkAudit(audit, exceptions, "2027-04-01");
  assert.match(later.failing.find((f) => f.id === "GHSA-bbbb").why, /expired/);
});

test("an exception without a reason does not count", () => {
  const { failing } = checkAudit(
    audit,
    { exceptions: [{ id: "GHSA-aaaa", reviewBy: "2099-01-01" }] },
    "2026-12-21",
  );
  assert.ok(failing.some((f) => f.id === "GHSA-aaaa"));
});

test("every recorded exception has a reason and a review date", () => {
  const file = JSON.parse(
    readFileSync(
      new URL("../../../security/audit-exceptions.json", import.meta.url),
    ),
  );
  for (const e of file.exceptions) {
    assert.match(e.id, /^GHSA-/);
    assert.ok(e.reason.length > 40, e.id);
    assert.match(e.reviewBy, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("secret scan annotations never include the matched value", async () => {
  const { annotations } = await import("../../../scripts/gitleaks-report.mjs");
  const [line] = annotations([
    {
      File: "apps/x.ts",
      StartLine: 3,
      RuleID: "generic-api-key",
      Commit: "abcdef123456",
      Secret: "sk-live-SHOULD-NOT-APPEAR",
      Match: "key = sk-live-SHOULD-NOT-APPEAR",
    },
  ]);
  assert.equal(
    line,
    "::error file=apps/x.ts,line=3::gitleaks generic-api-key in commit abcdef1",
  );
  assert.doesNotMatch(line, /SHOULD-NOT-APPEAR/);
});
