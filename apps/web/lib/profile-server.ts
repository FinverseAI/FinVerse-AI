import "server-only";
import { headers } from "next/headers";
import { auth } from "../auth/server";
import { readProfileResponse, ProfileApiError } from "./profile";
import { backendApiUrl } from "./env";
import { getGuestSession, guestProfileResponse } from "./guest";

export async function getServerProfile() {
  let response: Response;
  try {
    const incoming = await headers();
    // TEMPORARY dev-only guest demo — remove before shipping. The
    // real session is checked FIRST: a stale guest cookie must never
    // shadow a real Google session, so the guest fixture only applies
    // when there is no real session. A failed session lookup (no
    // backend/DB in local guest mode) is not proof of a real session,
    // so it falls through to the guest check; the guard is the
    // authority on surfacing real-session errors.
    const session = await auth.api
      .getSession({ headers: incoming, query: { disableCookieCache: true } })
      .catch(() => null);
    if (!session && (await getGuestSession())) return guestProfileResponse();
    response = await fetch(backendApiUrl("/api/profile"), {
      headers: { cookie: incoming.get("cookie") ?? "" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    // A network failure (backend down, DNS) is a service outage, not a
    // caller bug: surface it as a 503 ProfileApiError so the guard
    // renders the service-unavailable state instead of letting a raw
    // fetch exception reach the generic error page.
    throw new ProfileApiError(
      "The account service is unavailable. Please try again.",
      503,
    );
  }
  return readProfileResponse(response);
}
