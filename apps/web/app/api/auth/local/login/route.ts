// Local account login (TEMPORARY dev-only — see lib/local-auth.ts).
//
// POST { email, password } checks the local JSON store and logs the user
// in (sets the demo + identity cookies). Wrong email and wrong password
// intentionally return the same generic message, so the response never
// reveals whether an email has an account.
import { auth } from "../../../../../auth/server";
import { guestJson } from "../../../../../lib/guest";
import {
  isLocalAuthEnabled,
  setLocalSession,
  validateLocalAccountInput,
  verifyLocalUser,
} from "../../../../../lib/local-auth";

const GATE_OFF_MESSAGE =
  "Local accounts are not enabled on this server. Set LOCAL_AUTH_ENABLED=true to enable them.";

const SIGNED_IN_MESSAGE = "You are already signed in.";

const INVALID_MESSAGE = "Invalid email or password.";

export async function POST(request: Request) {
  if (!isLocalAuthEnabled())
    return guestJson({ message: GATE_OFF_MESSAGE }, 403);
  // A failed session lookup (no backend/DB in local mode) is not proof
  // of a real session — login still works with dummy env, exactly as
  // the guest login does.
  const session = await auth.api
    .getSession({
      headers: request.headers,
      query: { disableCookieCache: true },
    })
    .catch(() => null);
  if (session) return guestJson({ message: SIGNED_IN_MESSAGE }, 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return guestJson({ message: INVALID_MESSAGE }, 401);
  }
  const validated = validateLocalAccountInput(
    (body ?? {}) as { name?: unknown; email?: unknown; password?: unknown },
    false,
  );
  if ("error" in validated)
    return guestJson({ message: INVALID_MESSAGE }, 401);

  const user = await verifyLocalUser(
    validated.value.email,
    validated.value.password,
  );
  if (!user) return guestJson({ message: INVALID_MESSAGE }, 401);

  await setLocalSession(user);
  return guestJson({ ok: true });
}
