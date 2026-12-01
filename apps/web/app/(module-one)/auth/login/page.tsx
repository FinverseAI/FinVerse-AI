import type { Metadata } from "next";
import AuthForm from "../../../../auth/auth-form";
import { guardProfile } from "../../../../auth/profile-guard";
import { googleAuthEnabled } from "../../../../auth/server";
import { guestAuthPreview, isGuestLoginEnabled } from "../../../../lib/guest";
import { isLocalAuthEnabled } from "../../../../lib/local-auth";

export const metadata: Metadata = {
  title: "Log in",
  robots: { index: false, follow: false },
  description: "Log in to FinVerse.",
};

export default async function LoginRoute() {
  await guardProfile("auth");
  return (
    <AuthForm
      mode="login"
      googleAuthEnabled={googleAuthEnabled}
      guestLoginEnabled={isGuestLoginEnabled()}
      preview={guestAuthPreview()}
      localAuthEnabled={isLocalAuthEnabled()}
    />
  );
}
