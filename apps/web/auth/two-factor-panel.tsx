"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "./client";
import { CONNECTION_ERROR_MESSAGE } from "./auth-errors";
import styles from "./auth-form.module.css";

/**
 * Week 2 (20 Dec 2026): second step of sign-in when 2FA is on. Accepts the
 * 6-digit authenticator code or, if the phone is lost, a backup code.
 */
export default function TwoFactorPanel() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [useBackup, setUseBackup] = useState(false);
  const [trustDevice, setTrustDevice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const value = code.replace(/\s+/g, "");
    if (!useBackup && !/^\d{6}$/.test(value)) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    if (useBackup && value.length < 6) {
      setError("Enter one of your backup codes.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const { error: apiError } = useBackup
        ? await authClient.twoFactor.verifyBackupCode({
            code: value,
            trustDevice,
          })
        : await authClient.twoFactor.verifyTotp({ code: value, trustDevice });
      if (apiError) {
        setError(
          apiError.status === 401 || apiError.status === 400
            ? "That code didn't work. Codes change every 30 seconds; try the current one."
            : apiError.message ||
                "Couldn't check the code. Please log in again.",
        );
        setBusy(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError(CONNECTION_ERROR_MESSAGE);
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {error ? (
        <p id="two-factor-error" role="alert" className={styles.errorSummary}>
          {error}
        </p>
      ) : null}
      <label className={styles.field} htmlFor="two-factor-code">
        <span className={styles.fieldLabel}>
          {useBackup ? "Backup code" : "6-digit code"}
        </span>
        <input
          id="two-factor-code"
          className={styles.input}
          type="text"
          inputMode={useBackup ? "text" : "numeric"}
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          disabled={busy}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "two-factor-error" : undefined}
          required
        />
      </label>
      <label className={styles.hint} htmlFor="two-factor-trust">
        <input
          id="two-factor-trust"
          type="checkbox"
          checked={trustDevice}
          onChange={(event) => setTrustDevice(event.target.checked)}
          disabled={busy}
        />{" "}
        Don&apos;t ask again on this device for 30 days
      </label>
      <button className={styles.primaryButton} type="submit" disabled={busy}>
        {busy ? <span className={styles.spinner} aria-hidden="true" /> : null}
        {busy ? "Checking..." : "Continue"}
      </button>
      <p className={styles.forgotRow}>
        <button
          type="button"
          className={styles.forgotLink}
          onClick={() => {
            setUseBackup((on) => !on);
            setCode("");
            setError("");
          }}
        >
          {useBackup
            ? "Use the authenticator app instead"
            : "Lost your phone? Use a backup code"}
        </button>
      </p>
    </form>
  );
}
