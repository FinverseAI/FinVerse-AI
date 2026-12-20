import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Week 2 (20 Dec 2026): 2FA client methods. The login form sends the user
// to /auth/two-factor itself when sign-in asks for a code.
export const authClient = createAuthClient({
  plugins: [twoFactorClient()],
});
