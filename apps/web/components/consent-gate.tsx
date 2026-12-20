"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "../auth/client";
import { acceptCurrentPolicy, LEGAL_LINKS, POLICY_VERSION } from "../lib/legal";

/**
 * Week 3 (20 Dec 2026): DPDP consent for accounts that have not accepted
 * the current privacy notice and terms — accounts made before consent
 * existed, Google sign-ups (Google's button has no checkbox), and
 * everyone after the policy version changes.
 *
 * It blocks the app until the user accepts or signs out, except on
 * Settings: someone who does not agree must still be able to download
 * their data and delete their account. Guests have no Better Auth
 * session, so they never see it. If the consent check fails (server
 * down), the gate stays hidden rather than locking people out.
 */
export function ConsentGate() {
  const { data } = authClient.useSession();
  const userId = data?.user?.id ?? null;
  const pathname = usePathname();
  const router = useRouter();
  const [needed, setNeeded] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void fetch("/api/consent", {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (status: { accepted?: unknown; policyVersion?: unknown } | null) => {
          if (cancelled || !status) return;
          setNeeded(
            status.accepted === false &&
              status.policyVersion === POLICY_VERSION,
          );
        },
      )
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId || !needed || pathname?.startsWith("/settings")) return null;

  async function accept() {
    if (!agreed || busy) return;
    setBusy(true);
    setError("");
    if (await acceptCurrentPolicy()) {
      setNeeded(false);
    } else {
      setError("Your answer could not be saved. Please try again.");
    }
    setBusy(false);
  }

  async function signOut() {
    setBusy(true);
    await authClient.signOut().catch(() => undefined);
    router.push("/");
    router.refresh();
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-title"
        className="dash-panel w-full max-w-lg space-y-4 p-6 text-dash-text"
      >
        <h2 id="consent-title" className="text-xl font-semibold">
          Please review how FinVerse uses your data
        </h2>
        <p className="text-sm leading-6 text-dash-muted">
          We have written down what FinVerse collects, why, who receives it and
          how long it is kept. To keep using FinVerse, please read and accept
          the current version ({POLICY_VERSION}).
        </p>
        <label className="flex items-start gap-3 text-sm leading-6">
          <input
            type="checkbox"
            className="mt-1 size-4 flex-none"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
            autoFocus
          />
          <span>
            I am 18 or older and agree to the{" "}
            <Link
              href={LEGAL_LINKS.terms}
              target="_blank"
              className="underline"
            >
              Terms of use
            </Link>{" "}
            and{" "}
            <Link
              href={LEGAL_LINKS.privacy}
              target="_blank"
              className="underline"
            >
              Privacy notice
            </Link>
            .
          </span>
        </label>
        {error ? (
          <p role="alert" className="text-sm text-dash-red">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="dash-primary"
            disabled={!agreed || busy}
            onClick={accept}
          >
            {busy ? "Saving…" : "Accept and continue"}
          </button>
          <button
            type="button"
            className="dash-small-button"
            disabled={busy}
            onClick={signOut}
          >
            Sign out
          </button>
        </div>
        <p className="text-xs leading-5 text-dash-muted">
          Don&apos;t agree? You can still{" "}
          <Link href="/settings#settings-export" className="underline">
            download or delete your data
          </Link>{" "}
          in Settings.
        </p>
      </div>
    </div>
  );
}
