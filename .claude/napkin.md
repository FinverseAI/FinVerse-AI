# Napkin — FinVerse-AI

Curated runbook, not a log. Max 10 items per category, highest priority first. Read before every task in this repo.

## Always

- Fix the code first, before plan/infra upgrades. Smallest diff that fully solves it (ponytail full mode).
- Real data only: no fake prices, ratings, counts, testimonials. Yahoo prices are cached + stale-marked, never invented. No fake card chrome either: the balance card's "•••• ••••" + brand-mark circles were invented bank-card imagery, removed 30 Nov.
- Verify by looking: screenshot desktop 1440 + mobile 390 after every UI change, compare against DESIGN.md.
- `npm` here is 10.9.4, repo needs npm ^11.19.1 — use `~/.npm11/bin/npm`. Never run a full `next build` on this box (balloon RAM ~6 GB, OOM risk).
- FinVerse PAT is Contents read/write only — it cannot create PRs. PRs go via GitHub App MCP. PR #5 WAS merged 27 Nov, main contains the dashboard redesign.

## Repo facts

- Monorepo: Next.js 16 web + NestJS 12 backend + Prisma/Neon, Better Auth Google only. Live: finverseaii.netlify.app.
- No `.env` files locally, no OPENROUTER key locally ($0 balance), no DB locally — live AI/DB flows cannot run from this clone.
- Web tests: 227 pass, 0 fail (30 Nov, after `npm ci --workspace=web`). The lane had NO node_modules at all, so the 9 export + 7 next/react failures were all one cause: declared-but-uninstalled deps (jspdf/xlsx were in package.json + lockfile; nothing was missing from package.json). Backend jest cannot run locally (no node_modules).
- Plain-node tests (`test/activity-request.test.mjs`) import source directly with NO tsx-loader: any file they import must use an explicit `.ts` extension on its own imports (extensionless breaks with ERR_MODULE_NOT_FOUND). Precedent: `dashboard/data.ts` imports `lib/market.ts`.
- Guest login: dead `GUEST_LOGIN_ENABLED` flag removed from netlify.toml 30 Nov (no code ever read it). User wants guest kept as a feature, off by default, not in main.
- Tax module: 0 code. FinBERT: not built (lexicon sentiment instead). NSE/BSE feeds 403 from datacenter IPs — use official deep links.

## Garbage — do not ship, delete when cleaning

- Deleted 30 Nov (98 files, ~16.5 MB, staged): `tmp/pdfs`, `docs/project-records`, `output/pdf`, `dashboard-preview/`. `apps/backend/eval/results/eval-results.json` (1.14 MB) is viva evidence: KEEP, never delete. `Vivek_frontend/` (43 static demo files, Pages only) is not ours: leave alone.
- `netlify.toml` dummy DATABASE_URL / BETTER_AUTH_SECRET values.
- Duplicate indicators: DELETED 30 Nov — `apps/web/lib/indicators.ts` is gone; single home is `apps/backend/src/ai/indicators.ts`, served with the history bars. Never re-add a web copy.

## Design

- Tokens locked in DESIGN.md: dark `#141518`, teal accent `#2dd4bf`, hairline borders, tabular ₹ figures. No purple gradients, no glows, no new accent.
- One accent, one bright element per screen. Motion 150–250ms ease-out, state change only.

## UI turnaround 30 Nov

- Em dash banned in all UI copy (R-02 hard gate): reword with comma / period / colon / parens; null placeholders use en dash "–". ~130 sites swept 30 Nov across dashboard + market + `lib/ai.ts`.
- One accent only: purple removed entirely 30 Nov (token, `Tone` union, all usages remapped to teal/green/blue). Never add a second decorative accent; chart series use teal/blue/green/amber/slate.
- DESIGN.md locks: radius cards 12px / buttons 8px, panel padding p-5 (20px) everywhere, motion 150–250ms ease-out state-change only. No entrance choreography on a dashboard: `.enter` + staggered `--delay` removed 30 Nov; `.redraw` / `fill-in` / `bars-in` stay (state change, 250ms). No glass blur on dashboard surfaces: bank-card `blur(16px)` removed 30 Nov; the single modal-backdrop blur is the only allowed blur.
- Budget header totals sum budgeted categories only: the month's overall spend includes unbudgeted categories, so mixing it in fakes "over budget". `BudgetCard` now totals `budgets[].spent`; `monthlySpent` prop deleted.
- Token hygiene: hex lives only inside the two `@theme` blocks in `globals.css`; everything else references tokens or `color-mix()` on them. `--pill-radius` was a duplicate name for `--radius-control` (deleted); `--text-display` was unused at 72px max (deleted); dead `.dashboard-intro` CSS deleted.
- CTAs must be specific: "Get started" / "Explore" banned (R-15); use "Create an account" / "See the workspaces".
- Stale comments lie, and tests assert copy: the portfolio allocation comment claimed "No violet" while the array included purple. Keep comments true when touching colours. UI copy is asserted in `test/components.test.mjs` (receipt title) and `test/ai.test.mjs` (null evidence value); update the test regex with any copy change.
- `netlify.toml`: dummy DATABASE_URL / BETTER_AUTH_SECRET must STAY (`auth/server.ts` throws at import without a 32+ char secret; backend `validateEnvironment` throws without DATABASE_URL/DIRECT_URL). Dead `GUEST_LOGIN_ENABLED` flag removed 30 Nov.
- Indicators are single-home in the backend (30 Nov): GET /api/market/history/:symbol serves sma20/sma50/ema12/ema26/rsi14/macd with the bars, computed by `apps/backend/src/ai/indicators.ts`; the stock page reads them, `apps/web/lib/indicators.ts` is deleted. Never re-add a web copy; extend the history response instead. Web test asserts the served contract; backend `ai.indicators.spec.ts` asserts the reference values.
- Realtime sync is CustomEvent + 30s visible-tab poll (`apps/web/lib/activity-sync.ts`: `notifyChanged(keys)` + `useSyncedRefresh`), no SSE/WebSockets on Netlify. Market hooks wired 30 Nov; dashboard wired 30 Nov too: `useActivity(path, keys)` broadcasts after successful add/update/remove, dashboard + readiness card subscribe via `useSyncedRefresh`. Polling uses a soft `refresh()` (revision bump only) — `retry()` sets loading and would flash spinners every 30s. Idempotency: the forwarder auto-generates X-Idempotency-Key only for bills/transactions/bill-payments/goal-contributions; holdings/watchlist rely on server-side per-user uniqueness (the backend ignores the header there).
