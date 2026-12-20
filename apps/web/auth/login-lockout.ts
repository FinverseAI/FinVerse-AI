import { createHash, randomUUID } from "node:crypto";

/**
 * Week 2 (20 Dec 2026): lock email + password sign-in after repeated
 * failures. Better Auth's built-in rate limit counts requests per IP; this
 * counts failures per account, so spreading guesses over many IPs does not
 * help an attacker.
 *
 * MAX_FAILURES wrong passwords within WINDOW_MS lock that email for
 * LOCK_MS. A successful sign-in clears the count. Rows live in the existing
 * `verification` table, keyed by a SHA-256 of the lower-cased email, so
 * the table never holds addresses typed by mistake or by an attacker.
 */
export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;
export const LOCK_MS = 15 * 60 * 1000;

interface VerificationRow {
  id: string;
  value: string;
  expiresAt: Date;
}

/** The slice of Prisma's `verification` delegate this module needs. */
export interface VerificationStore {
  findFirst(args: {
    where: { identifier: string; expiresAt: { gt: Date } };
    orderBy: { createdAt: "desc" };
  }): Promise<VerificationRow | null>;
  create(args: {
    data: { id: string; identifier: string; value: string; expiresAt: Date };
  }): Promise<unknown>;
  update(args: {
    where: { id: string };
    data: { value: string };
  }): Promise<unknown>;
  deleteMany(args: {
    where: { identifier: { in: string[] } };
  }): Promise<unknown>;
}

function key(kind: "fail" | "lock", email: string): string {
  const digest = createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");
  return `login-${kind}:${digest}`;
}

/** Minutes left on a lock, or 0 when sign-in is allowed. */
export async function lockMinutesLeft(
  store: VerificationStore,
  email: string,
  now = new Date(),
): Promise<number> {
  const lock = await store.findFirst({
    where: { identifier: key("lock", email), expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
  if (!lock) return 0;
  return Math.max(
    1,
    Math.ceil((lock.expiresAt.getTime() - now.getTime()) / 60000),
  );
}

/** Records a wrong password; returns true when this failure locks the email. */
export async function recordFailure(
  store: VerificationStore,
  email: string,
  now = new Date(),
): Promise<boolean> {
  const failKey = key("fail", email);
  const current = await store.findFirst({
    where: { identifier: failKey, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
  const count = (current ? Number(current.value) || 0 : 0) + 1;
  if (current) {
    await store.update({
      where: { id: current.id },
      data: { value: String(count) },
    });
  } else {
    await store.create({
      data: {
        id: randomUUID(),
        identifier: failKey,
        value: "1",
        expiresAt: new Date(now.getTime() + WINDOW_MS),
      },
    });
  }
  if (count < MAX_FAILURES) return false;
  await store.create({
    data: {
      id: randomUUID(),
      identifier: key("lock", email),
      value: "locked",
      expiresAt: new Date(now.getTime() + LOCK_MS),
    },
  });
  await store.deleteMany({ where: { identifier: { in: [failKey] } } });
  return true;
}

/** Clears failures after a successful sign-in. */
export async function clearFailures(
  store: VerificationStore,
  email: string,
): Promise<void> {
  await store.deleteMany({
    where: { identifier: { in: [key("fail", email)] } },
  });
}
