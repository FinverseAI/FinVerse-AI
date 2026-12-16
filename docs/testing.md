# FinVerse AI — Testing and verification

> Measured on 15 December 2026 at commit `f3fcc25` (branch
> `docs/p2-report`). Re-run the commands in [How to run](#how-to-run) to
> refresh the numbers; don't copy them forward without re-measuring.

## Summary

| Suite                                          | Tool             | Files   | Tests     | Result                 |
| ---------------------------------------------- | ---------------- | ------- | --------- | ---------------------- |
| Backend unit and HTTP integration              | Jest + Supertest | 78      | 1,243     | all pass               |
| Backend end-to-end (whole Nest app)            | Jest + Supertest | 1       | 6         | all pass               |
| Web (components, API routes, source contracts) | `node:test`      | 94      | 792       | all pass on Linux (CI) |
| **Total**                                      |                  | **173** | **2,041** |                        |

Every push to `main` and every pull request runs the same checks in
GitHub Actions (`.github/workflows/ci.yml`), in this order: lint, type
check, all tests, Prettier format check, production build, bundle-size
report. A failure in any step fails the run.

## What each kind of test does

- **Unit tests** check pure logic with no I/O: the readiness formula,
  technical indicators (RSI, MACD), amounts in paise, and the AI
  guardrail's number matching on the backend; portfolio maths (XIRR,
  CAGR) in the web suite (`portfolio-math.test.mjs`), where it runs.
- **HTTP integration tests** start the real NestJS controllers with
  Supertest and send real HTTP requests. Authentication, validation,
  status codes and the exact database calls are checked. Prisma is
  replaced by an in-memory stand-in, so these tests don't need a
  database.
- **The end-to-end test** boots the whole `AppModule` (every module,
  guard and pipe) and calls the public routes, including `/api/health`.
- **Web component tests** render React components to HTML with
  `react-dom/server` and check what a user would see: loading, empty,
  error and populated states.
- **Web source-contract tests** read source files and check rules that
  must hold across the codebase, for example: no raw colour values
  outside the design tokens, no text smaller than 11px, animated
  components honour `prefers-reduced-motion`, and every personal
  `localStorage` key is cleared on sign-out.

## Where the backend tests are

| Area                                                  | Test files |
| ----------------------------------------------------- | ---------- |
| AI layer (tools, prompts, guardrail, providers)       | 19         |
| Retrieval (RAG: chunking, embeddings, news, screener) | 11         |
| Market data and portfolio                             | 9          |
| Payments and wallet                                   | 7          |
| AI evaluation harness                                 | 7          |
| Transactions, bills and goals (activity)              | 6          |
| Profile and account                                   | 5          |
| Phone sync                                            | 4          |
| Readiness score                                       | 3          |
| Filings                                               | 3          |
| Configuration                                         | 2          |
| Auth                                                  | 1          |
| App (root, health)                                    | 1          |

## Regression tests for the December 2026 audit fixes

Each bug found in the audit (see [audit-2026-12.md](audit-2026-12.md))
got a test that fails without the fix. For the payment fix this was
checked directly: the test was run with the fix removed and failed.

| Fix                                                                                            | Test                                                                                                     |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| A webhook arriving after the status check had healed the order still applies the wallet credit | `payments.http.spec.ts` — "applies the effect when the status check healed the order before its webhook" |
| A second success on an already-paid order does not apply the effect twice                      | `payments.http.spec.ts` — "does not re-apply the effect for a second success…"                           |
| A wallet debit locks the user row before reading the balance                                   | `payments.wallet.spec.ts` — "locks the user row before reading the balance for a debit"                  |
| Phone-deleted transactions are not listed or editable                                          | `activity.http.spec.ts` — list and update queries include `deleted_at: null`                             |
| Readiness history returns the latest 24 months; scores are filed by IST month                  | `readiness.service.spec.ts` — "readiness score history" block                                            |
| Health check returns 503 when the database is unreachable                                      | `app.controller.spec.ts` — "returns 503 when the database is unreachable"                                |
| Account deletion refuses while the wallet holds money                                          | `profile.delete.spec.ts`                                                                                 |
| Personal browser data is cleared on sign-out                                                   | `personal-storage.test.mjs`                                                                              |

## AI companion tests

| What                                                                                                                                                                    | Test                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Fallback only on 408/429/5xx/network, once, within the time left; never for bad requests, missing key or the fallback model itself; streams only before the first token | `ai.fallback.spec.ts` (24 tests) |
| Every update template passes the guardrail on its own facts, and an invented number fails                                                                               | `companion.rules.spec.ts`        |
| Bill, goal, spending and move rules (thresholds, dedupe keys, cap of 6)                                                                                                 | `companion.rules.spec.ts`        |
| Nemotron rewrites are kept only if they pass the guardrail; errors and a missing key use templates                                                                      | `companion.service.spec.ts`      |
| One run per user per day, also under concurrent requests; duplicates skipped                                                                                            | `companion.service.spec.ts`      |
| Memories scoped to the user; chat saves both turns with the right source label                                                                                          | `companion.service.spec.ts`      |
| Daily-run route refuses a wrong or missing secret                                                                                                                       | `companion.controller.spec.ts`   |
| Web forwarders, guest read-only, bell excludes duplicate bill updates                                                                                                   | `companion.test.mjs`             |

Not covered: live Nemotron output (the tests use stub models).

## What the tests don't cover (honest limits)

- **Only the wallet race runs against a real database.** CI starts a
  throwaway Postgres, applies every migration, and
  `apps/backend/src/payments/wallet.race.spec.ts` fires simultaneous
  debits at one wallet (exactly one of two ₹70 debits, five of ten ₹20
  debits on ₹100 succeed; the balance never goes negative). It is
  skipped when `TEST_DATABASE_URL` is unset, so it doesn't run locally.
  Every other integration test still uses an in-memory Prisma stand-in,
  which proves the right queries are sent, not how Postgres answers.
- **No automated browser tests.** There is no Playwright or Cypress
  suite. User-facing changes were checked by hand in a browser (guest
  demo, light and dark themes, desktop and mobile widths) and on the
  live site after each deploy.
- **Accessibility is checked by hand, not in CI.** Lighthouse and
  axe-core scans of 11 pages are recorded in
  [performance-accessibility.md](performance-accessibility.md), with
  what was fixed and what is still open; nothing re-runs them
  automatically.
- **Live payments are untested with real money.** Cashfree merchant
  activation is pending, so the payment tests use Cashfree's documented
  webhook format with signed test payloads, not real transactions.
- **Tests on Windows show extra failures.** On a Windows checkout,
  Git's CRLF line-ending conversion breaks about 24 web tests that
  compare source text, and 7 more fail on Windows path separators.
  These are environment effects: the same commit passes on Linux in CI.
  Run the web tests on Linux, or check out with
  `git config core.autocrlf false`.

## How CI caught real problems

The pipeline is only useful if its failures are read. Two merges on
14–15 December 2026 failed CI while the site still deployed (Render
does not wait for CI):

1. **Format check failed:** two new test files hadn't been run through
   Prettier.
2. **End-to-end test failed:** the new health check runs `SELECT 1`,
   but the e2e test replaced Prisma with an empty object, so the route
   correctly answered 503. The test double now answers the query.

Both were fixed in commit `f3fcc25`.

## How to run

From the repository root:

```bash
npm ci
npm run db:generate --workspace backend

npm test                 # all three suites, as CI runs them
npm run lint
npm run check-types
npm run format:check
npm run build
```

One suite at a time:

```bash
npm run test --workspace backend                          # unit + HTTP integration
npm run test:e2e --workspace backend -- --runInBand       # end-to-end
npm run test --workspace web                              # web
```
