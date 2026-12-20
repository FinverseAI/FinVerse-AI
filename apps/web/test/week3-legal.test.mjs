import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const repo = (p) =>
  readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");

const legal = await import("../lib/legal.ts");
const dataMap = await import("../../../scripts/data-map.mjs");

test("policy version is the same in the web app and the API", () => {
  const api = repo("apps/backend/src/privacy/privacy.constants.ts");
  const version = api.match(/POLICY_VERSION = '([^']+)'/)?.[1];
  assert.equal(legal.POLICY_VERSION, version);
});

test("data map covers every table and docs/data-map.md is current", () => {
  const models = dataMap.parseModels(repo("apps/backend/prisma/schema.prisma"));
  assert.ok(models.length >= 40);
  assert.deepEqual(
    dataMap.unmapped(models),
    [],
    "map every new table in scripts/data-map.mjs",
  );
  const doc = repo("docs/data-map.md").replace(/\r\n/g, "\n");
  assert.equal(doc, dataMap.render(models), "run: node scripts/data-map.mjs");
});

test("the notice names the same processors as the data map", () => {
  const notice = legal.PROCESSORS.map((p) => `${p.name} ${p.what}`).join(" ");
  const map = Object.values(dataMap.PROCESSORS).join(" ");
  for (const name of [
    "Neon",
    "Render",
    "OpenRouter",
    "Cashfree",
    "Resend",
    "Brevo",
    "Google",
    "Sentry",
  ]) {
    assert.ok(notice.includes(name), `notice lists ${name}`);
    assert.ok(map.includes(name), `data map lists ${name}`);
  }
});

test("retention periods in the notice match the retention job", () => {
  const constants = repo("apps/backend/src/privacy/privacy.constants.ts");
  const days = (key) =>
    Number(constants.match(new RegExp(`${key}: (\\d+)`))?.[1]);
  const text = legal.RETENTION.map((r) => `${r.what}: ${r.kept}`).join("\n");
  assert.match(
    text,
    new RegExp(`Companion chat messages: ${days("companionMessages")} days`),
  );
  assert.match(
    text,
    new RegExp(`Companion updates: ${days("companionUpdates")} days`),
  );
  assert.match(
    text,
    new RegExp(`AI accuracy checks[^:]*: ${days("guardrailChecks")} days`),
  );
});

test("legal pages exist, say they are drafts, and invent no contact", () => {
  const layout = read("components/legal-page.tsx");
  assert.match(layout, /Draft for review/);
  assert.match(layout, /LEGAL_REVIEWED \? null/);
  const privacy = read("app/legal/privacy/page.tsx").replace(/\s+/g, " ");
  for (const must of [
    "DPDP Act",
    "Data Protection Board",
    "GrievanceContact",
    "Withdraw consent",
    "18",
  ]) {
    assert.ok(privacy.includes(must), `privacy notice mentions ${must}`);
  }
  assert.match(
    read("app/legal/terms/page.tsx"),
    /SEBI-registered investment adviser/,
  );
  assert.match(
    read("app/legal/ai-disclaimer/page.tsx"),
    /never\s+receive your name or email/,
  );
  // Either both filled in by the team, or both still empty.
  assert.equal(legal.GRIEVANCE.name === null, legal.GRIEVANCE.email === null);
});

test("sign-up asks for consent and the app gate covers everyone else", () => {
  const form = read("auth/auth-form.tsx");
  assert.match(form, /type="checkbox"[\s\S]{0,200}required/);
  assert.match(form, /mode === "sign-up" && !agreed/);
  assert.match(form, /acceptCurrentPolicy\(\)/);
  const gate = read("components/consent-gate.tsx");
  assert.match(gate, /pathname\?\.startsWith\("\/settings"\)/);
  assert.match(gate, /role="dialog"/);
  assert.match(read("components/app-shell.tsx"), /<ConsentGate \/>/);
});

test("data export, footer links and the companion's advice label", () => {
  assert.match(
    read("app/(module-one)/settings/settings-form.tsx"),
    /\/api\/account\/export/,
  );
  assert.match(
    read("app/api/account/export/route.ts"),
    /\/api\/account\/export/,
  );
  const footer = read("app/(module-one)/landing-page.tsx");
  for (const href of [
    "/legal/privacy",
    "/legal/terms",
    "/legal/ai-disclaimer",
  ]) {
    assert.ok(footer.includes(href), `footer links ${href}`);
  }
  assert.match(
    read("components/companion-panel.tsx"),
    /Information, not investment advice/,
  );
  assert.match(read("lib/ai.ts"), /information, not investment advice/);
});
