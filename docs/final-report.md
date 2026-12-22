# FinVerse AI: final readiness report (week 8)

Written 21 December 2026, at the end of the 8-week plan to 90% production
readiness (`FinVerse-AI-plan-to-90-percent.pdf`, 20 December 2026).
Updated 22 December 2026 after week 9 (accessibility, rule learning,
ledger property tests, uptime check).

**How to read the scores.** A metric is at 90% only when every *must* item
in the plan is done **and verified**. Code that exists but has not been
checked counts as not done. The percentages are an engineering judgement
from the code, the tests, CI and live checks. They are not a formal audit,
and they are not the team's rubric marks.

## Summary

| # | Metric | Plan start | Now | At 90%? | What still blocks 90% |
|---|---|---|---|---|---|
| 1 | Accounts | 40% | ~85% | No | Email provider key in Render and one real verification and reset email checked live; 2FA is optional, not yet required for wallet actions |
| 2 | Hosting & reliability | 35% | ~70% | No | Live restarts with 503s seen twice on 22 Dec (cause unknown); no practised database restore, no staging, no load test |
| 3 | Legal & compliance (India) | 30% | ~75% | No | Legal review and a named grievance officer (team) |
| 4 | Payments | 40% | ~85% | No | The ₹1 live payment and refund and the first reconciliation run: done by the team on 21 Dec but the result not yet read, so not verified |
| 5 | AI companion | 60% | ~75% | No | Held-out run not yet executed; no real-account session analysed |
| 6 | Security basics | 75% | ~85% | No | ZAP scan not yet run; no human break-it session; public header rating not recorded |
| 7 | Usability evidence | 20% | ~20% | No | No sessions run yet (kit ready) |
| 8 | Accessibility | 65% | ~88% | No | No NVDA screen-reader pass (needs a person) |
| 9 | Daily convenience | 50% | ~90% | Yes | All *must* items done; SMS parsing (a *should*) not built |
| 10 | Core features | 80% | ~85% | No | 97 "TEMPORARY" guest-demo comments wait on the team's guest-demo decision |
| 11 | Money correctness | 85% | ~92% | Yes | Property tests (2,000 random sequences) and reconciliation; two refund bugs found and fixed in week 9 |

**Overall: 2 of 11 metrics are at 90% (money correctness, daily
convenience), and 4 more are within reach once the team does its part**
(accounts, payments, security, accessibility).
Usability evidence is the largest gap; only real sessions can close it.

## 1. Accounts (~85%)

Done and tested (week 2):
- Password reset by a one-time link valid 30 minutes; a reset signs out
  every session (`apps/web/auth/server.ts`).
- Email verification is sent; unverified accounts can sign in but the API
  refuses wallet top-ups (HTTP test "refuses a wallet top-up until the
  email is verified"). It is deliberately not required to sign in, so
  accounts made before 20 December are not locked out.
- Per-account lockout after repeated wrong passwords, on top of the
  per-IP rate limit (`auth/login-lockout.ts`).
- Optional authenticator-app 2FA.
- Recent account activity, including sign-ins, password and 2FA changes
  (week 7).

Not done: the email provider key is set by the team in Render, and no
real verification or reset email has been checked on the live site in
this report. The plan's *should* item, requiring 2FA for wallet actions,
is not built.

## 2. Hosting & reliability (~75%)

Done: separate web and API services, with `plan: starter` in
`render.yaml`; deploys wait for CI; `/api/version` shows both services' commit
and whether they match; request IDs from web to API; Sentry wired in both
apps (active once `SENTRY_DSN` is set); runbook (`docs/runbook.md`).

Week 9: a free uptime check (`.github/workflows/uptime.yml`) asks
`/api/health` every 10 minutes and fails, so GitHub emails, after two
failures a minute apart. GitHub may run it late and pauses it after 60
days without repository activity; a dedicated uptime service is better.

Seen on 22 December: the API restarted at 10:23 and 11:29 UTC, each time
with a short 503 and Render's "Application loading" page. That page is
what a free-tier instance shows while waking, so check in the Render
dashboard that both services really run on a paid instance (a
`render.yaml` plan only applies when the Blueprint is synced) and look
at the logs for crashes or memory limits around those times.

Not done: a practised Neon restore with its time recorded, a staging
environment and a load test.

## 3. Legal & compliance (~75%)

Done (week 3): drafts of `/legal/privacy`, `/legal/terms` and
`/legal/ai-disclaimer`; consent at sign-up stored with time and policy
version; "Export my data"; retention job; data map generated from the
schema (`docs/data-map.md`, checked in CI); the advice boundary with a
30-question red-team set that CI must pass; names and emails never sent
to the AI provider (tested).

Blocking 90%: the pages say "Draft for review" until a qualified reviewer
reads them, and the grievance officer is still to be named. Only the team
can do this.

## 4. Payments (~85%)

Done:
- Every state handled and tested: success, failure, abandoned checkout,
  delayed webhook, duplicate webhook (`payments.http.spec.ts`).
- Week 8 found and fixed a real gap: a successful retry after a failed
  UPI attempt on the same checkout used to be ignored, because the
  failure had already marked the order FAILED. Cashfree kept the money
  and the wallet was never credited. A success now settles a FAILED
  order, and the status check and sweeper heal FAILED to PAID when
  Cashfree reports PAID.
- Stuck-order sweeper every 15 minutes and daily reconciliation
  (`reconciliation.service.ts`, `reconciliation.checks.ts`), recorded in
  `reconciliation_runs` and reported to Sentry. 19 tests for the rules,
  the sweeper and the maintenance secret, plus 5 webhook edge-case tests.
- Refunds write ledger reversals; reconciliation checks every successful
  refund was reversed.

Week 9 found two more refund bugs with property tests, both fixed:
- A top-up could be refunded after the money was spent (top up ₹500,
  fund a goal from the wallet, refund the top-up: the bank returned ₹500,
  the goal stayed funded, the wallet went to −₹500). A wallet top-up is
  now refundable only while that money is still in the wallet, checked
  at request and again at confirm with the user row locked.
- With several partial refunds on one payment, only the first was taken
  out of the wallet. Each partial refund now reverses its own share,
  capped at what the payment credited.

Blocking 90%: reading the result of the ₹1 live payment and refund and
of the first reconciliation run (runbook section 8). The team reported
doing both on 21 December; their result has not been checked yet.

## 5. AI companion (~75%)

Done: per-user daily cost cap (90 calls and 200,000 tokens) falling back
to the checked template (week 5); advice-boundary red-team set in CI;
held-out evaluation built (25 generated profiles, 10 new questions, 4
repeats, 3 models), never overlapping the tuning set (week 7).

Blocking 90%: the held-out run itself (GitHub Actions → "AI held-out
evaluation", needs the `OPENROUTER_API_KEY` repository secret, about
US$1), and a session with real accounts whose live pass rate is read from
`guardrail_checks`. Results will be written into
`docs/evaluation-writeup.md` as measured, including any model below 90%.

## 6. Security basics (~85%)

Done: 2FA; npm audit gate and gitleaks secret scan on every push (week 7),
with 4 reviewed exceptions that expire on 31 March 2027; Next.js upgraded
past two critical advisories; account activity log; threat model in
`docs/security.md`; ZAP baseline workflow built.

Not done: the ZAP run (GitHub Actions → "ZAP baseline scan"); a human
break-it session; a public security-header rating recorded.
`style-src` stays open on purpose: the interface sets motion through
inline style properties, which a nonce cannot cover (`apps/web/lib/csp.ts`).

## 7. Usability evidence (~20%)

The testing kit is ready (`docs/user-testing/`: consent, script,
observation sheet, SUS questionnaire, scoring script). No sessions have
been run, so there is no task success rate or SUS score to report.
Invite-only sign-up and in-app feedback are ready for the beta (week 5).

## 8. Accessibility (~80%)

Done: axe (WCAG 2.1 A/AA) on 10 pages in CI plus the open feedback and
import dialogs; zero serious or critical issues at merge; the contrast and
heatmap label fixes (week 4).

Week 9: "View … as a table" on the data charts (price history,
portfolio vs NIFTY 50, monthly net flow, readiness trend and surplus
rate), a native `<details>` toggle that needs no script. The allocation
donut already lists every share in its legend. New browser tests check
11 pages at 320 px (400% zoom) and 640 px (200% zoom) for sideways
scrolling; they found and fixed three overflows (a landing glow, the
filter pills on transactions and bills, and the stat numbers on goals).

Not done: an NVDA pass through the test tasks, which needs a person.

## 9. Daily convenience (~85%)

Done (week 6): CSV import with column mapping, preview and duplicate
detection, tested against a real database in CI; recurring transactions
added automatically, at most once per date; installable app with an
offline page that never caches money data; categorisation rules the user
can manage (`/transactions/rules`), applied on import.

Week 9: after a category correction, FinVerse offers "Always categorise
<merchant> as <category>?" with one tap; nothing is created silently.

Not done: SMS parsing (a *should*). Account Aggregator bank sync stays
out of scope.

## 10. Core features (~85%)

Done: 14 Playwright browser tests in CI, including sign-up → onboarding →
transaction → import → recurring rule → advice refusal → feedback →
export → delete account.

Blocking 90%: the team's decision on whether the guest demo stays; 97
"TEMPORARY" comments mark its code.

## 11. Money correctness (~90%)

Done: wallet debits locked against races, with a real-Postgres race test
in CI; the daily check that every wallet balance (ledger sum) is not
negative and that every credit belongs to exactly one paid order; and
(week 9) property tests: 2,000 seeded random sequences of 40 top-ups,
webhook retries, spends, payouts and full or partial refunds through the
real wallet service, checking after every step that the balance equals
the ledger sum and an independent model and is never negative. They
found the two refund bugs above.

## What the team needs to do, in order

1. Share the result of the ₹1 payment and refund and of the first
   reconciliation run (runbook section 8), and check in Render why the API
   restarted on 22 December and that both services are on a paid plan.
2. Run the "AI held-out evaluation" and "ZAP baseline scan" workflows.
3. Set the email provider key and send one real verification and reset
   email.
4. Run the 8 user-testing sessions with made-up numbers only.
5. Legal review of the three pages and a named grievance officer.
6. Decide whether the guest demo stays.
