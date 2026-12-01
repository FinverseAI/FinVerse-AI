// TEMPORARY dev-only local accounts — remove before shipping.
//
// Until Google OAuth is set up, a user can create an account on the spot:
// name + email + password, stored in a local JSON file (no database, no
// Google). Passwords are scrypt-hashed, salted per user; the session is an
// HMAC-signed cookie that lives 7 days.
//
// A local account rides on the guest demo session: signing up or logging
// in also sets the guest cookie, so the dashboard, market and every API
// route serve the same sample data as the guest demo, read-only. The only
// difference from a guest is identity — the dashboard greets the user by
// their own name and email instead of "Guest (demo)".
//
// Accounts live in apps/web/data/local-users.json (gitignored, created on
// the first signup). On a hosted preview the file is ephemeral: accounts
// do not survive a redeploy. When Google OAuth is configured, turn this
// off (LOCAL_AUTH_ENABLED=false) and delete the file.
import "server-only";

import {
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";

import type { AuthUser } from "../auth/types";
import { GUEST_COOKIE_NAME, GUEST_COOKIE_VALUE } from "./guest-client";

export const LOCAL_COOKIE_NAME = "finverse-local";

const SESSION_DAYS = 7;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_NAME_LENGTH = 100;

export type LocalUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
};

type LocalStore = {
  users: LocalUser[];
};

/** Test override: LOCAL_USERS_FILE points the store at a temp file. */
export function localUsersFile(): string {
  return (
    process.env.LOCAL_USERS_FILE ??
    path.join(process.cwd(), "data", "local-users.json")
  );
}

function googleConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );
}

/**
 * The gate. Explicit env wins. Otherwise local accounts just work in
 * local development while Google is not configured — no setup needed.
 * Production stays fail-closed unless LOCAL_AUTH_ENABLED=true.
 */
export function isLocalAuthEnabled(): boolean {
  if (process.env.LOCAL_AUTH_ENABLED === "true") return true;
  if (process.env.LOCAL_AUTH_ENABLED === "false") return false;
  return process.env.NODE_ENV !== "production" && !googleConfigured();
}

/**
 * Same dev placeholder as auth/server.ts (repo-public, dev-only). In
 * production a real BETTER_AUTH_SECRET is required by the auth server,
 * so the HMAC below is keyed by it there.
 */
function signingSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  return secret && secret.length >= 32
    ? secret
    : "finverse-local-auth-placeholder-do-not-use-in-production-2026";
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, salt, hash] = stored.split(":");
    if (scheme !== "scrypt" || !salt || !hash) return false;
    const candidate = scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    return (
      candidate.length === expected.length &&
      timingSafeEqual(candidate, expected)
    );
  } catch {
    return false;
  }
}

async function readStore(): Promise<LocalStore> {
  try {
    const raw = await readFile(localUsersFile(), "utf8");
    const data = JSON.parse(raw) as LocalStore;
    if (!data || !Array.isArray(data.users)) return { users: [] };
    return {
      users: data.users.filter(
        (user) =>
          typeof user?.id === "string" &&
          typeof user?.email === "string" &&
          typeof user?.passwordHash === "string",
      ),
    };
  } catch {
    // Missing or corrupt file: start empty rather than locking the user
    // out of signup. A corrupt store is rewritten on the next signup.
    return { users: [] };
  }
}

async function writeStore(store: LocalStore): Promise<void> {
  const file = localUsersFile();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export type LocalAccountInput = {
  name?: unknown;
  email?: unknown;
  password?: unknown;
};

export type ValidatedLocalAccount = {
  name: string;
  email: string;
  password: string;
};

/** Returns an error message, or null when the input is valid. */
export function validateLocalAccountInput(
  input: LocalAccountInput,
  requireName: boolean,
): { value: ValidatedLocalAccount } | { error: string } {
  const name =
    typeof input.name === "string" ? input.name.trim() : "";
  const email =
    typeof input.email === "string"
      ? input.email.trim().toLowerCase()
      : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (requireName && (name.length === 0 || name.length > MAX_NAME_LENGTH)) {
    return { error: "Please enter your name." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { error: "Please enter a valid email address." };
  }
  if (
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    return {
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  return { value: { name, email, password } };
}

export async function createLocalUser(
  input: ValidatedLocalAccount,
): Promise<{ user: LocalUser } | { error: string; status: number }> {
  const store = await readStore();
  if (
    store.users.some((user) => user.email.toLowerCase() === input.email)
  ) {
    return {
      error: "An account with this email already exists. Try logging in.",
      status: 409,
    };
  }
  const user: LocalUser = {
    id: `local_${randomUUID()}`,
    name: input.name,
    email: input.email,
    passwordHash: hashPassword(input.password),
    createdAt: new Date().toISOString(),
  };
  store.users.push(user);
  await writeStore(store);
  return { user };
}

export async function verifyLocalUser(
  email: string,
  password: string,
): Promise<LocalUser | null> {
  const store = await readStore();
  const user = store.users.find(
    (candidate) => candidate.email.toLowerCase() === email.toLowerCase(),
  );
  if (!user) return null;
  return verifyPassword(password, user.passwordHash) ? user : null;
}

function signSession(userId: string): string {
  const expiry = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = `${userId}.${expiry}`;
  const signature = createHmac("sha256", signingSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${signature}`;
}

function verifySessionToken(token: string): string | null {
  try {
    const [userId, expiry, signature] = token.split(".");
    if (!userId || !expiry || !signature) return null;
    if (Number(expiry) < Date.now()) return null;
    const expected = createHmac("sha256", signingSecret())
      .update(`${userId}.${expiry}`)
      .digest("hex");
    const a = Buffer.from(signature, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return userId;
  } catch {
    return null;
  }
}

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * SESSION_DAYS,
  secure: process.env.NODE_ENV === "production",
} as const;

/**
 * Logs the user in: sets the guest cookie (so every demo fixture and API
 * route treats this as a demo session) plus the signed identity cookie
 * (so the session resolves to this user's name and email).
 */
export async function setLocalSession(user: LocalUser): Promise<void> {
  const store = await cookies();
  store.set(GUEST_COOKIE_NAME, GUEST_COOKIE_VALUE, cookieOptions);
  store.set(LOCAL_COOKIE_NAME, signSession(user.id), cookieOptions);
}

export async function clearLocalSession(): Promise<void> {
  const store = await cookies();
  store.delete(LOCAL_COOKIE_NAME);
}

/** Returns the signed-in local user, or null. Never throws. */
export async function getLocalSession(): Promise<AuthUser | null> {
  try {
    if (!isLocalAuthEnabled()) return null;
    const store = await cookies();
    const token = store.get(LOCAL_COOKIE_NAME)?.value;
    if (!token) return null;
    const userId = verifySessionToken(token);
    if (!userId) return null;
    const { users } = await readStore();
    const user = users.find((candidate) => candidate.id === userId);
    if (!user) return null;
    return { name: user.name, email: user.email, image: null };
  } catch {
    return null;
  }
}
