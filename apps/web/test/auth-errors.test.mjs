import assert from "node:assert/strict";
import test from "node:test";
import {
  authErrorMessage,
  CONNECTION_ERROR_MESSAGE,
  validateAuthForm,
} from "../auth/auth-errors.ts";

test("invalid credentials never reveal whether the email exists", () => {
  for (const code of [
    "INVALID_EMAIL_OR_PASSWORD",
    "INVALID_PASSWORD",
    "CREDENTIAL_ACCOUNT_NOT_FOUND",
  ]) {
    assert.equal(
      authErrorMessage({ code, status: 401 }, "login"),
      "Email or password is incorrect.",
    );
  }
});

test("duplicate sign-up points at login and Google", () => {
  for (const code of [
    "USER_ALREADY_EXISTS",
    "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
  ]) {
    assert.match(
      authErrorMessage({ code, status: 422 }, "sign-up"),
      /already exists\. Log in, or continue with Google/,
    );
  }
});

test("short password states the 8-character minimum", () => {
  assert.equal(
    authErrorMessage({ code: "PASSWORD_TOO_SHORT", status: 400 }, "sign-up"),
    "Password must be at least 8 characters.",
  );
});

test("invalid email, rate limit, and network failures map honestly", () => {
  assert.equal(
    authErrorMessage({ code: "INVALID_EMAIL", status: 400 }, "sign-up"),
    "Enter a valid email address.",
  );
  assert.match(
    authErrorMessage({ code: "TOO_MANY_REQUESTS", status: 429 }, "login"),
    /Too many attempts/,
  );
  assert.equal(
    authErrorMessage({ message: "fetch failed" }, "login"),
    CONNECTION_ERROR_MESSAGE,
  );
});

test("unknown errors fall back per mode without echoing the server", () => {
  assert.equal(
    authErrorMessage({ code: "SOMETHING_ELSE", status: 500 }, "login"),
    "Could not log you in right now. Please try again.",
  );
  assert.equal(
    authErrorMessage(null, "sign-up"),
    "Could not create your account right now. Please try again.",
  );
});

test("validation requires name, valid email, and 8+ password on sign-up", () => {
  const base = {
    mode: "sign-up",
    name: "Asha Rao",
    email: "asha@example.com",
    password: "longenough",
  };
  assert.equal(validateAuthForm(base), "");
  assert.equal(
    validateAuthForm({ ...base, name: "  " }),
    "Enter your full name.",
  );
  assert.equal(
    validateAuthForm({ ...base, email: "not-an-email" }),
    "Enter a valid email address.",
  );
  assert.equal(
    validateAuthForm({ ...base, password: "short" }),
    "Password must be at least 8 characters.",
  );
});

test("login validation does not enforce the sign-up password length", () => {
  assert.equal(
    validateAuthForm({
      mode: "login",
      name: "",
      email: "asha@example.com",
      password: "short",
    }),
    "",
  );
  assert.equal(
    validateAuthForm({
      mode: "login",
      name: "",
      email: "asha@example.com",
      password: "",
    }),
    "Enter your password.",
  );
});
