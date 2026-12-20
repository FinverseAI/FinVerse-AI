# FinVerse AI

**AI-powered personal finance + stock market intelligence — the LLM reasons, the code calculates.**

FinVerse AI is a unified financial-intelligence platform built for Indian users. It combines a personal-finance workspace (income, expenses, budgets, bills, goals, wallet) with a stock-market intelligence module (live quotes, portfolio tracking, screeners, indicators), and connects the two with an AI layer that explains your own numbers — every figure computed deterministically in code, every AI answer re-checked against that evidence before it reaches you.

🌐 **Live demo:** https://finverse-eelh.onrender.com — try the guest demo, or create an account with email/password or Google.

> Built as a B.Tech major project at Graphic Era Hill University (Team CSE27-079).

## Highlights

- **One account, every device** — sign up with email/password or Google; your data lives in Neon Postgres and syncs across phone and web.
- **Guest demo** — explore the full product with sample data, no sign-up needed.
- **Investment Readiness score (0–100)** — a cross-module score combining cash-flow health and portfolio risk, with an AI explanation grounded in the underlying factors.
- **Honest by design** — delayed quotes are labelled delayed, demo payments are labelled demo, stale data is marked stale. No invented numbers, anywhere.

## Module 1 — Personal finance

- Monthly income, category budgets with exact paise allocation, and spending pace tracking
- Transactions with search and weekly/monthly/custom analysis
- Bills with due-date reminders (a notification bell in the top bar), overdue states, and bill funding
- Savings goals with contributions, pace tracking, and milestones
- Wallet with a full ledger — balance is always the derived sum of signed entries
- Dashboard with cash-flow development, account snapshot, and AI insights
- Settings with data export (JSON/CSV) and account deletion — refused while the wallet still holds money

## Module 2 — Stock & investment intelligence

- Live market overview: indices, gold/silver, Market Mood Index (FinVerse's own formula), breadth, movers, and market news
- Stock pages with charts, indicators (SMA/EMA/RSI/MACD, Bollinger, Stochastic), fundamentals, financials, peers, dividends, and earnings
- Portfolio tracking: holdings, allocation, day P&L, gain/loss, XIRR/CAGR, concentration, benchmark comparison, and CSV statement export
- Screener, watchlists with price alerts, sector pages, and mean-variance portfolio optimization
- Market data from Yahoo Finance (15-minute delayed, cached, stale-marked)

FinVerse is a tracking and intelligence tool — it does not execute stock trades. Real trades require a SEBI-registered broker and a demat account.

## AI / LLM layer

The core principle: **the LLM reasons, the code calculates.**

- Deterministic code computes every number; the hosted LLM only explains, compares, and answers questions over that computed evidence
- A guardrail re-checks every number in an AI answer against the evidence before display
- Retrieval (pgvector embeddings) grounds answers in filings, news, and your own data
- Natural-language stock screener, readiness explanations, and an in-app AI assistant
- An AI companion (NVIDIA Nemotron via OpenRouter) that sends daily briefings, bill and goal nudges, spending alerts and holding moves, remembers facts you approve, and falls back to another model when one fails ([details](docs/ai-companion.md))
- An evaluation harness measures grounding, self-consistency, quality, latency, and cost

The AI layer explains your numbers and market data — it does not give personalised investment advice.

## Payments

- Cashfree integration built end-to-end: server-side order creation, webhook HMAC signature verification, idempotency, amount-mismatch protection, wallet ledger credits, goal contributions, bill funding, refunds with exact reversals, and Pro subscription (₹99/month) lifecycle
- A clearly-labelled **demo payment gateway** behind the `MOCK_PAYMENTS_ENABLED` flag powers the presentation/demo flow: demo checkout writes through the same ledger and shows in payment history with a visible "Demo" tag — no real money moves
- Honest status: live Cashfree payments are pending merchant-profile activation, so no real-money transaction has been processed yet

## Tech stack

| Layer    | Technology                                                              |
| -------- | ----------------------------------------------------------------------- |
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4                       |
| Backend  | NestJS, Prisma 6                                                        |
| Database | Neon Postgres (with pgvector for retrieval)                             |
| Auth     | Better Auth — email/password, Google OAuth, guest demo                  |
| AI       | Hosted LLM via OpenRouter (provider-switchable), embeddings for RAG     |
| Payments | Cashfree (orders, subscriptions, refunds, payouts) + demo gateway flag  |
| Tooling  | Turborepo + npm workspaces monorepo, Jest, ESLint, Prettier, TypeScript |
| Hosting  | Render (combined web + backend service)                                 |

## Project structure

| Location                     | Responsibility                                                     |
| ---------------------------- | ------------------------------------------------------------------ |
| `apps/web/app/(module-one)`  | Landing, auth, onboarding, dashboard, goals, bills, settings       |
| `apps/web/app/(module-two)`  | Market overview, stock, portfolio, screener, sector routes         |
| `apps/web/auth`              | Better Auth setup, session/profile guards, auth UI                 |
| `apps/web/lib`               | Profile contracts, calculations, same-origin API forwarding        |
| `apps/backend/src/profile`   | Profile, goals, plans — validated writes in DB transactions        |
| `apps/backend/src/activity`  | Transactions and bill reminders                                    |
| `apps/backend/src/market`    | Market data, holdings, watchlists, portfolio math, alerts          |
| `apps/backend/src/payments`  | Cashfree orders/subscriptions/refunds, wallet ledger, demo gateway |
| `apps/backend/src/ai`        | LLM provider, tools, prompts, numeric guardrail                    |
| `apps/backend/src/rag`       | Retrieval: embeddings, chunking, news, screener                    |
| `apps/backend/src/readiness` | Investment Readiness score                                         |
| `apps/backend/src/eval`      | AI evaluation harness                                              |
| `apps/backend/prisma`        | Schema and migration history                                       |
| `packages`                   | Shared lint and TypeScript configuration                           |

The browser calls Next.js `/api/*` routes; Next forwards cookies to NestJS, which verifies the session with Better Auth and derives the user ID server-side. Both apps share the same PostgreSQL database and schema. Financial responses are private and uncached.

## Getting started

Requirements: Node.js 24+, npm 11+, a Neon Postgres database.

```bash
npm ci
cp apps/web/.env.example apps/web/.env
cp apps/backend/.env.example apps/backend/.env
```

Fill in the environment files (see below), then:

```bash
npm run db:generate --workspace backend
npm run db:migrate --workspace backend
npm run dev
```

Open http://localhost:3000 — the web app runs there, NestJS listens on port 3001.

### Environment variables

| Variable                              | App            | Purpose                                               |
| ------------------------------------- | -------------- | ----------------------------------------------------- |
| `DATABASE_URL`                        | Both           | Pooled Neon connection string (same DB/schema)        |
| `DIRECT_URL`                          | Backend/Prisma | Direct Neon connection string for migrations          |
| `BETTER_AUTH_URL`                     | Both           | Browser-facing web origin                             |
| `BETTER_AUTH_SECRET`                  | Web            | Random secret, at least 32 characters                 |
| `GOOGLE_CLIENT_ID` / `_CLIENT_SECRET` | Web            | Google OAuth credentials (optional)                   |
| `BACKEND_URL`                         | Web            | API address; on Render the private `host:port`        |
| `PORT`                                | Backend        | Listening port (default 3001)                         |
| `RESEND_API_KEY` / `BREVO_API_KEY`    | Web            | Email provider for verification and reset emails      |
| `EMAIL_FROM`                          | Web            | Sender, e.g. `FinVerse <no-reply@your-domain>`        |
| `GUEST_LOGIN_ENABLED`                 | Web            | Enables the guest demo                                |
| `MOCK_PAYMENTS_ENABLED`               | Both           | Enables the labelled demo payment gateway             |
| `OPENROUTER_API_KEY`                  | Backend        | Hosted LLM access (AI falls back honestly without it) |
| `LLM_MODEL_COMPANION`                 | Backend        | Companion model (default Nemotron 3 Super)            |
| `LLM_MODEL_FALLBACK`                  | Backend        | Fallback model, or `none` to turn the fallback off    |
| `COMPANION_CRON_SECRET`               | Backend        | Secret for the optional daily companion run           |
| `MAINTENANCE_CRON_SECRET`             | Backend        | Secret for the daily data-retention job               |
| `CASHFREE_APP_ID` / `_SECRET_KEY`     | Backend        | Cashfree credentials for real payments                |

Never commit `.env` files. Secrets stay server-side.

### Quality checks

```bash
npm run lint
npm run check-types
npm test
npm run format:check
npm run build
```

## Documentation

| Document                                                           | What it covers                                                                      |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| [Architecture and methodology](docs/architecture-methodology.md)   | System design, the deterministic core, the LLM layer, guardrails, readiness formula |
| [Database design](docs/database.md)                                | ER diagrams and every table, generated from the Prisma schema                       |
| [Testing and verification](docs/testing.md)                        | Measured test counts, what each test kind proves, honest limits                     |
| [Security and privacy](docs/security.md)                           | Every control with its source file, and the known gaps                              |
| [Production runbook](docs/runbook.md)                              | Services, health and version checks, Render setup, deploy checklist, incident table |
| [Performance and accessibility](docs/performance-accessibility.md) | Lighthouse and axe-core results, what was fixed, what is still open                 |
| [User testing kit](docs/user-testing/README.md)                    | Consent, task script, SUS questionnaire, observation sheet and scoring script       |
| [AI companion](docs/ai-companion.md)                               | Models, fallback rules, update rules, memory and how to measure it                  |
| [Evaluation write-up](docs/evaluation-writeup.md)                  | How the AI layer was measured, and the results                                      |
| [December 2026 audit](docs/audit-2026-12.md)                       | Findings and fixes, each with its commit                                            |

## Status & roadmap

FinVerse is live and in active development as a university major project. Working today: full personal-finance module, market intelligence, portfolio tracking, AI explanations with guardrails, email/Google/guest auth, and the demo payment flow. The deployment exposes `/api/health`, which reports whether the web app, backend and database are all reachable. In progress: live Cashfree activation for real payments, email verification and password-reset mail, scheduled price-alert evaluation, and final evaluation/report work.

## Team

| Name              | Role                     |
| ----------------- | ------------------------ |
| Sarthak Thapliyal | Respected Group Leader   |
| Ayushman Kothari  | Stock market & portfolio |
| Vidish Bijalwan   | Product demo             |
| Vivek Bartwal     | LLM integration          |

**Guide:** Dr. Prateek Srivastava · Graphic Era Hill University · Team CSE27-079
