import type { Metadata } from "next";
import AuthForm from "../../../../auth/auth-form";
import { guardProfile } from "../../../../auth/profile-guard";
import { googleAuthEnabled } from "../../../../auth/server";
import TwoFactorPanel from "../../../../auth/two-factor-panel";
import { guestAuthPreview } from "../../../../lib/guest";

export const metadata: Metadata = {
  title: "Two-step check",
  robots: { index: false, follow: false },
  description: "Enter your FinVerse authenticator code.",
};

/**
 * Week 2 (20 Dec 2026): second sign-in step for accounts with 2FA. Same
 * guard as login: someone already signed in goes to the dashboard.
 */
export default async function TwoFactorRoute() {
  await guardProfile("auth");
  return (
    <AuthForm
      mode="two-factor"
      googleAuthEnabled={googleAuthEnabled}
      preview={guestAuthPreview()}
      panel={<TwoFactorPanel />}
    />
  );
}
