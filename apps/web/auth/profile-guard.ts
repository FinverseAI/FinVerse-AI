import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./server";
import { ProfileApiError } from "../lib/profile";
import { getServerProfile } from "../lib/profile-server";
import {
  getGuestSession,
  guestProfileResponse,
  clearGuestCookie,
} from "../lib/guest";
import { cache } from "react";

const getSession = cache(async () => {
  const incoming = await headers();
  try {
    return await auth.api.getSession({
      headers: incoming,
      query: { disableCookieCache: true },
    });
  } catch {
    throw new ProfileApiError("Sign-in is temporarily unavailable.", 503);
  }
});

export async function guardProfile(
  destination: "dashboard" | "market" | "onboarding" | "auth",
) {
  // TEMPORARY dev-only guest login bypass — remove before shipping.
  // The real session is checked FIRST: a stale guest cookie must never
  // shadow a real Google session (and a guest cannot reach /auth/login
  // to recover from that). Only when there is no real session does the
  // guest session apply. In local guest mode there is no backend/DB,
  // so the real-session lookup may throw — the error falls through to
  // the guest check below ONLY when a guest session will actually
  // apply; otherwise it is rethrown so a real outage surfaces instead
  // of silently dropping the user to the login page. getGuestSession()
  // returns null unless GUEST_LOGIN_ENABLED=true, so the bypass is
  // impossible when the gate is off. The demo profile is always
  // onboarding-completed.
  let session: Awaited<ReturnType<typeof getSession>> | null;
  try {
    session = await getSession();
  } catch (error) {
    if (await getGuestSession()) {
      session = null;
    } else if (destination === "auth") {
      // The sign-in page must always render: a session-lookup failure
      // there would lock the user out with an error page and no way
      // to sign in again (9 Dec 2026). Show the form instead.
      return null;
    } else {
      throw error;
    }
  }
  if (session) {
    // A real session was observed: drop any stale guest cookie so it
    // can never shadow this (or a later) real session. Best-effort
    // only — cookies are read-only during a Server Component render
    // (Next throws E1180), so the delete succeeds only when the guard
    // runs in a mutable phase; the cookie is harmless while present
    // because getServerProfile checks the real session first and POST
    // /api/auth/guest refuses to mint one over a real session.
    if (await getGuestSession()) {
      try {
        await clearGuestCookie();
      } catch {
        // Read-only cookies in this render phase: nothing to do.
      }
    }
    let data;
    try {
      data = await getServerProfile();
    } catch (error) {
      if (error instanceof ProfileApiError && error.status === 401) {
        if (destination === "auth") return null;
        redirect("/auth/login");
      }
      if (destination === "auth") {
        // Same lockout guard as above: profile-fetch failures must
        // never block the sign-in page itself — render the form so
        // the user can sign in again instead of an error page.
        return null;
      }
      // A 503 from getServerProfile (backend unreachable — B57) is
      // rethrown on purpose: the route's error boundary renders
      // ProfileError, which shows the service-unavailable state for it
      // instead of a login redirect or the generic error page.
      throw error;
    }
    if (destination === "auth")
      redirect(data.onboarding_completed ? "/dashboard" : "/onboarding");
    if (
      (destination === "dashboard" || destination === "market") &&
      !data.onboarding_completed
    )
      redirect("/onboarding");
    if (destination === "onboarding" && data.onboarding_completed)
      redirect("/dashboard");
    return { user: session.user, data };
  }
  const guest = await getGuestSession();
  if (guest) {
    const data = guestProfileResponse();
    if (destination === "auth")
      redirect(data.onboarding_completed ? "/dashboard" : "/onboarding");
    if (destination === "onboarding") redirect("/dashboard");
    return { user: guest, data };
  }
  if (destination === "auth") return null;
  redirect("/auth/login");
}
