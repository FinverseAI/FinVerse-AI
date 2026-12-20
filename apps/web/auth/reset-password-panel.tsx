"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "./client";
import { CONNECTION_ERROR_MESSAGE, MIN_PASSWORD_LENGTH } from "./auth-errors";
import styles from "./auth-form.module.css";

/**
 * Week 2 (20 Dec 2026): choose a new password from an emailed link. The
 * token is single use and expires after 30 minutes; Better Auth signs the
 * account out everywhere when the password changes.
 */
export default function ResetPasswordPanel({
  token,
  linkError,
}: {
  token: string | null;
  linkError: boolean;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const [error, setError] = useState("");

  if (linkError || !token) {
    return (
      <div className={styles.forgotCopy} role="alert">
        <p>
          This reset link has expired or has already been used. Links work once
          and last 30 minutes.
        </p>
        <p>
          <Link className={styles.forgotLink} href="/auth/forgot-password">
            Send a new link
          </Link>
        </p>
      </div>
    );
  }

  if (state === "done") {
    return (
      <div className={styles.forgotCopy} role="status">
        <p>Your password is changed and every device has been signed out.</p>
        <p>
          <Link className={styles.forgotLink} href="/auth/login">
            Log in with your new password
          </Link>
        </p>
      </div>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (state === "saving" || !token) return;
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setError("");
    setState("saving");
    try {
      const { error: apiError } = await authClient.resetPassword({
        newPassword: password,
        token,
      });
      if (apiError) {
        setError(
          apiError.code === "INVALID_TOKEN"
            ? "This reset link has expired or has already been used. Ask for a new one."
            : apiError.message ||
                "Couldn't change your password. Please try again.",
        );
        setState("idle");
        return;
      }
      setState("done");
    } catch {
      setError(CONNECTION_ERROR_MESSAGE);
      setState("idle");
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {error ? (
        <p id="reset-error" role="alert" className={styles.errorSummary}>
          {error}
        </p>
      ) : null}
      <label className={styles.field} htmlFor="reset-password">
        <span className={styles.fieldLabel}>New password</span>
        <input
          id="reset-password"
          className={styles.input}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={state === "saving"}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "reset-error" : "reset-hint"}
          required
        />
      </label>
      <label className={styles.field} htmlFor="reset-confirm">
        <span className={styles.fieldLabel}>Repeat new password</span>
        <input
          id="reset-confirm"
          className={styles.input}
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          disabled={state === "saving"}
          aria-invalid={Boolean(error)}
          required
        />
      </label>
      <p id="reset-hint" className={styles.hint}>
        At least {MIN_PASSWORD_LENGTH} characters.
      </p>
      <button
        className={styles.primaryButton}
        type="submit"
        disabled={state === "saving"}
      >
        {state === "saving" ? (
          <span className={styles.spinner} aria-hidden="true" />
        ) : null}
        {state === "saving" ? "Saving..." : "Save new password"}
      </button>
    </form>
  );
}
