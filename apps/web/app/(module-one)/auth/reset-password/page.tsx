import type { Metadata } from "next";
import AuthForm from "../../../../auth/auth-form";
import ResetPasswordPanel from "../../../../auth/reset-password-panel";
import { googleAuthEnabled } from "../../../../auth/server";
import { guestAuthPreview } from "../../../../lib/guest";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false, follow: false },
  description: "Choose a new FinVerse password.",
};

/**
 * Week 2 (20 Dec 2026): Better Auth sends the emailed link here as
 * ?token=..., or ?error=INVALID_TOKEN when it has expired or was used.
 * No profile guard: someone who is signed in may still reset.
 */
export default async function ResetPasswordRoute({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
  return (
    <AuthForm
      mode="reset-password"
      googleAuthEnabled={googleAuthEnabled}
      preview={guestAuthPreview()}
      panel={
        <ResetPasswordPanel
          token={typeof params.token === "string" ? params.token : null}
          linkError={Boolean(params.error)}
        />
      }
    />
  );
}
