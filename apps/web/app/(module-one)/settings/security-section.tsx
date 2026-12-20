"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { authClient } from "../../../auth/client";
import { useGuest } from "../../../components/guest";

/**
 * Week 2 (20 Dec 2026): Settings → Security.
 * - Email: confirmed or not, with "send a new link" (wallet top-ups wait
 *   for a confirmed email; the API enforces it).
 * - Password: change it; every other device is signed out.
 * - Signed-in devices: list, sign one out, or sign out all others.
 * - Two-step sign-in: authenticator app with backup codes.
 * Google-only accounts have no FinVerse password, so the password and
 * 2FA parts explain that instead of failing.
 */
type DeviceSession = {
  id: string;
  token: string;
  createdAt: string | Date;
  updatedAt: string | Date;
  userAgent?: string | null;
  ipAddress?: string | null;
};

function deviceLabel(agent: string | null | undefined): string {
  if (!agent) return "Unknown device";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Chrome\//.test(agent)
      ? "Chrome"
      : /Firefox\//.test(agent)
        ? "Firefox"
        : /Safari\//.test(agent)
          ? "Safari"
          : "Browser";
  const os = /Android/.test(agent)
    ? "Android"
    : /iPhone|iPad/.test(agent)
      ? "iOS"
      : /Windows/.test(agent)
        ? "Windows"
        : /Mac OS X/.test(agent)
          ? "macOS"
          : /Linux/.test(agent)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

function when(value: string | Date): string {
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function setupKey(totpURI: string): string {
  try {
    return new URL(totpURI).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

export function SecuritySection() {
  const isGuest = useGuest();
  const { data: current, refetch } = authClient.useSession();
  const user = current?.user as
    | {
        email: string;
        emailVerified: boolean;
        twoFactorEnabled?: boolean | null;
      }
    | undefined;

  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [twoFactorPassword, setTwoFactorPassword] = useState("");
  const [setup, setSetup] = useState<{
    totpURI: string;
    backupCodes: string[];
  } | null>(null);
  const [setupCode, setSetupCode] = useState("");

  const load = useCallback(async () => {
    const [accounts, list] = await Promise.all([
      authClient.listAccounts(),
      authClient.listSessions(),
    ]);
    setHasPassword(
      Boolean(accounts.data?.some((a) => a.providerId === "credential")),
    );
    setSessions((list.data as DeviceSession[] | null) ?? []);
  }, []);

  useEffect(() => {
    if (isGuest !== false) return;
    // Deferred past the commit, as in billing-section.tsx: calling load()
    // directly would set state synchronously inside the effect.
    const timer = window.setTimeout(() => {
      load().catch(() => setError("Security settings could not be loaded."));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isGuest, load]);

  if (isGuest) {
    return (
      <>
        <h2 id="security-heading" className="fv-section-title">
          Security
        </h2>
        <p className="mt-3 text-sm leading-6 text-dash-muted">
          The guest demo has no account to secure. Create an account to manage
          your password, devices and two-step sign-in.
        </p>
      </>
    );
  }

  // The guest check can take a few seconds on a cold server, and until it
  // answers useGuest() says false. Guests never have a Better Auth
  // session, so the forms wait for a real one instead of flashing.
  if (!user) {
    return (
      <>
        <h2 id="security-heading" className="fv-section-title">
          Security
        </h2>
        <p className="mt-3 text-sm leading-6 text-dash-muted" role="status">
          Loading security…
        </p>
      </>
    );
  }

  function done(text: string) {
    setError("");
    setMessage(text);
    setBusy(false);
  }
  function fail(text: string) {
    setMessage("");
    setError(text);
    setBusy(false);
  }

  async function resendVerification() {
    if (!user || busy) return;
    setBusy(true);
    const { error: e } = await authClient.sendVerificationEmail({
      email: user.email,
      callbackURL: "/settings?verified=1",
    });
    if (e)
      return fail(
        e.message || "Couldn't send the email. Please try again later.",
      );
    done(
      `We sent a new link to ${user.email}. It works once and lasts 1 hour.`,
    );
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (newPassword.length < 8)
      return fail("Use at least 8 characters for the new password.");
    setBusy(true);
    const { error: e } = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    if (e) return fail(e.message || "Couldn't change your password.");
    setCurrentPassword("");
    setNewPassword("");
    await load();
    done("Password changed. Every other device has been signed out.");
  }

  async function signOutDevice(token: string) {
    if (busy) return;
    setBusy(true);
    const { error: e } = await authClient.revokeSession({ token });
    if (e) return fail(e.message || "Couldn't sign that device out.");
    await load();
    done("That device has been signed out.");
  }

  async function signOutOthers() {
    if (busy) return;
    setBusy(true);
    const { error: e } = await authClient.revokeOtherSessions();
    if (e) return fail(e.message || "Couldn't sign the other devices out.");
    await load();
    done("Every other device has been signed out.");
  }

  async function startTwoFactor(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const { data, error: e } = await authClient.twoFactor.enable({
      password: twoFactorPassword,
    });
    if (e || !data || data.method !== "totp") {
      return fail(e?.message || "Couldn't start two-step setup.");
    }
    setSetup({ totpURI: data.totpURI, backupCodes: data.backupCodes });
    setTwoFactorPassword("");
    done("Add FinVerse to your authenticator app, then enter its code below.");
  }

  async function confirmTwoFactor(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const { error: e } = await authClient.twoFactor.verifyTotp({
      code: setupCode.replace(/\s+/g, ""),
    });
    if (e)
      return fail("That code didn't match. Use the current code from the app.");
    setSetupCode("");
    await refetch();
    done("Two-step sign-in is on. Keep your backup codes somewhere safe.");
  }

  async function disableTwoFactor(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const { error: e } = await authClient.twoFactor.disable({
      password: twoFactorPassword,
    });
    if (e) return fail(e.message || "Couldn't turn two-step sign-in off.");
    setTwoFactorPassword("");
    setSetup(null);
    await refetch();
    done("Two-step sign-in is off.");
  }

  const currentId = current?.session?.id;

  return (
    <>
      <h2 id="security-heading" className="fv-section-title">
        Security
      </h2>
      {message ? (
        <p role="status" className="mt-3 text-sm text-dash-text">
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-dash-red">
          {error}
        </p>
      ) : null}

      <h3 className="mt-5 text-base font-semibold">Email</h3>
      {user?.emailVerified ? (
        <p className="mt-2 text-sm text-dash-muted">
          {user.email} is confirmed.
        </p>
      ) : (
        <div className="mt-2 text-sm text-dash-muted">
          <p>
            {user?.email ?? "Your email"} isn&apos;t confirmed yet. Confirm it
            before adding money to your wallet.
          </p>
          <button
            type="button"
            className="dash-small-button mt-3"
            disabled={busy || !user}
            onClick={() => void resendVerification()}
          >
            Send a new confirmation link
          </button>
        </div>
      )}

      <h3 className="mt-6 text-base font-semibold">Password</h3>
      {hasPassword === false ? (
        <p className="mt-2 text-sm text-dash-muted">
          You sign in with Google, so there is no FinVerse password to change.
        </p>
      ) : (
        <form className="mt-2" onSubmit={changePassword} noValidate>
          <label
            className="block text-sm text-dash-muted"
            htmlFor="sec-current"
          >
            Current password
            <input
              id="sec-current"
              className="dash-input mt-2 w-full"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              disabled={busy}
            />
          </label>
          <label
            className="mt-3 block text-sm text-dash-muted"
            htmlFor="sec-new"
          >
            New password (at least 8 characters)
            <input
              id="sec-new"
              className="dash-input mt-2 w-full"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={busy}
            />
          </label>
          <button
            type="submit"
            className="dash-small-button mt-3"
            disabled={busy}
          >
            Change password and sign out other devices
          </button>
        </form>
      )}

      <h3 className="mt-6 text-base font-semibold">Signed-in devices</h3>
      <ul className="mt-2 space-y-2 text-sm">
        {sessions.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              {deviceLabel(s.userAgent)}
              {s.id === currentId ? " (this device)" : ""}
              <span className="block text-dash-muted">
                Last active {when(s.updatedAt)}
              </span>
            </span>
            {s.id === currentId ? null : (
              <button
                type="button"
                className="dash-small-button"
                disabled={busy}
                onClick={() => void signOutDevice(s.token)}
              >
                Sign out
              </button>
            )}
          </li>
        ))}
      </ul>
      {sessions.length > 1 ? (
        <button
          type="button"
          className="dash-small-button mt-3"
          disabled={busy}
          onClick={() => void signOutOthers()}
        >
          Sign out all other devices
        </button>
      ) : null}

      <h3 className="mt-6 text-base font-semibold">Two-step sign-in</h3>
      {hasPassword === false ? (
        <p className="mt-2 text-sm text-dash-muted">
          Google already protects your sign-in. Turn on 2-step verification in
          your Google account.
        </p>
      ) : user?.twoFactorEnabled ? (
        <form className="mt-2" onSubmit={disableTwoFactor} noValidate>
          <p className="text-sm text-dash-muted">
            On. Signing in asks for a code from your authenticator app.
          </p>
          <label
            className="mt-3 block text-sm text-dash-muted"
            htmlFor="sec-2fa-off"
          >
            Password, to turn it off
            <input
              id="sec-2fa-off"
              className="dash-input mt-2 w-full"
              type="password"
              autoComplete="current-password"
              value={twoFactorPassword}
              onChange={(e) => setTwoFactorPassword(e.target.value)}
              disabled={busy}
            />
          </label>
          <button
            type="submit"
            className="dash-small-button mt-3"
            disabled={busy}
          >
            Turn off two-step sign-in
          </button>
        </form>
      ) : setup ? (
        <div className="mt-2 text-sm text-dash-muted">
          <p>
            In Google Authenticator, Microsoft Authenticator or a similar app,
            add an account with this setup key:
          </p>
          <p className="mt-2 font-mono text-dash-text break-all">
            {setupKey(setup.totpURI)}
          </p>
          <p className="mt-2">
            On this phone?{" "}
            <a className="underline" href={setup.totpURI}>
              Open it in your authenticator app
            </a>
            .
          </p>
          <p className="mt-3">
            Backup codes (each works once if you lose your phone):
          </p>
          <ul className="mt-1 grid grid-cols-2 gap-1 font-mono text-dash-text">
            {setup.backupCodes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <form className="mt-3" onSubmit={confirmTwoFactor} noValidate>
            <label className="block" htmlFor="sec-2fa-code">
              6-digit code from the app
              <input
                id="sec-2fa-code"
                className="dash-input mt-2 w-full font-mono"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={setupCode}
                onChange={(e) => setSetupCode(e.target.value)}
                disabled={busy}
              />
            </label>
            <button
              type="submit"
              className="dash-small-button mt-3"
              disabled={busy}
            >
              Confirm and turn on
            </button>
          </form>
        </div>
      ) : (
        <form className="mt-2" onSubmit={startTwoFactor} noValidate>
          <p className="text-sm text-dash-muted">
            Off. Add a code from your phone to every sign-in.
          </p>
          <label
            className="mt-3 block text-sm text-dash-muted"
            htmlFor="sec-2fa-on"
          >
            Password, to start setup
            <input
              id="sec-2fa-on"
              className="dash-input mt-2 w-full"
              type="password"
              autoComplete="current-password"
              value={twoFactorPassword}
              onChange={(e) => setTwoFactorPassword(e.target.value)}
              disabled={busy}
            />
          </label>
          <button
            type="submit"
            className="dash-small-button mt-3"
            disabled={busy}
          >
            Set up two-step sign-in
          </button>
        </form>
      )}
    </>
  );
}
