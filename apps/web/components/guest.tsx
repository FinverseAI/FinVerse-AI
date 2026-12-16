"use client";

/**
 * Guest demo contract (revamp items 82, 97): a persistent demo banner,
 * a one-tap "Create account to save this" action, and gated actions
 * that explain what signing in unlocks instead of a bare 403.
 * Guest detection asks the server: GET /api/auth/guest answers from
 * the httpOnly guest cookie and the env gate (the client cannot read
 * the cookie, and /api/profile carries no user field to infer it
 * from). One request is shared by every caller on the page. Nothing
 * here guesses; a failed check simply hides the banner.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useToast } from "../lib/toast";

let guestCheck: Promise<boolean> | null = null;

function checkGuest(): Promise<boolean> {
  guestCheck ??= fetch("/api/auth/guest", {
    credentials: "same-origin",
    cache: "no-store",
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((data: { guest?: unknown } | null) => data?.guest === true)
    .catch(() => {
      // Unknown: never block the page on the check; retry next mount.
      guestCheck = null;
      return false;
    });
  return guestCheck;
}

export function useGuest(): boolean {
  const [isGuest, setIsGuest] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void checkGuest().then((guest) => {
      if (!cancelled) setIsGuest(guest);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return isGuest;
}

export function GuestBanner() {
  const isGuest = useGuest();
  if (!isGuest) return null;
  return (
    // Sage stays light in both themes, so the text is pinned dark (as on
    // the menu pill): theme ink turned near-white here in dark mode.
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-fv-hairline bg-fv-sage px-4 py-2 font-fv-sans text-xs leading-5 text-[#122d28]"
    >
      <p>
        <span className="font-semibold">Demo — sample data.</span>{" "}
        <span className="text-[#122d28]/80">
          Nothing is saved, and changes are read-only.
        </span>
      </p>
      <a
        href="/auth/sign-up"
        className="font-semibold underline decoration-fv-volt decoration-2 underline-offset-2 hover:no-underline"
      >
        Create an account to save this
      </a>
    </div>
  );
}

/**
 * A button that, in guest mode, explains what signing in unlocks
 * instead of firing a mutation that the server refuses with a bare 403.
 */
export function GatedAction({
  children,
  guestMessage,
  onAction,
  className,
  ariaLabel,
}: {
  children: ReactNode;
  guestMessage: string;
  onAction: () => void;
  className?: string;
  ariaLabel?: string;
}) {
  const isGuest = useGuest();
  const { toast } = useToast();
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      className={className}
      onClick={() => {
        if (isGuest) {
          toast({
            message: `${guestMessage} — create an account or sign in to do this; demo data is read-only.`,
            tone: "error",
          });
          return;
        }
        onAction();
      }}
    >
      {children}
    </button>
  );
}
