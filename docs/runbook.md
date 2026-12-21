# FinVerse runbook

How FinVerse runs in production, how to deploy it, and what to do when
something breaks. Written 20 Dec 2026 (week 1 of the production plan).

## 1. What runs where

| Service        | Render type      | Reachable from  | Runs                         | Health check       |
| -------------- | ---------------- | --------------- | ---------------------------- | ------------------ |
| `finverse`     | Web service      | The internet    | Next.js web app (`apps/web`) | `/api/health/live` |
| `finverse-api` | Private service  | Only `finverse` | NestJS API (`apps/backend`)  | none (private)     |
| Neon Postgres  | Managed database | Both services   | Data, with pgvector          | —                  |

- Browsers, Cashfree webhooks and cron calls only ever reach `finverse`.
  The web app forwards them to the API over Render's private network.
- `BACKEND_URL` on `finverse` is the API's private `host:port`. In the
  Blueprint it comes from `fromService`; the web app accepts it without
  `http://`.
- Database migrations run once per API deploy, in its pre-deploy step
  (`npm run db:migrate --workspace backend`). If a migration fails, the new
  API version never starts and the old one keeps serving.

## 2. Checks anyone can run

| URL                | Meaning                                                                |
| ------------------ | ---------------------------------------------------------------------- |
| `/api/health/live` | The web app is up. Never calls the API, so API restarts don't fail it. |
| `/api/health`      | Deep check: web, API and database, each `ok` or the reason it failed.  |
| `/api/version`     | Commit of the web app and of the API, and `inSync`.                    |

After a deploy, `/api/version` must show the new commit for both services
and `"inSync": true`. If they differ, one service is still deploying or
its deploy failed; look at that service's Events tab.

Every API response carries an `X-Request-Id` header. When a user reports
an error, ask for it (or find it in the browser's network tab) and search
for it in the `finverse-api` logs: each request is one JSON line with
method, path (no query string), status and duration.

## 3. One-time setup in Render (done by a team member, not in code)

Do these in order. Nothing here needs an API key in chat or in the repo.

1. **Pick the plan.** Private services, pre-deploy commands and always-on
   instances need a paid instance type. `starter` is the smallest.
2. **Create the services.**
   - If `finverse` was created from the Blueprint: open **Blueprints →
     FinVerse → Sync**. Render shows the new `finverse-api` service and asks
     for every `sync: false` value.
   - If `finverse` was created by hand: **New → Private Service**, same
     repository, branch `main`, name `finverse-api`, and copy the build,
     pre-deploy and start commands from `render.yaml`.
3. **Move the API's secrets.** From the old `finverse` Environment tab,
   copy these to `finverse-api` (they belong to the API now):
   `DATABASE_URL`, `DIRECT_URL`, `OPENROUTER_API_KEY`, `CASHFREE_APP_ID`,
   `CASHFREE_SECRET_KEY`, `CASHFREE_ENV`, `COMPANION_CRON_SECRET`, and if
   set: `ALERTS_CRON_SECRET`, `UPSTASH_REDIS_REST_URL`,
   `UPSTASH_REDIS_REST_TOKEN`, every `LLM_MODEL_*`, `LLM_PROVIDER`,
   every `CASHFREE_PAYOUT_*`, `CASHFREE_PRO_PLAN_ID`,
   `WRITE_RATE_LIMIT_PER_MINUTE`, `MOCK_PAYMENTS_ENABLED`.
   Set `BETTER_AUTH_URL` on the API to the public web address.
4. **Point the web app at the API.** On `finverse`, set `BACKEND_URL` to
   the API's internal address shown on the `finverse-api` page (for example
   `finverse-api:10000`). Keep `DATABASE_URL` on the web app too: sign-in
   (Better Auth) reads the database directly. Remove the API-only secrets
   from `finverse` once the API works, so each secret lives in one place.
5. **Change the web health check** to `/api/health/live`
   (`finverse` → Settings → Health Check Path).
6. **Wait for CI before deploying.** On both services: Settings → Build &
   Deploy → Auto-Deploy → **After CI checks pass**.
7. **Error tracking (optional).** Create a free Sentry account and one
   project (platform: Node.js). Copy its DSN into `SENTRY_DSN` on **both**
   services. Without it, Sentry stays off. Only server errors are sent,
   with no user details, cookies, request bodies, query strings, AI
   content or stack variables (`apps/*/sentry*` and `instrument.ts`).
8. **Account emails (week 2).** Create a Resend or Brevo account and verify
   the sending domain there. On **`finverse`** (the web app sends these
   emails, not the API) set **one** of `RESEND_API_KEY` or `BREVO_API_KEY`,
   plus `EMAIL_FROM` (for example `FinVerse <no-reply@your-domain>`).
   Without them, sign-up still works, and the Forgot password page says
   reset emails aren't switched on yet.
9. **Check it:** open `/api/version` and `/api/health` on the live site.

## 4. Deploy checklist

1. Work on a branch; CI must be green on it.
2. Merge to `main`. Render waits for CI on `main`, then deploys both
   services (the API runs its migrations first).
3. Open `/api/version`: both commits are the new one, `inSync: true`.
4. Open `/api/health`: web, backend and database `ok`.
5. Click through the guest demo: dashboard, market, goals, companion.
6. Don't deploy in the hour before a demo or viva.

## 5. When something breaks

| Symptom                                  | Likely cause                                  | What to do                                                                                                         |
| ---------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `/api/health` says backend unreachable   | API down, restarting, or `BACKEND_URL` wrong  | `finverse-api` → Events and Logs. Check `BACKEND_URL` matches the API's internal address.                          |
| `/api/health` says database failed       | Neon paused, out of quota, or bad credentials | Neon console: project status and usage. Check `DATABASE_URL` on both services.                                     |
| API deploy failed at pre-deploy          | A migration failed                            | Read the pre-deploy log. Fix the migration on a branch; the old API keeps serving meanwhile.                       |
| `inSync: false` for more than 10 minutes | One service's deploy failed or is stuck       | That service's Events tab; redeploy the last good commit if needed (**Manual Deploy → Deploy a specific commit**). |
| Users see 429 "too many requests"        | Write rate limit (60/min per user)            | Expected for bursts. If real users hit it, raise `WRITE_RATE_LIMIT_PER_MINUTE` on the API.                         |
| AI answers fall back to templates        | `OPENROUTER_API_KEY` missing or no credit     | Check the AI status page and the OpenRouter balance.                                                               |
| A user quotes an error ID                | —                                             | Search Sentry and the `finverse-api` logs for that `X-Request-Id`.                                                 |
| Sentry shows a new error                 | A crash in web or API code                    | Open the event: route, release (commit) and request ID. Reproduce on a branch with a test, then fix.               |

**Rolling back:** each service has **Manual Deploy → Deploy a specific
commit**. Roll back the API first if a migration is involved; migrations
are forward-only, so a rollback must not depend on a dropped column.

## 6. Secrets

- Secrets live only in Render's Environment tabs and in local `.env` files
  that are never committed.
- Never paste a key into chat, an issue or a commit. If one leaks, revoke
  it at the provider first, then set the new value in Render.
- `COMPANION_CRON_SECRET` is generated by Render; the scheduler that calls
  `POST /api/companion/run-daily` sends it as `X-Companion-Cron-Secret`.
- `MAINTENANCE_CRON_SECRET` is generated by Render; the daily retention
  job sends it as `X-Maintenance-Cron-Secret`.

## 7. Privacy operations (week 3)

**Daily retention job.** Deletes data past its retention period (AI
accuracy checks after 180 days, companion updates after 90, companion
messages after 365, expired sign-in links, old replay keys). Account data
is never touched. Set it up once:

1. Render → **New → Cron Job**, same repository, schedule `30 21 * * *`
   (03:00 IST).
2. Command:
   `curl -fsS -X POST -H "X-Maintenance-Cron-Secret: $MAINTENANCE_CRON_SECRET" "$BACKEND_URL/api/maintenance/retention"`
   with `MAINTENANCE_CRON_SECRET` copied from `finverse-api` and
   `BACKEND_URL` set to the API's internal address with `http://` in front
   (for example `http://finverse-api:10000`).
3. The response lists how many rows each table lost. A 503 means the
   secret is not set on the API.

**Data map.** `docs/data-map.md` is generated from the schema by
`node scripts/data-map.mjs`. A new table fails CI until it is mapped
(what it holds, why, how long, who receives it). Update the privacy
notice (`apps/web/app/legal/privacy`) when the map changes.

**Policy changes.** When the privacy notice or terms change in a way users
must accept, change `POLICY_VERSION` in both
`apps/web/lib/legal.ts` and `apps/backend/src/privacy/privacy.constants.ts`
(a test checks they match). Everyone is asked to accept on their next
visit.

**Before public launch (team):** a qualified reviewer reviews
`/legal/privacy`, `/legal/terms` and `/legal/ai-disclaimer`; then set
`LEGAL_REVIEWED = true` and fill in `GRIEVANCE` in `apps/web/lib/legal.ts`.

### Personal data breach response

A breach is any unauthorised access to, or loss or disclosure of,
personal data: a leaked database URL or key, a bug showing one user's
data to another, a lost laptop with a database dump.

1. **Contain (first hour).** Revoke the leaked key or rotate the database
   password in Neon, take the affected route down or roll back (section
   5), and keep the logs: do not delete evidence.
2. **Assess.** Which users, which data (use `docs/data-map.md`), since
   when, and is it still happening. Sentry and the request IDs in Render's
   logs show which requests were affected.
3. **Record.** Start a private incident note: time found, who found it,
   what happened, users and data affected, actions taken with times.
4. **Notify.** The DPDP Act 2023 requires telling the Data Protection
   Board of India and every affected user. The legal reviewer confirms
   the deadlines and format in the DPDP Rules before launch; until then,
   notify as soon as the facts in step 2 are known. Tell users plainly
   what happened, what data, what we did, and what they should do (for
   example, change their password).
5. **Fix and review.** Fix the cause, add a test that would have caught
   it, and record the lesson in `docs/audit-2026-12.md`.

## 8. Payments operations (week 8)

Two scheduled jobs on the API keep payments honest. Both use the same
`MAINTENANCE_CRON_SECRET` header as the retention job and are reachable
only on Render's private network.

**Stuck-order sweeper, every 15 minutes.** Real (non-demo) orders still
`PENDING`/`ACTIVE` 15 minutes after creation, and at most 7 days old, are
asked about at Cashfree. A paid one is marked `PAID` and gets its wallet
credit, goal contribution or bill funding; an expired one is closed. A
lost webhook never leaves money in limbo. Orders still open after 24 hours
are reported.

1. Render → **New → Cron Job**, same repository, schedule `*/15 * * * *`.
2. Command:
   `curl -fsS -X POST -H "X-Maintenance-Cron-Secret: $MAINTENANCE_CRON_SECRET" "$BACKEND_URL/api/maintenance/payments/sweep"`

**Daily reconciliation.** Checks the last 35 days: every paid order has
exactly one successful payment of the right amount and exactly its effect
(one wallet credit, one goal contribution, a funded bill); no wallet
credit without a paid order; every successful refund was reversed; no
wallet balance is negative; and orders settled in the last 3 days agree
with Cashfree's own status (at most 50 calls).

1. Render → **New → Cron Job**, schedule `0 22 * * *` (03:30 IST, after
   retention).
2. Command:
   `curl -fsS -X POST -H "X-Maintenance-Cron-Secret: $MAINTENANCE_CRON_SECRET" "$BACKEND_URL/api/maintenance/payments/reconcile"`

Both jobs write one row to `reconciliation_runs` (kept 365 days) and
return a JSON summary. When a run finds issues it logs an error and sends
a Sentry event with the issue codes and counts only; the order ids are in
the stored row. Issues name orders by id and users by a short hash, never
by name or email.

**Reading a run** (Neon SQL editor):

```sql
select kind, ran_at, checked, issue_count, ok, issues
from reconciliation_runs order by ran_at desc limit 10;
```

| Code | Meaning | What to do |
|---|---|---|
| `paid_without_payment` | Order PAID, no successful payment row | Check the order in the Cashfree dashboard; a webhook was lost before the sweeper existed |
| `amount_mismatch` | Payment amount differs from the order | Refund the payment in Cashfree; investigate who changed the amount |
| `missing_effect` | Paid, but the credit, contribution or bill funding is missing | Open the order's status in the app (`GET /api/payments/<order>/status`) or wait for the webhook retry; if still missing, apply it by hand and note it |
| `duplicate_effect` | Credited or added twice | Remove the extra row by hand; report a bug |
| `effect_amount_mismatch` | Wallet credit differs from the payment | Correct the ledger with a reversal entry; report a bug |
| `orphan_credit` | Wallet credit with no paid order | Investigate before anything else: money appeared from nowhere |
| `refund_not_reversed` | Refund succeeded, wallet or goal not reversed | Apply the reversal; report a bug |
| `negative_balance` | A wallet sums below zero | Freeze spending for that user and investigate |
| `gateway_status_mismatch` | Our final status disagrees with Cashfree | Cashfree is the source of truth for money: fix ours |
| `stuck_pending` | Still open after 24 h even after asking Cashfree | Check the order in the Cashfree dashboard |

**The ₹1 live check (after each payments change).**

1. On the live site, sign in with a team account and top up the wallet by
   ₹1 with a real UPI payment.
2. The wallet shows ₹1, Settings → Recent account activity shows the
   payment, and Settings → Billing lists the order as PAID.
3. Request a refund of that payment from Billing and confirm it.
4. When Cashfree confirms, the wallet is back to ₹0 and the refund shows
   as successful.
5. Run the reconciliation job once by hand (the command above) and check
   the result is `"ok": true`.
