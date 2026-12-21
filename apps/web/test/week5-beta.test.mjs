// Week 5 (21 Dec 2026): closed-beta sign-up allowlist and feedback.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { readBetaInvites, inviteAllows } =
  await import("../auth/beta-invites.ts");

test("sign-up stays open unless BETA_INVITE_ONLY is exactly true", () => {
  for (const value of [undefined, "", "false", "1", "yes"]) {
    const settings = readBetaInvites({ BETA_INVITE_ONLY: value });
    assert.equal(inviteAllows("anyone@example.com", settings), true);
  }
});

test("invite-only allows listed emails and domains, case-insensitively", () => {
  const settings = readBetaInvites({
    BETA_INVITE_ONLY: " TRUE ",
    BETA_INVITES:
      "Tester.One@Example.com,\n two@example.org ; @uni.example.edu, not-an-email, @bad",
  });
  assert.equal(inviteAllows("tester.one@example.com", settings), true);
  assert.equal(inviteAllows("  TWO@example.org ", settings), true);
  assert.equal(inviteAllows("student@uni.example.edu", settings), true);
  assert.equal(inviteAllows("stranger@example.com", settings), false);
  // A domain entry does not match look-alike subdomains or suffixes.
  assert.equal(inviteAllows("x@evil-uni.example.edu", settings), false);
  assert.equal(inviteAllows("x@uni.example.edu.evil.com", settings), false);
  assert.equal(inviteAllows(undefined, settings), false);
  assert.equal(settings.emails.size, 2);
  assert.deepEqual([...settings.domains], ["uni.example.edu"]);
});

test("the allowlist runs on every account creation, including Google", () => {
  const server = read("auth/server.ts");
  assert.match(
    server,
    /databaseHooks:\s*{\s*user:\s*{\s*create:\s*{\s*async before\(user\)/,
  );
  assert.match(server, /inviteAllows\(user\.email, readBetaInvites\(\)\)/);
  assert.match(
    server,
    /new APIError\("FORBIDDEN", { message: INVITE_ONLY_MESSAGE }\)/,
  );
});

test("feedback: guests are refused, accounts forwarded to the API", () => {
  const route = read("app/api/feedback/route.ts");
  assert.match(
    route,
    /if \(isGuestRequest\(request\)\) return guestReadOnly\(\);/,
  );
  assert.match(route, /forwardApiRequest\(request, "\/api\/feedback"\)/);
  const shell = read("components/app-shell.tsx");
  assert.match(shell, /Send feedback/);
  assert.match(shell, /<FeedbackDialog onClose=/);
  const dialog = read("components/feedback-dialog.tsx");
  assert.match(dialog, /maxLength={MAX}/);
  assert.match(dialog, /don&apos;t include passwords or account numbers/);
});

test("a refused sign-up says it is invitation-only, not 'try again'", async () => {
  const { authErrorMessage } = await import("../auth/auth-errors.ts");
  const { INVITE_ONLY_MESSAGE } = await import("../auth/beta-invites.ts");
  const refused = {
    status: 403,
    code: "FORBIDDEN",
    message: INVITE_ONLY_MESSAGE,
  };
  assert.equal(authErrorMessage(refused, "sign-up"), INVITE_ONLY_MESSAGE);
  assert.match(INVITE_ONLY_MESSAGE, /guest demo/);
});
