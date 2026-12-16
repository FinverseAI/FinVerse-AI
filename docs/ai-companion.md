# AI companion

The companion turns the AI assistant from something you ask into something that also checks in. It lives in the sidebar chat (tabs **Chat**, **Updates**, **Memory**) and in the notification bell.

The rule from the rest of the AI layer still holds: **code finds the facts, the model only words them, and the guardrail checks every number before anyone sees it.**

## Models (OpenRouter)

| Role                                   | Default model                       | Why                                                                         |
| -------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------- |
| Quick chat and explanations            | `qwen/qwen-2.5-72b-instruct`        | Existing primary model                                                      |
| Deep analysis                          | `deepseek/deepseek-r1-0528`         | Existing reasoning model                                                    |
| Companion (updates and companion chat) | `nvidia/nemotron-3-super-120b-a12b` | 262k context for memory and history, tool calling and JSON output, low cost |
| Fallback                               | `nvidia/nemotron-3-super-120b-a12b` | Takes over when the first model fails                                       |

Catalog facts (context, price, tool support) were read from OpenRouter's public model list on 16 Dec 2026: Nemotron 3 Super costs $0.07 per million input tokens and $0.40 per million output tokens. Prices change; check before quoting them.

The paid model IDs are the default on purpose. OpenRouter's `:free` variants are rate limited and some providers may log prompts, which is not acceptable for personal finance data.

### Fallback rules (`apps/backend/src/ai/ai.fallback.ts`)

The fallback model is tried **once**, and only for errors another model could fix: rate limit (429), timeout from the provider (408), server errors (5xx) and network failures. It is never tried for a bad request, a missing key, an auth error, or when the call was already on the fallback model. The retry only gets the time left from the original budget, and is skipped if fewer than 5 seconds remain. A stream falls back only if it failed before the first token.

## Updates

A pure rules module (`apps/backend/src/companion/companion.rules.ts`) builds candidates from the user's own data. Each candidate carries a template sentence and the exact facts behind it.

| Kind                      | When                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Daily money briefing      | Any transaction in the last 30 days, or any bill                                                                                            |
| Bill due                  | Due in 0–3 days, or overdue by up to 7 days, with money still owed                                                                          |
| Goal milestone            | 25 / 50 / 75 / 100% reached                                                                                                                 |
| Goal behind plan          | Progress more than 10 points behind where the timeline says it should be                                                                    |
| Unusual spending          | A category this month is at least 1.5× and ₹1,000 above its average over the same days of the previous 3 months (needs 2 months of history) |
| Holding or watchlist move | A fresh quote (under 36 hours old) moved 3% or more                                                                                         |

At most 6 updates a day. Every update has a dedupe key (for example `bill:<id>:<due date>:soon`), so the same event never appears twice.

### Generation

1. Runs once per user per IST day, recorded in `companion_runs`. It runs on the first visit of the day, or for all recently active users when a scheduler calls `POST /api/companion/run-daily` with the header `X-Companion-Cron-Secret` (value from `COMPANION_CRON_SECRET`).
2. Nemotron rewrites the templates in one JSON call (15 second limit).
3. Each rewrite goes through the guardrail (feature `companion`, tool `companionFacts`). A rewrite with any number not in its facts is dropped and the template is shown instead. Every check is logged in `guardrail_checks`.
4. With no API key, or on any model error, the templates are used. The user always gets an update; the model only changes the wording.

## Memory

- **Chat history:** the last 24 messages are sent with each companion question.
- **Facts:** only facts the user saves (the "Remember" button or the Memory tab), up to 50, 3–200 characters each. The model never saves facts by itself.
- The Memory tab lists every fact with a delete button, and "Clear conversation" deletes the history. Deleting the account deletes all of it (cascade).

## Guest demo

Guests see updates built from the demo data with the same templates, and a fixed chat reply. All companion writes are refused for guests.

## How to measure it

- Guardrail pass rate for `feature = 'companion'` in `guardrail_checks` (how often Nemotron's wording is accepted).
- Share of updates read and dismissed (`read_at`, `dismissed_at` in `companion_updates`).
- How often the fallback is used (backend logs name only the models and the status code).

## Limits

- Live Nemotron output has not been evaluated yet; the tests use stub models.
- Updates are only as fresh as the data: market moves need recent quotes.
- There is no push or email delivery; updates appear in the app and the bell.
