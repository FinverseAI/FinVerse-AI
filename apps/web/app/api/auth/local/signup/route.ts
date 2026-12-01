// Local account signup (TEMPORARY dev-only — see lib/local-auth.ts).
//
// POST { name, email, password } creates an account in the local JSON
// store and logs the user straight in (sets the demo + identity
// cookies). Fails closed when local auth is off, and refuses when a real
// better-auth session already exists, so a signed-in user can never end
// up shadowed by a local cookie minted over their real session.
import { auth } from "../../../../../auth/server";
import { guestJson } from "../../../../../lib/guest";
import {
  createLocalUser,
  isLocalAuthEnabled,
  setLocalSession,
  validateLocalAccountInput,
} from "../../../../../lib/local-auth";

const GATE_OFF_MESSAGE =
  "Local accounts are not enabled on this server. Set LOCAL_AUTH_ENABLED=true to enable them.";

const SIGNED_IN_MESSAGE = "You are already signed in.";

export async function POST(request: Request) {
  if (!isLocalAuthEnabled())
    return guestJson({ message: GATE_OFF_MESSAGE }, 403);
  // A failed session lookup (no backend/DB in local mode) is not proof
  // of a real session — signup still works with dummy env, exactly as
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
    return guestJson({ message: "Invalid request." }, 400);
  }
  const validated = validateLocalAccountInput(
    (body ?? {}) as { name?: unknown; email?: unknown; password?: unknown },
    true,
  );
  if ("error" in validated)
    return guestJson({ message: validated.error }, 400);

  const created = await createLocalUser(validated.value);
  if ("error" in created)
    return guestJson({ message: created.error }, created.status);

  await setLocalSession(created.user);
  return guestJson({ ok: true });
}
