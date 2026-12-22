import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const PAGES = ["refunds", "support", "grievance"];

for (const page of PAGES) {
  test(`legal/${page} is a draft LegalPage with its own metadata`, () => {
    const source = read(`app/legal/${page}/page.tsx`);
    assert.match(source, /<LegalPage\b/);
    assert.match(source, /export const metadata/);
  });

  test(`legal/${page} invents no contact address`, () => {
    const source = read(`app/legal/${page}/page.tsx`);
    assert.doesNotMatch(source, /[\w.+-]+@[\w-]+\.[\w.]+/);
    assert.doesNotMatch(source, /\+91|\b\d{10}\b/);
  });

  test(`legal/${page} is linked from the legal footer, landing footer and sitemap`, () => {
    assert.match(read("lib/legal.ts"), new RegExp(`"/legal/${page}"`));
    assert.match(
      read("app/(module-one)/landing-page.tsx"),
      new RegExp(`/legal/${page}"`),
    );
    assert.match(read("app/sitemap.ts"), new RegExp(`"${page}"`));
    assert.match(read("e2e/a11y.spec.ts"), new RegExp(`"/legal/${page}"`));
  });
}

test("legal page footer links every legal page", () => {
  const source = read("components/legal-page.tsx");
  for (const key of [
    "privacy",
    "terms",
    "ai",
    "refunds",
    "support",
    "grievance",
  ]) {
    assert.match(source, new RegExp(`LEGAL_LINKS\\.${key}\\b`));
  }
});

test("support email stays unset until the team publishes one", () => {
  assert.match(read("lib/legal.ts"), /SUPPORT[^=]*=\s*{\s*email:\s*null/);
});

test("refund policy matches the payment rules in the code", () => {
  const refunds = read("app/legal/refunds/page.tsx");
  // A top-up is refundable only while unspent (assertWalletCoversRefund).
  assert.match(refunds, /still unspent/);
  // Demo payments are never refundable.
  assert.match(refunds, /Demo payments/);
  // No bank or gateway timeline is promised.
  assert.doesNotMatch(refunds, /\b\d+\s*(working|business)?\s*days\b/i);
});
