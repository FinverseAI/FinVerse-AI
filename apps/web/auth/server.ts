import { PrismaClient } from "@prisma/client";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { emailEnabled, sendEmail } from "../lib/email";
import {
  passwordChangedMessage,
  resetPasswordMessage,
  verifyEmailMessage,
} from "../lib/email-templates";
import { clearFailures, lockMinutesLeft, recordFailure } from "./login-lockout";
import {
  INVITE_ONLY_MESSAGE,
  inviteAllows,
  readBetaInvites,
} from "./beta-invites";
import { webOrigin } from "../lib/env";
import { databaseUrl } from "../lib/database-url";
import { recordAuthEvent, summarizeUserAgent } from "./audit";

const prismaGlobal = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  prismaGlobal.prisma ??
  new PrismaClient({
    datasourceUrl: databaseUrl(process.env.DATABASE_URL),
  });
prismaGlobal.prisma = prisma;

// Week 7: Better Auth turns 2FA on and off with a plain user update.
// The "before" hook sees which field changed but not whose account; the
// "after" hook sees the account. The request context pairs the two, and
// also tells the session hook that the new session comes from enabling
// 2FA (Better Auth re-issues it), not from a sign-in.
const twoFactorChange = new WeakMap<object, boolean>();

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
const betterAuthSecret = process.env.BETTER_AUTH_SECRET;
export const googleAuthEnabled = Boolean(googleClientId && googleClientSecret);
/** Week 2: whether verification and reset emails can be sent here. */
export const accountEmailEnabled = emailEnabled();

if (
  process.env.NODE_ENV !== "development" &&
  (!betterAuthSecret || betterAuthSecret.length < 32)
) {
  // Fail closed everywhere except an explicit local development run:
  // the placeholder below is repo-public, so any other environment
  // (production, an unset NODE_ENV on a deploy, staging, test) without
  // a real secret must refuse to boot instead of signing sessions
  // with a secret anyone can read.
  throw new Error(
    "BETTER_AUTH_SECRET must contain at least 32 characters outside local development.",
  );
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  baseURL: webOrigin(),
  secret:
    betterAuthSecret ??
    // Repo-public placeholder, usable only in explicit local
    // development — the guard above throws before this is reached
    // anywhere else.
    "finverse-local-auth-placeholder-do-not-use-in-production-2026",
  // Week 2 (20 Dec 2026): accounts. Email goes through lib/email.ts
  // (Resend or Brevo, or the terminal in local development; never a
  // production log).
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60,
    async sendVerificationEmail({ user, url }) {
      await sendEmail(verifyEmailMessage(user.email, user.name, url));
    },
  },
  emailAndPassword: {
    enabled: true,
    // Verification is NOT required to sign in: every account made before
    // 20 Dec 2026 is unverified (no email was ever sent), and requiring it
    // would lock them all out. Instead the app shows a banner and the API
    // refuses wallet top-ups until the email is confirmed.
    requireEmailVerification: false,
    autoSignIn: true,
    minPasswordLength: 8,
    // One-time link, valid 30 minutes; a reset signs out every session.
    resetPasswordTokenExpiresIn: 30 * 60,
    revokeSessionsOnPasswordReset: true,
    async sendResetPassword({ user, url }) {
      await sendEmail(resetPasswordMessage(user.email, user.name, url));
    },
    async onPasswordReset({ user }) {
      await recordAuthEvent(prisma, user.id, "password_reset");
      await sendEmail(passwordChangedMessage(user.email, user.name)).catch(
        () => undefined,
      );
    },
  },
  // Week 2: per-account lockout after repeated wrong passwords, on top of
  // Better Auth's per-IP rate limit (auth/login-lockout.ts).
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const email = (ctx.body as { email?: unknown } | undefined)?.email;
      if (typeof email !== "string" || !email) return;
      const minutes = await lockMinutesLeft(prisma.verification, email);
      if (minutes > 0) {
        throw new APIError("TOO_MANY_REQUESTS", {
          message: `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}, or reset your password.`,
        });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (
        ctx.path === "/change-password" &&
        !(ctx.context.returned instanceof APIError)
      ) {
        const user = ctx.context.session?.user;
        if (user) {
          await recordAuthEvent(prisma, user.id, "password_changed");
          await sendEmail(passwordChangedMessage(user.email, user.name)).catch(
            () => undefined,
          );
        }
        return;
      }
      if (ctx.path !== "/sign-in/email") return;
      const email = (ctx.body as { email?: unknown } | undefined)?.email;
      if (typeof email !== "string" || !email) return;
      const returned = ctx.context.returned;
      if (returned instanceof APIError) {
        // Only wrong credentials count; a lock or rate-limit reply does not.
        if (returned.statusCode === 401) {
          await recordFailure(prisma.verification, email);
        }
      } else {
        await clearFailures(prisma.verification, email);
      }
    }),
  },
  // Week 5: closed beta. Runs for every new account, from the email form
  // or Google, so the invite list cannot be bypassed.
  databaseHooks: {
    user: {
      create: {
        async before(user) {
          if (!inviteAllows(user.email, readBetaInvites())) {
            throw new APIError("FORBIDDEN", { message: INVITE_ONLY_MESSAGE });
          }
        },
        async after(user) {
          await recordAuthEvent(prisma, user.id, "account_created");
        },
      },
      update: {
        async before(data, context) {
          if (context && typeof data.twoFactorEnabled === "boolean") {
            twoFactorChange.set(context, data.twoFactorEnabled);
          }
        },
        async after(user, context) {
          const enabled = context ? twoFactorChange.get(context) : undefined;
          if (enabled === undefined) return;
          await recordAuthEvent(
            prisma,
            user.id,
            enabled ? "two_factor_enabled" : "two_factor_disabled",
          );
        },
      },
    },
    session: {
      create: {
        async after(session, context) {
          // Enabling 2FA re-issues the session; that is not a sign-in.
          if (context && twoFactorChange.get(context) === true) return;
          await recordAuthEvent(
            prisma,
            session.userId,
            "sign_in",
            summarizeUserAgent(session.userAgent),
          );
        },
      },
    },
  },
  socialProviders:
    googleClientId && googleClientSecret
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        }
      : {},
  advanced: {
    database: {
      joins: true,
    },
  },
  plugins: [
    // Week 2: optional authenticator-app 2FA with backup codes.
    twoFactor({
      issuer: "FinVerse",
      // Secrets are always encrypted; backup codes only when asked.
      backupCodeOptions: { storeBackupCodes: "encrypted" },
    }),
    nextCookies(),
  ],
});
