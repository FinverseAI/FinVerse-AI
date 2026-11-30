"use client";

/**
 * Guest demo contract (revamp items 82, 97): a persistent demo banner,
 * a one-tap "Create account to save this" action, and gated actions
 * that explain what signing in unlocks instead of a bare 403.
 * Guest detection reads /api/profile — the guest fixture user is
 * guest@finverse.demo. Nothing here guesses; a failed check simply
 * hides the banner.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useToast } from "../lib/toast";

export function useGuest(): boolean {
  const [isGuest, setIsGuest] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/profile", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          // The profile endpoint serves the guest fixture user in demo mode.
          const email =
            typeof data?.user?.email === "string" ? data.user.email : "";
          setIsGuest(email === "guest@finverse.demo");
        }
      })
      .catch(() => {
        // Unknown: never block the page on a profile check.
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
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-fv-hairline bg-fv-sage px-4 py-2 font-fv-sans text-xs leading-5 text-fv-ink"
    >
      <p>
        <span className="font-semibold">Demo — sample data.</span>{" "}
        <span className="text-fv-ink/70">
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
            message: `${guestMessage} — sign in with Google to do this; demo data is read-only.`,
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
