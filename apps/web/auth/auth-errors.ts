/**
 * Pure helpers for the email/password auth form: friendly error
 * mapping from Better Auth error codes and client-side validation.
 * Kept free of React/client imports so node --test can cover it.
 */

export const MIN_PASSWORD_LENGTH = 8;

/** Week 5: shown when a sign-up is refused by the closed-beta allowlist. */
export const INVITE_ONLY_MESSAGE =
  "FinVerse is in a closed beta. Sign-up is by invitation only for now. You can still try the guest demo.";

export type AuthErrorLike = {
  code?: string;
  message?: string;
  status?: number;
};

export const CONNECTION_ERROR_MESSAGE =
  "Could not connect to the sign-in service. Refresh the page and try again.";

/**
 * Map a Better Auth error to a message safe to show the user.
 * Never echoes the raw server message for credential failures, so
 * the response cannot reveal whether an email is registered.
 */
export function authErrorMessage(
  error: AuthErrorLike | null | undefined,
  mode: "login" | "sign-up",
): string {
  const code = error?.code ?? "";
  const message = error?.message ?? "";

  if (
    code === "INVALID_EMAIL_OR_PASSWORD" ||
    code === "INVALID_PASSWORD" ||
    code === "CREDENTIAL_ACCOUNT_NOT_FOUND" ||
    /invalid (email|credentials)|incorrect password/i.test(message)
  ) {
    return "Email or password is incorrect.";
  }

  if (
    code === "USER_ALREADY_EXISTS" ||
    code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ||
    /already exists/i.test(message)
  ) {
    return "An account with this email already exists. Log in, or continue with Google if you signed up with Google.";
  }

  if (code === "PASSWORD_TOO_SHORT" || /password.*too short/i.test(message)) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }

  if (code === "PASSWORD_TOO_LONG" || /password.*too long/i.test(message)) {
    return "That password is too long. Please choose a shorter one.";
  }

  if (code === "INVALID_EMAIL" || /invalid email/i.test(message)) {
    return "Enter a valid email address.";
  }

  // Week 5: closed beta. Say why sign-up was refused instead of a
  // generic "try again".
  if (mode === "sign-up" && /closed beta/i.test(message)) {
    return INVITE_ONLY_MESSAGE;
  }

  if (code === "TOO_MANY_REQUESTS" || error?.status === 429) {
    return "Too many attempts. Please wait a minute and try again.";
  }

  if (
    error?.status === undefined &&
    /fetch|network|connection|timeout/i.test(message)
  ) {
    return CONNECTION_ERROR_MESSAGE;
  }

  return mode === "sign-up"
    ? "Could not create your account right now. Please try again."
    : "Could not log you in right now. Please try again.";
}

/**
 * Client-side validation run before the request. Returns a friendly
 * message, or "" when the form is ready to submit.
 */
export function validateAuthForm(input: {
  mode: "login" | "sign-up";
  name: string;
  email: string;
  password: string;
}): string {
  if (input.mode === "sign-up" && !input.name.trim()) {
    return "Enter your full name.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return "Enter a valid email address.";
  }
  if (!input.password) {
    return "Enter your password.";
  }
  if (input.mode === "sign-up" && input.password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return "";
}
