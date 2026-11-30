// Stub for auth/server. The pages only read googleAuthEnabled; the auth
// object itself (better-auth + Prisma) never runs in a render test.
//
// Tests control the session auth.api.getSession reports via
// __setStubSession: null (default) means no real session, any other
// value is reported as the signed-in session. The guest tests use this
// to cover POST /api/auth/guest refusing to mint a guest cookie over a
// real session.
export const googleAuthEnabled = true;

let stubSession = null;

/** Test-only control for the session auth.api.getSession reports. */
export function __setStubSession(session) {
  stubSession = session;
}

export const auth = {
  api: {
    getSession: async () => stubSession,
  },
};
