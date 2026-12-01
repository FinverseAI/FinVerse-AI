# Local accounts (temporary, dev-only)

Until Google OAuth is set up, users can create an account on the spot
from the login / sign-up pages: name + email + password.

- Accounts are stored in `local-users.json` in this folder (created on
  the first signup). Passwords are scrypt-hashed, salted per user.
- The file is gitignored — never commit it, and never copy it anywhere
  public.
- A local account gets the same sample data as the guest demo, read-only.
  Nothing the account does is saved.
- On a hosted preview (e.g. Render) the file is ephemeral: accounts do
  not survive a redeploy. Set `LOCAL_AUTH_ENABLED=true` on the preview
  to turn local accounts on there.
- In local development local accounts are on automatically while Google
  OAuth is not configured. In production they are off unless explicitly
  enabled.
- To reset all local accounts, sign out and delete `local-users.json`.
- When Google OAuth is configured, turn this off
  (`LOCAL_AUTH_ENABLED=false`), delete `local-users.json`, and remove the
  local-auth code (`lib/local-auth.ts`, `app/api/auth/local/`, and the
  email form in `auth/auth-form.tsx`).
