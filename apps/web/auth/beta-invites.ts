/**
 * Week 5 (21 Dec 2026): invite-only sign-up for the closed beta.
 *
 * While BETA_INVITE_ONLY=true, a new account (email form or Google) can
 * only be created for an address on BETA_INVITES: a comma- or
 * newline-separated list of emails, plus optional whole domains written
 * as "@example.edu". Matching ignores case and surrounding spaces.
 * Existing accounts can always sign in, and the guest demo stays open.
 *
 * With BETA_INVITE_ONLY unset or anything but "true", sign-up is open,
 * as before.
 */
export { INVITE_ONLY_MESSAGE } from "./auth-errors";

export interface BetaInviteSettings {
  inviteOnly: boolean;
  emails: Set<string>;
  domains: Set<string>;
}

export function readBetaInvites(
  env: Record<string, string | undefined> = process.env,
): BetaInviteSettings {
  const inviteOnly = env.BETA_INVITE_ONLY?.trim().toLowerCase() === "true";
  const emails = new Set<string>();
  const domains = new Set<string>();
  for (const raw of (env.BETA_INVITES ?? "").split(/[\s,;]+/)) {
    const entry = raw.trim().toLowerCase();
    if (!entry) continue;
    if (/^@[a-z0-9.-]+\.[a-z]{2,}$/.test(entry)) domains.add(entry.slice(1));
    else if (/^[^@\s]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(entry)) emails.add(entry);
  }
  return { inviteOnly, emails, domains };
}

/** May an account be created for this email? */
export function inviteAllows(
  email: unknown,
  settings: BetaInviteSettings,
): boolean {
  if (!settings.inviteOnly) return true;
  if (typeof email !== "string") return false;
  const address = email.trim().toLowerCase();
  if (settings.emails.has(address)) return true;
  const at = address.lastIndexOf("@");
  return at > 0 && settings.domains.has(address.slice(at + 1));
}
