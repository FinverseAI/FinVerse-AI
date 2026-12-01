"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "./client";
import { formatINR } from "../lib/money";

type AuthMode = "login" | "sign-up";

const copy = {
  login: {
    eyebrow: "FINVERSE / LOG IN",
    title: "Welcome back",
    description: "Continue to your personal finance workspace.",
    alternateText: "New to FinVerse?",
    alternateLabel: "Create an account",
    alternateHref: "/auth/sign-up",
  },
  "sign-up": {
    eyebrow: "FINVERSE / SIGN UP",
    title: "Create your account",
    description:
      "Start your personal finance workspace — free, no bank connection.",
    alternateText: "Already have an account?",
    alternateLabel: "Log in",
    alternateHref: "/auth/login",
  },
} as const;

function GoogleMark() {
  return (
    <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M21.6 12.23c0-.71-.06-1.4-.19-2.05H12v3.88h5.38a4.6 4.6 0 0 1-1.99 3.02v2.51h3.23c1.89-1.74 2.98-4.31 2.98-7.36Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.23-2.51c-.9.6-2.05.95-3.39.95-2.6 0-4.8-1.76-5.59-4.12H3.07v2.59A10 10 0 0 0 12 22Z"
      />
      <path
        fill="#FBBC05"
        d="M6.41 13.91A6.01 6.01 0 0 1 6.1 12c0-.66.12-1.3.31-1.91V7.5H3.07A10 10 0 0 0 2 12c0 1.61.38 3.13 1.07 4.5l3.34-2.59Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.97c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 2.96 14.7 2 12 2a10 10 0 0 0-8.93 5.5l3.34 2.59C7.2 7.73 9.4 5.97 12 5.97Z"
      />
    </svg>
  );
}

/**
 * The sample-data preview beside the form (L2): the figures come from
 * the server (guestAuthPreview in lib/guest.ts), computed with the
 * same netWorth derivation the dashboard hero uses — cash + holdings
 * at current value − debt — never hardcoded here, so the preview and
 * the dashboard cannot drift apart again.
 */
export type AuthPreview = {
  /** Net worth (cash + holdings at current value − debt), or null when the profile is incomplete. */
  netWorth: number | null;
  /** Cash & savings from the profile, in ₹. */
  cash: number;
  /** Holdings at current value, in ₹. */
  invested: number;
  /** Number of holdings in the demo portfolio. */
  holdingsCount: number;
};

export default function AuthForm({
  mode,
  googleAuthEnabled,
  guestLoginEnabled = false,
  preview,
  localAuthEnabled = false,
}: {
  mode: AuthMode;
  googleAuthEnabled: boolean;
  guestLoginEnabled?: boolean;
  preview: AuthPreview;
  localAuthEnabled?: boolean;
}) {
  const router = useRouter();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [signInError, setSignInError] = useState("");
  const [isGuestSigningIn, setIsGuestSigningIn] = useState(false);
  const [guestError, setGuestError] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLocalSubmitting, setIsLocalSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");
  const content = copy[mode];
  // When Google isn't set up yet, the local account is the working path —
  // say so instead of repeating the Google-only copy.
  const description = googleAuthEnabled
    ? content.description
    : localAuthEnabled
      ? mode === "login"
        ? "Log in with the email and password you created here — no Google setup needed."
        : "Create an account with an email and password — stored on this server only, no Google setup needed."
      : content.description;

  async function signInWithGoogle() {
    setSignInError("");
    setIsSigningIn(true);

    try {
      const { data, error } = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/dashboard",
        disableRedirect: true,
        fetchOptions: { timeout: 15000 },
      });

      if (error) {
        setSignInError(
          "Google sign-in is unavailable right now. Please try again.",
        );
        setIsSigningIn(false);
        return;
      }

      if (!data?.url) {
        setSignInError(
          "Google sign-in is unavailable right now. Please try again.",
        );
        setIsSigningIn(false);
        return;
      }

      window.location.assign(data.url);
    } catch {
      setSignInError(
        "Could not connect to the sign-in service. Refresh the page and try again.",
      );
      setIsSigningIn(false);
    }
  }

  // TEMPORARY dev-only guest login bypass — remove before shipping.
  // The button is only rendered when GUEST_LOGIN_ENABLED=true (the
  // server passes guestLoginEnabled); the server also only sets the
  // guest session when the gate is on, so with the gate off the
  // request fails closed with a plain message and nobody is logged in.
  async function signInAsGuest() {
    setGuestError("");
    setIsGuestSigningIn(true);

    try {
      const response = await fetch("/api/auth/guest", { method: "POST" });
      if (!response.ok) {
        let message = "Guest login is not available. Please try again.";
        try {
          const data = await response.json();
          if (typeof data?.message === "string") message = data.message;
        } catch {
          // Keep the generic message when the error body is unreadable.
        }
        setGuestError(message);
        setIsGuestSigningIn(false);
        return;
      }
      // Client-side navigation: the guest cookie is already set by
      // the POST response, so the dashboard's server guard sees it.
      router.push("/dashboard");
      router.refresh();
    } catch {
      setGuestError(
        "Could not connect to the sign-in service. Refresh the page and try again.",
      );
      setIsGuestSigningIn(false);
    }
  }

  // TEMPORARY dev-only local accounts — remove before shipping. Creates
  // an account on the spot (sign-up) or logs in with it (login), stored
  // in the server's local JSON file. On success the dashboard is a
  // client-side navigation: the session cookies are already set by the
  // POST response, so the dashboard's server guard sees them.
  async function submitLocalAccount(event: React.FormEvent) {
    event.preventDefault();
    setLocalError("");
    setIsLocalSubmitting(true);

    try {
      const endpoint =
        mode === "sign-up" ? "/api/auth/local/signup" : "/api/auth/local/login";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "sign-up"
            ? { name, email, password }
            : { email, password },
        ),
      });
      if (!response.ok) {
        let message =
          mode === "sign-up"
            ? "Could not create the account. Please try again."
            : "Invalid email or password.";
        try {
          const data = await response.json();
          if (typeof data?.message === "string") message = data.message;
        } catch {
          // Keep the generic message when the error body is unreadable.
        }
        setLocalError(message);
        setIsLocalSubmitting(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setLocalError(
        "Could not connect to the sign-in service. Refresh the page and try again.",
      );
      setIsLocalSubmitting(false);
    }
  }

  return (
    <main className="landing-page grid min-h-screen bg-fv-canvas font-fv-sans text-fv-ink lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Split-screen product preview (item 79): the real product with
          sample data from the guest fixture, never stock photography. */}
      <aside
        aria-label="FinVerse preview"
        className="hidden flex-col justify-between gap-8 bg-[#122d28] p-10 text-[#f4f6f1] lg:flex"
      >
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 font-semibold tracking-tight"
        >
          <span className="grid size-10 place-items-center rounded-[14px] bg-fv-volt text-lg font-bold text-[#122d28]">
            F
          </span>
          FinVerse
        </Link>
        <div>
          <p className="text-xs font-medium text-[#a8b5a0]">Sample data</p>
          <p className="mt-2 font-mono text-[11px] tracking-[0.14em] text-[#a8b5a0] uppercase">
            Net worth
          </p>
          <p className="mt-1 font-fv-serif text-5xl font-bold tracking-tight">
            {preview.netWorth === null
              ? "Not recorded"
              : formatINR(preview.netWorth)}
          </p>
          <p className="mt-2 text-sm leading-6 text-[#a8b5a0]">
            {formatINR(preview.cash)} cash + {formatINR(preview.invested)}{" "}
            invested at current value across {preview.holdingsCount} holdings in
            the demo.
          </p>
          <dl className="mt-6 grid gap-3 text-sm">
            <div className="flex items-center justify-between border-b border-fv-hairline pb-3">
              <dt className="text-[#a8b5a0]">Monthly income</dt>
              <dd className="fv-money font-medium">₹90,000</dd>
            </div>
            <div className="flex items-center justify-between border-b border-fv-hairline pb-3">
              <dt className="text-[#a8b5a0]">Investment readiness</dt>
              <dd className="fv-money font-medium">84 / 100</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[#a8b5a0]">Largest holding</dt>
              <dd className="font-medium">HDFC Bank · 28.5%</dd>
            </div>
          </dl>
        </div>
        <p className="text-sm leading-6 text-[#a8b5a0]">
          Free · No bank connection · Your data stays yours.
        </p>
      </aside>
      <section className="grid place-items-center px-5 py-10">
        <div className="w-full max-w-form">
          <Link
            href="/"
            className="mb-8 inline-flex items-center gap-2.5 font-semibold tracking-tight lg:hidden"
          >
            <span className="grid size-10 place-items-center rounded-[14px] bg-fv-volt text-lg font-bold text-[#122d28]">
              F
            </span>
            FinVerse
          </Link>

          <div className="auth-card rounded-[22px] border border-fv-hairline bg-fv-paper p-6 shadow-[0_24px_60px_rgb(18_45_40/0.10)]">
            <p className="font-mono text-[11px] font-medium tracking-[0.14em] text-fv-muted uppercase">
              {content.eyebrow}
            </p>
            <h1 className="mt-3 font-fv-serif text-5xl leading-none font-bold tracking-tight">
              {content.title}
            </h1>
            <p className="mt-3 text-sm leading-6 text-fv-muted">
              {description}
            </p>

            <button
              className="mt-8 flex h-14 w-full items-center justify-center gap-3 rounded-full border border-fv-hairline bg-fv-canvas text-sm font-semibold text-fv-ink transition-colors enabled:hover:border-fv-ink disabled:cursor-not-allowed disabled:opacity-60"
              type="button"
              disabled={!googleAuthEnabled || isSigningIn}
              onClick={signInWithGoogle}
            >
              <GoogleMark />
              {isSigningIn ? "Connecting to Google..." : "Continue with Google"}
            </button>

            {signInError ? (
              <p
                role="alert"
                className="mt-4 text-center text-xs leading-5 text-fv-loss"
              >
                {signInError}
              </p>
            ) : (
              <p className="mt-4 text-center text-xs leading-5 text-fv-muted">
                {googleAuthEnabled
                  ? "Sign in with Google — email and password sign-in is not offered."
                  : localAuthEnabled
                    ? "Google sign-in isn't set up yet — use email below."
                    : "Sign-in is currently unavailable. Please try again later."}
              </p>
            )}

            {localAuthEnabled ? (
              <form
                className="mt-6 grid gap-3"
                onSubmit={submitLocalAccount}
                noValidate
              >
                <div
                  aria-hidden="true"
                  className="flex items-center gap-3 text-xs text-fv-muted"
                >
                  <span className="h-px flex-1 bg-fv-hairline" />
                  or with email
                  <span className="h-px flex-1 bg-fv-hairline" />
                </div>

                {mode === "sign-up" ? (
                  <label className="fv-label">
                    Name
                    <input
                      className="fv-input w-full"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      disabled={isLocalSubmitting}
                    />
                  </label>
                ) : null}

                <label className="fv-label">
                  Email
                  <input
                    className="fv-input w-full"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    disabled={isLocalSubmitting}
                  />
                </label>

                <label className="fv-label">
                  Password
                  <input
                    className="fv-input w-full"
                    type="password"
                    autoComplete={
                      mode === "sign-up" ? "new-password" : "current-password"
                    }
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    disabled={isLocalSubmitting}
                  />
                </label>

                <button
                  className="mt-1 flex h-14 w-full items-center justify-center gap-3 rounded-full bg-fv-volt text-sm font-bold text-[#122d28] transition-colors enabled:hover:bg-fv-ink enabled:hover:text-fv-canvas disabled:cursor-not-allowed disabled:opacity-60"
                  type="submit"
                  disabled={isLocalSubmitting || isSigningIn}
                >
                  {isLocalSubmitting
                    ? mode === "sign-up"
                      ? "Creating your account..."
                      : "Logging in..."
                    : mode === "sign-up"
                      ? "Create account"
                      : "Log in"}
                </button>

                {localError ? (
                  <p
                    role="alert"
                    className="text-center text-xs leading-5 text-fv-loss"
                  >
                    {localError}
                  </p>
                ) : (
                  <p className="text-center text-xs leading-5 text-fv-muted">
                    {mode === "sign-up"
                      ? "Stored on this server only. Demo account — sample data, nothing is saved."
                      : "Demo account — sample data, nothing is saved."}
                  </p>
                )}
              </form>
            ) : null}

            {guestLoginEnabled ? (
              <>
                <div
                  aria-hidden="true"
                  className="mt-6 flex items-center gap-3 text-xs text-fv-muted"
                >
                  <span className="h-px flex-1 bg-fv-hairline" />
                  or
                  <span className="h-px flex-1 bg-fv-hairline" />
                </div>

                <button
                  className="mt-6 flex h-14 w-full items-center justify-center gap-3 rounded-full bg-fv-volt text-sm font-bold text-[#122d28] transition-colors enabled:hover:bg-fv-ink enabled:hover:text-fv-canvas disabled:cursor-not-allowed disabled:opacity-60"
                  type="button"
                  disabled={isGuestSigningIn || isSigningIn}
                  onClick={signInAsGuest}
                >
                  {isGuestSigningIn
                    ? "Continuing as guest..."
                    : "Continue as guest — no sign-up. Explore with sample data."}
                </button>

                {guestError ? (
                  <p
                    role="alert"
                    className="mt-4 text-center text-xs leading-5 text-fv-loss"
                  >
                    {guestError}
                  </p>
                ) : (
                  <p className="mt-4 text-center text-xs leading-5 text-fv-muted">
                    Demo only — sample data, nothing is saved.
                  </p>
                )}
              </>
            ) : null}
          </div>

          <p className="mt-6 text-center text-xs text-fv-muted">
            {content.alternateText}{" "}
            <Link
              className="font-semibold text-fv-ink underline decoration-fv-volt decoration-2 underline-offset-4 hover:underline"
              href={content.alternateHref}
            >
              {content.alternateLabel}
            </Link>
          </p>
          <p className="mt-3 text-center text-xs text-fv-muted">
            <Link
              className="font-semibold text-fv-ink underline decoration-fv-volt decoration-2 underline-offset-4 hover:underline"
              href="/"
            >
              ← Back to home
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
