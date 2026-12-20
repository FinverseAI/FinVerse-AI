"use client";

import { authClient } from "../auth/client";

/**
 * Week 2 (20 Dec 2026): a quiet reminder for signed-in users whose email
 * isn't confirmed. Sign-in still works; the API only refuses wallet
 * top-ups until it is. Styled like the guest banner. Guests have no
 * Better Auth session, so they never see it.
 */
export function VerifyEmailBanner() {
  const { data } = authClient.useSession();
  const user = data?.user;
  if (!user || user.emailVerified) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-fv-hairline bg-fv-sage px-4 py-2 font-fv-sans text-xs leading-5 text-[#122d28]"
    >
      <p>
        <span className="font-semibold">Confirm your email.</span>{" "}
        <span className="text-[#122d28]/80">
          You&apos;ll need it before adding money to your wallet.
        </span>
      </p>
      <a
        href="/settings#settings-security"
        className="font-semibold underline decoration-fv-volt decoration-2 underline-offset-2 hover:no-underline"
      >
        Send a confirmation link
      </a>
    </div>
  );
}
