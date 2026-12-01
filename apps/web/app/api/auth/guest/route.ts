// TEMPORARY dev-only guest login bypass — remove before shipping.
//
// POST sets the guest cookie (the dashboard's "Continue as guest"
// button calls this); DELETE clears it (guest sign-out). Both fail
// closed when GUEST_LOGIN_ENABLED is not "true": POST returns 403 and
// never sets the cookie, so no guest session can exist with the gate
// off. POST also refuses (403) when a real better-auth session already
// exists, so a signed-in user can never end up shadowed by a guest
// cookie minted over their real session.
import { auth } from "../../../../auth/server";
import {
  clearGuestCookie,
  guestJson,
  isGuestLoginEnabled,
  isGuestRequest,
  setGuestCookie,
} from "../../../../lib/guest";
import { clearLocalSession } from "../../../../lib/local-auth";

const GATE_OFF_MESSAGE =
  "Guest login is not enabled on this server. Set GUEST_LOGIN_ENABLED=true to enable the demo.";

const SIGNED_IN_MESSAGE =
  "You are already signed in. Sign out to use the guest demo.";

export async function POST(request: Request) {
  if (!isGuestLoginEnabled())
    return guestJson({ message: GATE_OFF_MESSAGE }, 403);
  // A failed session lookup (no backend/DB in local guest mode) is
  // not proof of a real session — the guest login still works with
  // dummy env, exactly as the guard's fall-through does.
  const session = await auth.api
    .getSession({
      headers: request.headers,
      query: { disableCookieCache: true },
    })
    .catch(() => null);
  if (session) return guestJson({ message: SIGNED_IN_MESSAGE }, 403);
  await setGuestCookie();
  return guestJson({ ok: true });
}

export async function DELETE() {
  // Sign-out clears both demo cookies: a local account also holds the
  // guest cookie (it rides on the demo session), so deleting only the
  // guest cookie would leave the signed local identity behind.
  await clearGuestCookie();
  await clearLocalSession();
  return guestJson({ ok: true });
}

// Fix 7 — the global AI chat sidebar's guest flag. The guest cookie
// is httpOnly, so the client cannot read it — and /api/profile serves
// the guest fixture without a user field, so the profile email cannot
// tell either. This endpoint answers the one question from the
// server's own cookie + env-gate check, so the sidebar disables the
// chat for a real guest instead of guessing. Never cached.
export async function GET(request: Request) {
  return guestJson({ guest: isGuestRequest(request) });
}
