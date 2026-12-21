# FinVerse AI — Security and privacy controls

> Written 15 December 2026 from the code at that date. Every control
> below names the file that implements it, so it can be checked. The
> [known gaps](#known-gaps) section lists what is *not* done yet.

FinVerse holds people's income, spending, goals and portfolio, so the
design assumes every request could be hostile and every number could be
wrong. The controls are layered: a request has to pass the web app, the
backend and the database rules, and any one of them can refuse it.

## 1. Who is asking: authentication

| Control | Where |
| --- | --- |
| Sign-in uses Better Auth (email/password and Google OAuth). Passwords are handled by Better Auth and never by FinVerse code | `apps/web/auth/` |
| The backend never trusts a user ID sent by the browser. It asks Better Auth for the session behind the cookie and takes the user ID from that answer | `apps/backend/src/auth/session.guard.ts` |
| An expired or missing session gets 401 with "Please log in to continue" | `session.guard.ts` |
| Private pages redirect signed-out visitors to the login page on the server, before any data is sent | `apps/web/auth/profile-guard.ts` |
| The guest demo is read-only: every write from a guest gets 403 "Guest demo is read-only", and guest data is sample data that never touches the database | `apps/web/lib/guest.ts` |

## 2. Is the request genuine: cross-site request forgery

| Control | Where |
| --- | --- |
| Any request that changes data (POST, PUT, DELETE) must come from FinVerse's own origin; anything else gets 403. This is checked twice, by the web forwarder and again by the backend guard | `apps/web/lib/api-server.ts`, `session.guard.ts` |
| Writes must be sent as JSON (415 otherwise), which a plain HTML form on another site can't do | `api-server.ts` |

## 3. Whose data: isolation between users

| Control | Where |
| --- | --- |
| Every query for personal data filters by the user ID taken from the session, including updates and deletes (`where: { id, user_id }`), so one user can't read or change another's rows by guessing IDs | `apps/backend/src/*/…service.ts` |
| Looking up another user's payment order returns 404, not 403, so it doesn't even confirm the order exists | `payments.service.ts` (`orderStatus`) |
| Financial API responses are sent with `Cache-Control: private, no-store`, so no shared cache or browser back-button cache keeps them | controllers and `api-server.ts` |
| Personal data kept in the browser (drafts, saved screens, notes, recent searches) is cleared on sign-out, on account deletion, and when a different person signs in | `apps/web/lib/personal-storage.ts` |

## 4. Money: payments and the wallet

| Control | Where |
| --- | --- |
| Payment amounts are decided on the server; the browser can't set the price | `payments.service.ts` |
| Cashfree webhooks are verified with HMAC-SHA256 over the raw body and timestamp, compared in constant time (`timingSafeEqual`) so the comparison leaks nothing through timing | `apps/backend/src/payments/cashfree.client.ts` |
| A webhook whose amount differs from the order is recorded but not applied | `payments.service.ts` |
| Each Cashfree payment ID can be applied only once (unique key), so a retried webhook can't credit twice | schema + `payments.service.ts` |
| Create requests carry an idempotency key, so a double-click or network retry can't create two orders | `api-server.ts`, `IdempotencyKey` table |
| The wallet balance is never stored; it is the sum of ledger rows, so it can't drift from its history | `wallet.service.ts` |
| A wallet debit locks the user's row first, so two simultaneous debits can't both pass the balance check and overdraw | `wallet.service.ts` (`debitTx`) |
| Money is stored as integer paise, never floating point | schema (`amount_minor`) |

## 5. Secrets and machine-to-machine calls

| Control | Where |
| --- | --- |
| All keys (database, auth secret, Cashfree, LLM) are server-side environment variables; `.env` files are not committed | `README.md`, `.gitignore` |
| Phone devices authenticate with a secret stored only as a scrypt hash, checked in constant time | `apps/backend/src/app-sync/device-secret.ts` |
| The scheduled price-alert job must present a shared secret, checked in constant time | `market.alerts-cron.controller.ts` |
| The daily companion run must present `COMPANION_CRON_SECRET`, checked in constant time; without the secret configured the route answers 503 | `companion/companion.controller.ts` |
| In production the auth URL must be HTTPS (localhost excepted); anything else is rejected with an error | `apps/web/lib/env.ts` |

## 6. The browser: response headers

Every response carries these headers (`apps/web/next.config.js`):

| Header | Value | Protects against |
| --- | --- | --- |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | Downgrade to plain HTTP |
| `Content-Security-Policy` | `script-src 'self' 'nonce-…' 'strict-dynamic' https://sdk.cashfree.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'` (set by `apps/web/proxy.ts` with a fresh nonce per request, built in `apps/web/lib/csp.ts`) | Injected scripts (XSS), clickjacking, `<base>` hijacking, plugins |
| `X-Frame-Options` | `DENY` | Clickjacking (older browsers) |
| `X-Content-Type-Options` | `nosniff` | A file being run as a script it isn't |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Leaking page paths to other sites |
| `Permissions-Policy` | camera, microphone, geolocation off | Pages using devices they don't need |

## 7. The AI layer

| Control | Where |
| --- | --- |
| The model never sees the database. It can only call a fixed set of tools, which read either shared market data or the signed-in user's own data | `apps/backend/src/ai/ai.tools.ts` |
| Every number in an AI answer is checked against the computed evidence before it is shown; each check is logged | `apps/backend/src/ai/` guardrail, `GuardrailCheck` table |
| AI requests are rate-limited per user per minute and have a total time budget | `ai.config.ts`, `ai.service.ts` |
| Companion updates are built by code from the user's own data; the model only rewords them, and a rewrite with any number not in its facts is dropped for the template | `companion/companion.service.ts` |
| The companion remembers only facts the user saves; every fact and the chat history can be viewed and deleted, and are deleted with the account | `companion/`, `CompanionMemory`, `CompanionMessage` |
| A model failure falls back once to a second model; logs name only the models and status code, never prompts or answers | `ai/ai.fallback.ts` |

## 8. Account deletion

A user can delete their account in Settings. The backend refuses while
the wallet still holds money (and says how much), so a balance is never
lost silently. Otherwise the `User` row is deleted and the database
removes everything linked to it: 31 of the 33 foreign keys cascade, and
the other 2 are set to null (see [database.md](database.md)). The browser
data is cleared and the user is signed out.

## 9. Request volume: write rate limit

Every state-changing request (POST, PUT, PATCH, DELETE) that passes
`SessionGuard` counts against a per-user budget of 60 a minute
(`WRITE_RATE_LIMIT_PER_MINUTE` overrides it). Over the budget the API
answers 429 with a plain message. The limit is keyed by the verified
user id, shared across all modules, and uses Upstash Redis when
`UPSTASH_REDIS_REST_URL`/`_TOKEN` are set (in-memory otherwise, which is
correct while the API runs as one instance; set Upstash before
scaling `finverse-api` to more than one). The Cashfree webhook and the
alerts cron do not use `SessionGuard`, so provider retries are never
throttled. Source: `apps/backend/src/auth/session.guard.ts`.

## 10. Dependencies and secrets (week 7)

The CI job `security` runs on every pull request and every push to
`main`, next to the quality checks:

- **Dependency audit.** `npm audit` on production packages; any high or
  critical advisory fails the build unless it is reviewed in
  `security/audit-exceptions.json` with a reason and a review date
  (`scripts/audit-check.mjs`). After the review date it fails again.
  The first run (21 Dec 2026) found two critical issues, both fixed:
  Next.js 16.3.8 (remote code execution in image optimisation and
  `use cache`, upgraded to 16.5.3) and cross-spawn (patched 7.1.2).
  Accepted until 31 Mar 2027: Prisma 6's config loader (deepmerge-ts,
  effect; only reads our own config at build time, fixed by Prisma 7)
  and SheetJS (FinVerse only writes Excel files; the flaws are in
  reading them).
- **Secret scan.** gitleaks over the whole git history
  (`.gitleaks.toml`). Findings are reported by file, line and rule,
  never with the secret itself (`scripts/gitleaks-report.mjs`).

## 11. Account activity log (week 7)

`audit_events` records account creation, sign-ins (browser and device
summary such as "Chrome on Windows"; no IP address), password changes
and resets, two-step sign-in on and off, data exports and payments.
Users see their last 50 events in **Settings → Recent account
activity**, so they can spot a sign-in that was not them. Rows are
part of the data export, deleted with the account, and pruned after
365 days. Writing an event never fails the action it describes.

## 12. Scans of the running site (week 7)

**Actions → ZAP baseline scan** runs OWASP ZAP's passive baseline
against FinVerse's own deployment (the workflow refuses any other
target) and pushes the report to the `security-scan-results` branch.
Findings are fixed, or justified in `.zap/rules.tsv` with a reason.

## Threat model (summary)

| Asset | Threat | Main controls |
| --- | --- | --- |
| Accounts | Password guessing, stolen sessions | Per-IP rate limit and per-account lockout (§1), optional 2FA, signed httpOnly cookies, activity log (§11) |
| Financial records | One user reading another's data | Every query scoped to the session's user id (§3), tests per module |
| Money | Forged or replayed payments | Signed Cashfree webhooks, idempotency keys, ledger checks (§4) |
| Browser | Injected scripts, clickjacking | Nonce CSP with `strict-dynamic`, `frame-ancestors 'none'` (§6) |
| AI answers | Wrong numbers, investment advice | Guardrail with template fallback, advice refusal, daily cost cap (§7) |
| Supply chain | Vulnerable or leaked dependencies, committed keys | Audit gate and secret scan in CI (§10) |
| Personal data | Over-collection, keeping it too long | Data map, consent records, export, deletion, retention job (§8) |

## Known gaps

These are not done, and are worth stating plainly in a review:

- **Styles are not restricted by the CSP.** The landing page's 3D motion
  sets inline style custom properties, which a nonce cannot cover, so
  `style-src` is left open. Scripts, the main injection risk, are
  restricted (section 6).
- **Email verification and password-reset emails are not live yet**
  (listed as in progress in the README).
- **The guest demo is enabled in production** by `GUEST_LOGIN_ENABLED`.
  It is read-only and uses sample data, but code comments still mark it
  as temporary; whether it stays is an open decision.
- **Two dependency advisories are accepted, not fixed** (Prisma 6 and
  SheetJS, §10), until 31 Mar 2027.
- **No independent penetration test** has been done. The controls above
  are checked by unit and integration tests, not by an external audit.
