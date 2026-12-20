"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { authClient } from "./client";
import {
  authErrorMessage,
  CONNECTION_ERROR_MESSAGE,
  MIN_PASSWORD_LENGTH,
  validateAuthForm,
} from "./auth-errors";
import { formatINR } from "../lib/money";
import styles from "./auth-form.module.css";
import { acceptCurrentPolicy, LEGAL_LINKS } from "../lib/legal";

type AuthMode =
  "login" | "sign-up" | "forgot-password" | "reset-password" | "two-factor";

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
  "forgot-password": {
    eyebrow: "FINVERSE / FORGOT PASSWORD",
    title: "Forgot password?",
    description:
      "Enter the email you signed up with and we'll send you a link to choose a new password.",
    alternateText: "Remember your password?",
    alternateLabel: "Log in",
    alternateHref: "/auth/login",
  },
  "reset-password": {
    eyebrow: "FINVERSE / NEW PASSWORD",
    title: "Choose a new password",
    description:
      "After you save it, you'll be signed out on every device and can log in again.",
    alternateText: "Remember your password?",
    alternateLabel: "Log in",
    alternateHref: "/auth/login",
  },
  "two-factor": {
    eyebrow: "FINVERSE / TWO-STEP CHECK",
    title: "Enter your code",
    description:
      "Open your authenticator app and enter the 6-digit code for FinVerse.",
    alternateText: "Not you?",
    alternateLabel: "Log in with another account",
    alternateHref: "/auth/login",
  },
} as const;

/** Modes whose form is a `panel` and that never show Google or guest. */
const PANEL_ONLY = new Set<AuthMode>(["reset-password", "two-factor"]);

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
  panel,
}: {
  mode: AuthMode;
  googleAuthEnabled: boolean;
  guestLoginEnabled?: boolean;
  preview: AuthPreview;
  /** Week 2: replaces the email/password form (forgot, reset, 2FA). */
  panel?: ReactNode;
}) {
  const router = useRouter();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [signInError, setSignInError] = useState("");
  const [isGuestSigningIn, setIsGuestSigningIn] = useState(false);
  const [guestError, setGuestError] = useState("");
  const [name, setName] = useState("");
  // Week 3: consent to the current privacy notice and terms (DPDP Act).
  const [agreed, setAgreed] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const content = copy[mode];
  const isBusy = isSigningIn || isGuestSigningIn || isSubmitting;
  const visualRef = useRef<HTMLElement>(null);

  // Gentle mouse parallax on the photo layer only (transform via CSS
  // vars; the form never moves). Disabled under reduced motion in CSS.
  function handleVisualMouseMove(event: MouseEvent<HTMLElement>) {
    const el = visualRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const py = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    el.style.setProperty("--auth-px", px.toFixed(3));
    el.style.setProperty("--auth-py", py.toFixed(3));
  }

  async function submitEmailPassword(event: FormEvent) {
    event.preventDefault();
    if (isBusy || (mode !== "login" && mode !== "sign-up")) return;

    const validationError = validateAuthForm({
      mode,
      name,
      email,
      password,
    });
    if (validationError) {
      setFormError(validationError);
      return;
    }
    if (mode === "sign-up" && !agreed) {
      setFormError(
        "Please agree to the Terms of use and Privacy notice to create an account.",
      );
      return;
    }

    setFormError("");
    setIsSubmitting(true);
    try {
      const { data, error } =
        mode === "sign-up"
          ? await authClient.signUp.email({
              name: name.trim(),
              email: email.trim(),
              password,
              callbackURL: "/dashboard",
            })
          : await authClient.signIn.email({
              email: email.trim(),
              password,
              callbackURL: "/dashboard",
            });

      if (error) {
        setFormError(authErrorMessage(error, mode));
        setIsSubmitting(false);
        return;
      }

      // Week 2: with 2FA on, Better Auth answers without a session and
      // asks for the authenticator code first.
      if (
        data &&
        typeof data === "object" &&
        "twoFactorRedirect" in data &&
        data.twoFactorRedirect
      ) {
        router.push("/auth/two-factor");
        return;
      }

      // Week 3: store the consent the checkbox gave. If this fails, the
      // consent gate in the app asks again, so nothing is lost.
      if (mode === "sign-up") await acceptCurrentPolicy();

      // Same pattern as guest sign-in: the session cookie is set by
      // the response, so the dashboard guard sees it. A brand-new
      // account has no completed profile, so the guard routes it to
      // onboarding exactly like a new Google user.
      router.push("/dashboard");
      router.refresh();
    } catch {
      setFormError(CONNECTION_ERROR_MESSAGE);
      setIsSubmitting(false);
    }
  }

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

  return (
    <main className={`landing-page font-fv-sans text-fv-ink ${styles.page}`}>
      {/* Immersive split visual (9 Dec 2026): photorealistic scene —
          phone on cream fabric with real Indian money — with DOM
          overlays for logo, sample stats and the trust line. The
          figures come from the server preview (guestAuthPreview),
          never hardcoded, so they cannot drift from the demo. */}
      <aside
        ref={visualRef}
        aria-label="FinVerse preview"
        className={styles.visual}
        onMouseMove={handleVisualMouseMove}
      >
        <div className={styles.photoParallax} aria-hidden="true">
          {/* next/image serves a resized AVIF/WebP per screen instead of
              the 480 KB JPEG (Lighthouse: login LCP). The Ken Burns and
              parallax transforms still apply through styles.photo. */}
          <Image
            className={styles.photo}
            src="/login-hero.jpg"
            alt=""
            fill
            preload
            sizes="(min-width: 900px) 50vw, 100vw"
          />
        </div>
        <div className={styles.visualShade} aria-hidden="true" />
        <div className={styles.visualContent}>
          <Link href="/" className={styles.logo}>
            <span className={styles.logoMark}>F</span>
            FinVerse
          </Link>
          <div>
            <dl className={styles.stats}>
              <div>
                <dt className={styles.statLabel}>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                  Net worth tracked
                </dt>
                <dd className={styles.statValue}>
                  {preview.netWorth === null
                    ? "Not recorded"
                    : formatINR(preview.netWorth)}
                </dd>
              </div>
              <div>
                <dt className={styles.statLabel}>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m12 3 9 5-9 5-9-5 9-5z" />
                    <path d="m3 13 9 5 9-5" />
                  </svg>
                  {preview.holdingsCount} holdings
                </dt>
                <dd className={styles.statSub}>Diversified portfolio</dd>
              </div>
              <div>
                <dt className={styles.statLabel}>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 14a8 8 0 1 1 16 0" />
                    <path d="M12 14l4-4" />
                    <path d="M2 18h20" />
                  </svg>
                  Investment readiness
                </dt>
                <dd className={styles.statValue}>84/100</dd>
              </div>
            </dl>
            <p className={styles.trust}>
              Free · No bank connection · Your data stays secure · 256-bit
              encryption
            </p>
          </div>
        </div>
      </aside>
      <section className={styles.panel}>
        <div className={styles.cardWrap}>
          <div className={`auth-card ${styles.card}`}>
            <p className={styles.eyebrow}>{content.eyebrow}</p>
            <h1 className={`font-fv-serif ${styles.title}`}>{content.title}</h1>
            <p className={styles.description}>{content.description}</p>

            {panel ? (
              panel
            ) : (
              <form
                className={styles.form}
                onSubmit={submitEmailPassword}
                noValidate
              >
                {formError ? (
                  <p
                    id="auth-form-error"
                    role="alert"
                    className={styles.errorSummary}
                  >
                    {formError}
                  </p>
                ) : null}
                {mode === "sign-up" ? (
                  <label className={styles.field} htmlFor="auth-name">
                    <span className={styles.fieldLabel}>Full name</span>
                    <input
                      id="auth-name"
                      className={styles.input}
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      disabled={isSubmitting}
                      aria-invalid={Boolean(formError)}
                      aria-describedby={
                        formError ? "auth-form-error" : undefined
                      }
                      required
                    />
                  </label>
                ) : null}
                <label className={styles.field} htmlFor="auth-email">
                  <span className={styles.fieldLabel}>Email</span>
                  <input
                    id="auth-email"
                    className={styles.input}
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    disabled={isSubmitting}
                    aria-invalid={Boolean(formError)}
                    aria-describedby={formError ? "auth-form-error" : undefined}
                    required
                  />
                </label>
                <label className={styles.field} htmlFor="auth-password">
                  <span className={styles.fieldLabel}>Password</span>
                  <span className={styles.passwordWrap}>
                    <input
                      id="auth-password"
                      className={`${styles.input} ${styles.passwordInput}`}
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        mode === "sign-up" ? "new-password" : "current-password"
                      }
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      disabled={isSubmitting}
                      aria-invalid={Boolean(formError)}
                      aria-describedby={
                        formError ? "auth-form-error" : undefined
                      }
                      required
                    />
                    <button
                      className={styles.showToggle}
                      type="button"
                      disabled={isSubmitting}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      onClick={() => setShowPassword((shown) => !shown)}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </span>
                </label>
                {mode === "sign-up" ? (
                  <>
                    <p className={styles.hint}>
                      At least {MIN_PASSWORD_LENGTH} characters. One account for
                      phone and web — sign in anywhere and your data syncs.
                    </p>
                    <label className={styles.consentRow}>
                      <input
                        type="checkbox"
                        checked={agreed}
                        onChange={(event) => setAgreed(event.target.checked)}
                        disabled={isSubmitting}
                        required
                      />
                      <span>
                        I am 18 or older and agree to the{" "}
                        <Link href={LEGAL_LINKS.terms} target="_blank">
                          Terms of use
                        </Link>{" "}
                        and{" "}
                        <Link href={LEGAL_LINKS.privacy} target="_blank">
                          Privacy notice
                        </Link>
                        . FinVerse gives information, not investment advice.
                      </span>
                    </label>
                  </>
                ) : (
                  <p className={styles.forgotRow}>
                    <Link
                      className={styles.forgotLink}
                      href="/auth/forgot-password"
                    >
                      Forgot password?
                    </Link>
                  </p>
                )}
                <button
                  className={styles.primaryButton}
                  type="submit"
                  disabled={isBusy}
                >
                  {isSubmitting ? (
                    <span className={styles.spinner} aria-hidden="true" />
                  ) : null}
                  {isSubmitting
                    ? mode === "sign-up"
                      ? "Creating your account..."
                      : "Logging you in..."
                    : mode === "sign-up"
                      ? "Create account"
                      : "Log in"}
                </button>
              </form>
            )}

            {PANEL_ONLY.has(mode) ? null : (
              <>
                <div aria-hidden="true" className={styles.divider}>
                  <span className={styles.dividerLine} />
                  or
                  <span className={styles.dividerLine} />
                </div>

                <div className={styles.googleWrap}>
                  <button
                    className={styles.googleButton}
                    type="button"
                    disabled={!googleAuthEnabled || isBusy}
                    onClick={signInWithGoogle}
                  >
                    <GoogleMark />
                    {isSigningIn
                      ? "Connecting to Google..."
                      : "Continue with Google"}
                  </button>
                </div>

                {signInError ? (
                  <p role="alert" className={styles.errorNote}>
                    {signInError}
                  </p>
                ) : !googleAuthEnabled ? (
                  <p className={styles.note}>
                    {mode === "forgot-password"
                      ? "Google sign-in is currently unavailable. Please try again later."
                      : "Google sign-in is currently unavailable — use email and password above."}
                  </p>
                ) : null}
              </>
            )}

            {guestLoginEnabled ? (
              <div className={styles.guestWrap}>
                <button
                  className={styles.guestLink}
                  type="button"
                  disabled={isBusy}
                  onClick={signInAsGuest}
                >
                  {isGuestSigningIn
                    ? "Continuing as guest..."
                    : "Continue as guest — explore with sample data"}
                </button>
                {guestError ? (
                  <p role="alert" className={styles.errorNote}>
                    {guestError}
                  </p>
                ) : (
                  <p className={styles.guestNote}>
                    Demo only — nothing is saved
                  </p>
                )}
              </div>
            ) : null}
          </div>

          <p className={styles.belowCard}>
            {content.alternateText}{" "}
            <Link className={styles.belowCardLink} href={content.alternateHref}>
              {content.alternateLabel}
            </Link>
          </p>
          <p className={styles.backHome}>
            <Link className={styles.belowCardLink} href="/">
              ← Back to home
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
