// Week 2 (20 Dec 2026): account emails and the per-account login lockout.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { emailProvider, sendEmail, parseFrom, EmailNotConfiguredError } =
  await import("../lib/email.ts");
const { verifyEmailMessage, resetPasswordMessage } =
  await import("../lib/email-templates.ts");
const lockout = await import("../auth/login-lockout.ts");

const message = {
  to: "a@example.com",
  subject: "S",
  html: "<p>h</p>",
  text: "t",
};

test("provider follows the keys; production without one refuses to send", async () => {
  assert.equal(
    emailProvider({ RESEND_API_KEY: "k", EMAIL_FROM: "x@y.z" }),
    "resend",
  );
  assert.equal(
    emailProvider({ BREVO_API_KEY: "k", EMAIL_FROM: "x@y.z" }),
    "brevo",
  );
  assert.equal(emailProvider({ NODE_ENV: "development" }), "dev-log");
  assert.equal(emailProvider({ NODE_ENV: "production" }), "none");
  await assert.rejects(
    sendEmail(message, { NODE_ENV: "production" }),
    EmailNotConfiguredError,
  );
});

test("Resend and Brevo get the right request; errors hide the body", async () => {
  const calls = [];
  const ok = async (url, init) => {
    calls.push({ url, init });
    return new Response("{}", { status: 200 });
  };
  await sendEmail(
    message,
    { RESEND_API_KEY: "rk", EMAIL_FROM: "FinVerse <n@f.in>" },
    ok,
  );
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal(calls[0].init.headers.Authorization, "Bearer rk");
  await sendEmail(
    message,
    { BREVO_API_KEY: "bk", EMAIL_FROM: "FinVerse <n@f.in>" },
    ok,
  );
  const brevo = JSON.parse(calls[1].init.body);
  assert.equal(calls[1].init.headers["api-key"], "bk");
  assert.deepEqual(brevo.sender, { name: "FinVerse", email: "n@f.in" });
  const bad = async () =>
    new Response("recipient a@example.com rejected", { status: 400 });
  await assert.rejects(
    sendEmail(message, { RESEND_API_KEY: "rk", EMAIL_FROM: "n@f.in" }, bad),
    (e) =>
      /answered 400/.test(e.message) && !e.message.includes("a@example.com"),
  );
  assert.deepEqual(parseFrom("plain@f.in"), { email: "plain@f.in" });
});

test("templates escape names, carry the link, and state expiry", () => {
  const v = verifyEmailMessage(
    "a@example.com",
    "<b>Asha</b>",
    "https://f.in/v?t=1",
  );
  assert.ok(!v.html.includes("<b>Asha</b>"));
  assert.ok(v.html.includes("&lt;b&gt;Asha"));
  assert.ok(v.text.includes("https://f.in/v?t=1"));
  const r = resetPasswordMessage("a@example.com", null, "https://f.in/r?t=2");
  assert.match(r.text, /30 minutes/);
  assert.match(r.text, /signs you out on every device/);
});

function memoryStore() {
  const rows = [];
  return {
    rows,
    async findFirst({ where }) {
      const hits = rows.filter(
        (r) =>
          r.identifier === where.identifier && r.expiresAt > where.expiresAt.gt,
      );
      return hits.at(-1) ?? null;
    },
    async create({ data }) {
      rows.push({ ...data });
    },
    async update({ where, data }) {
      Object.assign(
        rows.find((r) => r.id === where.id),
        data,
      );
    },
    async deleteMany({ where }) {
      for (let i = rows.length - 1; i >= 0; i--) {
        if (where.identifier.in.includes(rows[i].identifier)) rows.splice(i, 1);
      }
    },
  };
}

test("five wrong passwords lock the email for 15 minutes", async () => {
  const store = memoryStore();
  const now = new Date("2026-12-20T10:00:00Z");
  for (let i = 1; i < lockout.MAX_FAILURES; i++) {
    assert.equal(
      await lockout.recordFailure(store, "A@Example.com", now),
      false,
    );
  }
  assert.equal(await lockout.lockMinutesLeft(store, "a@example.com", now), 0);
  assert.equal(await lockout.recordFailure(store, "a@example.com", now), true);
  assert.equal(await lockout.lockMinutesLeft(store, "a@example.com", now), 15);
  const later = new Date(now.getTime() + lockout.LOCK_MS + 1000);
  assert.equal(await lockout.lockMinutesLeft(store, "a@example.com", later), 0);
  assert.ok(store.rows.every((r) => !r.identifier.includes("example.com")));
});

test("a successful sign-in clears earlier failures", async () => {
  const store = memoryStore();
  await lockout.recordFailure(store, "b@example.com");
  await lockout.clearFailures(store, "b@example.com");
  assert.equal(store.rows.length, 0);
});

test("auth config: no lock-out, 30-minute single-use reset, sessions revoked", () => {
  const src = read("auth/server.ts");
  assert.match(src, /requireEmailVerification: false/);
  assert.match(src, /resetPasswordTokenExpiresIn: 30 \* 60/);
  assert.match(src, /revokeSessionsOnPasswordReset: true/);
  assert.match(src, /sendOnSignUp: true/);
  assert.match(src, /storeBackupCodes: "encrypted"/);
  assert.match(src, /lockMinutesLeft\(prisma\.verification/);
});

test("settings security section and unconfirmed-email banner are wired in", () => {
  const security = readFileSync(
    new URL(
      "../app/(module-one)/settings/security-section.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  for (const call of [
    "sendVerificationEmail",
    "changePassword",
    "listSessions",
    "revokeSession",
    "revokeOtherSessions",
    "twoFactor.enable",
    "twoFactor.disable",
    "verifyTotp",
  ]) {
    assert.ok(security.includes(call), `security section calls ${call}`);
  }
  const form = readFileSync(
    new URL("../app/(module-one)/settings/settings-form.tsx", import.meta.url),
    "utf8",
  );
  assert.match(form, /id="settings-security"/);
  // No flash of the forms for guests while the guest check is slow:
  // the forms wait for a real Better Auth session.
  assert.match(security, /if \(!user\) \{[\s\S]{0,300}Loading security/);
  const banner = readFileSync(
    new URL("../components/verify-email-banner.tsx", import.meta.url),
    "utf8",
  );
  assert.match(banner, /emailVerified/);
  assert.match(banner, /role="status"/);
  assert.match(banner, /\/settings#settings-security/);
  const shell = readFileSync(
    new URL("../components/app-shell.tsx", import.meta.url),
    "utf8",
  );
  assert.match(shell, /<VerifyEmailBanner \/>/);
});
