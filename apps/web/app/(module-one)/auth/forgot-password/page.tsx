import type { Metadata } from "next";
import AuthForm from "../../../../auth/auth-form";
import ForgotPasswordPanel from "../../../../auth/forgot-password-panel";
import { guardProfile } from "../../../../auth/profile-guard";
import {
  accountEmailEnabled,
  googleAuthEnabled,
} from "../../../../auth/server";
import { guestAuthPreview } from "../../../../lib/guest";

export const metadata: Metadata = {
  title: "Forgot password",
  robots: { index: false, follow: false },
  description: "Reset your FinVerse password.",
};

export default async function ForgotPasswordRoute() {
  // Same guard as login/sign-up: a signed-in user is routed to the
  // dashboard (or onboarding) instead of seeing this page.
  await guardProfile("auth");
  return (
    <AuthForm
      mode="forgot-password"
      googleAuthEnabled={googleAuthEnabled}
      guestLoginEnabled={false}
      preview={guestAuthPreview()}
      panel={<ForgotPasswordPanel emailEnabled={accountEmailEnabled} />}
    />
  );
}
