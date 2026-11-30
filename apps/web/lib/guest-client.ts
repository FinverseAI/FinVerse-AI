// Client-safe guest constants — no server imports, so client components
// (e.g. the market AI dock) may import this module. lib/guest.ts
// (server-only) re-exports these so the cookie name/value stay defined
// in exactly one place.
export const GUEST_COOKIE_NAME = "finverse-guest";

// Fixed cookie value. It is not a credential: the cookie is only
// trusted when GUEST_LOGIN_ENABLED=true, so the value alone grants
// nothing on a server where the gate is off.
export const GUEST_COOKIE_VALUE = "guest-demo";
