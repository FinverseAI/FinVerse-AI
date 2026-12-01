import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { register } from "node:module";
import test, { after } from "node:test";

await register("./tsx-loader.mjs", import.meta.url);

process.env.BETTER_AUTH_URL = "https://app.example.com";
process.env.BACKEND_URL = "http://localhost:3001";

// The store points at a temp file so tests never touch the real
// data/local-users.json.
const storeDir = mkdtempSync(path.join(tmpdir(), "finverse-local-auth-"));
process.env.LOCAL_USERS_FILE = path.join(storeDir, "local-users.json");
after(() => rmSync(storeDir, { recursive: true, force: true }));

const localAuth = await import("../lib/local-auth.ts");
const guest = await import("../lib/guest.ts");
const { cookies } = await import("next/headers");
const { POST: signupPost } = await import(
  "../app/api/auth/local/signup/route.ts"
);
const { POST: loginPost } = await import(
  "../app/api/auth/local/login/route.ts"
);
const { DELETE: guestDelete } = await import(
  "../app/api/auth/guest/route.ts"
);
const { __setStubSession } = await import("../auth/server.ts");

const EMAIL = "demo@example.com";
const PASSWORD = "correct-horse-battery";

function setGate(on) {
  if (on) process.env.LOCAL_AUTH_ENABLED = "true";
  else process.env.LOCAL_AUTH_ENABLED = "false";
}

function jsonRequest(pathname, body) {
  return new Request(`https://app.example.com${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("gate off: signup is refused and no local session exists", async () => {
  setGate(false);
  assert.equal(localAuth.isLocalAuthEnabled(), false);
  const response = await signupPost(
    jsonRequest("/api/auth/local/signup", {
      name: "Demo",
      email: EMAIL,
      password: PASSWORD,
    }),
  );
  assert.equal(response.status, 403);
  assert.equal(await localAuth.getLocalSession(), null);
  setGate(true);
});

test("gate on: signup validates input", async () => {
  assert.equal(localAuth.isLocalAuthEnabled(), true);
  const badEmail = await signupPost(
    jsonRequest("/api/auth/local/signup", {
      name: "Demo",
      email: "not-an-email",
      password: PASSWORD,
    }),
  );
  assert.equal(badEmail.status, 400);
  const shortPassword = await signupPost(
    jsonRequest("/api/auth/local/signup", {
      name: "Demo",
      email: EMAIL,
      password: "short",
    }),
  );
  assert.equal(shortPassword.status, 400);
  const missingName = await signupPost(
    jsonRequest("/api/auth/local/signup", {
      name: " ",
      email: EMAIL,
      password: PASSWORD,
    }),
  );
  assert.equal(missingName.status, 400);
  assert.equal(await localAuth.getLocalSession(), null);
});

test("signup creates the account and logs the user in", async () => {
  const response = await signupPost(
    jsonRequest("/api/auth/local/signup", {
      name: "Demo User",
      email: EMAIL,
      password: PASSWORD,
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  const session = await localAuth.getLocalSession();
  assert.equal(session?.name, "Demo User");
  assert.equal(session?.email, EMAIL);
  // The demo session resolves to the local user, not "Guest (demo)".
  const demo = await guest.getGuestSession();
  assert.equal(demo?.name, "Demo User");
  assert.equal(demo?.email, EMAIL);
});

test("signup refuses a duplicate email", async () => {
  const response = await signupPost(
    jsonRequest("/api/auth/local/signup", {
      name: "Someone Else",
      email: EMAIL.toUpperCase(),
      password: "another-password-1",
    }),
  );
  assert.equal(response.status, 409);
});

test("login rejects wrong passwords without revealing the account", async () => {
  const wrongPassword = await loginPost(
    jsonRequest("/api/auth/local/login", {
      email: EMAIL,
      password: "wrong-password-1",
    }),
  );
  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(await wrongPassword.json(), {
    message: "Invalid email or password.",
  });
  const unknownEmail = await loginPost(
    jsonRequest("/api/auth/local/login", {
      email: "nobody@example.com",
      password: PASSWORD,
    }),
  );
  assert.equal(unknownEmail.status, 401);
  assert.deepEqual(await unknownEmail.json(), {
    message: "Invalid email or password.",
  });
});

test("a tampered identity cookie is not a session", async () => {
  const store = await cookies();
  store.set(localAuth.LOCAL_COOKIE_NAME, "tampered.payload.signature");
  assert.equal(await localAuth.getLocalSession(), null);
});

test("login with the right password restores the session", async () => {
  const response = await loginPost(
    jsonRequest("/api/auth/local/login", {
      email: EMAIL,
      password: PASSWORD,
    }),
  );
  assert.equal(response.status, 200);
  assert.equal((await localAuth.getLocalSession())?.email, EMAIL);
});

test("signup is refused over a real session", async () => {
  __setStubSession({ user: { email: "real@example.com" } });
  try {
    const response = await signupPost(
      jsonRequest("/api/auth/local/signup", {
        name: "Real User",
        email: "real2@example.com",
        password: PASSWORD,
      }),
    );
    assert.equal(response.status, 403);
  } finally {
    __setStubSession(null);
  }
});

test("guest sign-out clears the local session too", async () => {
  assert.equal((await localAuth.getLocalSession())?.email, EMAIL);
  const response = await guestDelete();
  assert.equal(response.status, 200);
  assert.equal(await localAuth.getLocalSession(), null);
  // Guest gate is off in this test process, so no demo session remains.
  assert.equal(await guest.getGuestSession(), null);
});
