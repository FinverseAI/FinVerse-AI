"use client";

import { useState, type FormEvent } from "react";
import { authClient } from "./client";
import { CONNECTION_ERROR_MESSAGE } from "./auth-errors";
import styles from "./auth-form.module.css";

/**
 * Week 2 (20 Dec 2026): request a reset link. The reply is the same whether
 * or not the address has an account, so the form can't be used to find out
 * who uses FinVerse.
 */
export default function ForgotPasswordPanel({
  emailEnabled,
}: {
  emailEnabled: boolean;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  if (!emailEnabled) {
    return (
      <p className={styles.forgotCopy}>
        Reset emails aren&apos;t switched on for this site yet. If you signed up
        with Google, use Continue with Google below; there is no separate
        FinVerse password for Google accounts.
      </p>
    );
  }

  if (state === "sent") {
    return (
      <p className={styles.forgotCopy} role="status">
        If an account uses that address, a reset link is on its way. It works
        once and expires in 30 minutes. Check your spam folder if it
        doesn&apos;t arrive.
      </p>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (state === "sending") return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("Enter the email address you signed up with.");
      return;
    }
    setError("");
    setState("sending");
    try {
      const { error: apiError } = await authClient.requestPasswordReset({
        email: value,
        redirectTo: "/auth/reset-password",
      });
      // Rate limits are worth telling; anything else looks like success.
      if (apiError?.status === 429) {
        setError("Too many requests. Please wait a few minutes and try again.");
        setState("idle");
        return;
      }
      setState("sent");
    } catch {
      setError(CONNECTION_ERROR_MESSAGE);
      setState("idle");
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {error ? (
        <p id="forgot-error" role="alert" className={styles.errorSummary}>
          {error}
        </p>
      ) : null}
      <label className={styles.field} htmlFor="forgot-email">
        <span className={styles.fieldLabel}>Email</span>
        <input
          id="forgot-email"
          className={styles.input}
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={state === "sending"}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "forgot-error" : undefined}
          required
        />
      </label>
      <button
        className={styles.primaryButton}
        type="submit"
        disabled={state === "sending"}
      >
        {state === "sending" ? (
          <span className={styles.spinner} aria-hidden="true" />
        ) : null}
        {state === "sending" ? "Sending link..." : "Send reset link"}
      </button>
    </form>
  );
}
