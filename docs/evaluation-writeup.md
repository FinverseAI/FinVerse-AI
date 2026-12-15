# FinVerse AI — Evaluation Write-up (Phase 5)

**Status: harness complete and verified; live LLM metrics pending the
OpenRouter API key (23 November 2026).** This document reports what
was measured, what is pending, and how to reproduce both. Nothing in
it is estimated or fabricated: every number comes from the eval run
recorded in `apps/backend/eval/results/eval-results.json`, and every
pending number is labelled pending.

## 1. What was evaluated

The explain-readiness feature: a deterministic readiness score
(Phase 4, five factors, 0–100) explained by the reasoning model
(Phase 1) through the guardrail (Phase 3), compared against the
template baseline (the production fallback). The evaluation answers
one question per metric: how close does the model's explanation come
to the template's guaranteed-correct one, and at what cost?

The chat and RAG flows are NOT evaluated here. Their tools read a
live database, so an offline harness cannot run them; evaluating them
needs a seeded database, which is recorded as future work (§6). The
scenario schema and the runner are written to host more features
later.

## 2. Method

### 2.1 Scenario dataset

20 scripted scenarios (`apps/backend/src/eval/eval.scenarios.ts`),
each a seeded fictional profile + portfolio: healthy saver,
over-spender, concentrated portfolio, diversified portfolio, high
debt, no emergency fund, volatile holdings, no portfolio, no data,
young starter, mid-career builder, debt-free high surplus,
single-stock gambler, retiree steady, freelancer irregular, new
investor, emergency fund only, maxed out (floor case), balanced
ready, partial price history. No real user data; deterministic and
reproducible.

Score distribution (computed by the production formula, pinned by
hand in the scenario file and asserted by spec): Ready 11, Building
5, Not ready 3, unavailable 1 (the no-data scenario, where nothing
is measurable and the honest behaviour is a refusal).

### 2.2 Baseline

The production template (`readinessTemplate`): rule-generated prose
built only from the computed assessment, with every number copied
verbatim. The baseline is the system's own fallback, so the
comparison is against what users already get when the model is
unavailable — not a straw man. The baseline is 100% grounded by
construction, but the eval measures it rather than assuming it.

### 2.3 Metrics

1. **Factual grounding** — guardrail pass rate on explanations,
   answer-level (fraction of answers passing verification outright)
   and check-level (fraction of individual checks passed). A system
   can have a high check-level rate while failing whole answers, so
   both are reported; the headline is the answer-level rate.
2. **Self-consistency** — the same prompt 5 times; pairwise agreement
   on the key conclusions (the score quoted, the band named, the set
   of factors mentioned). 1.0 means every repeat concluded the same
   thing.
3. **Explanation quality** — human rubric (clarity, evidence use,
   actionability), 1–5 each, rated blind by the team on the rating
   pack (`apps/backend/eval/rating-pack/`). The harness generates the
   pack; it never rates anything itself.
4. **Latency + cost** — measured per-call latency and USD cost from
   the provider's reported token usage and the pinned price table.
   Cost is null when usage is not reported — never estimated.

### 2.4 Models and prices (pinned)

Primary `qwen/qwen-2.5-72b-instruct`, reasoning
`deepseek/deepseek-r1-0528`, embeddings `baai/bge-base-en-v1.5`
(768d). Prices read from the live OpenRouter catalog on 2026-11-23:
Qwen $0.36/$0.40 per million prompt/completion tokens; R1
$0.571/$2.286. The readiness eval calls only the reasoning model.
Prices are a snapshot and must be re-checked before the final report.

### 2.5 The no-key run

The eval ran without an API key, by design: the harness detects the
missing key, skips live calls, and reports the live metrics as
pending. Two fixture paths ran instead, through the SAME code path
as the live system:

- **Mock correct** — the template answer returned as a structured
  model reply. Must pass the guardrail: the mechanics check.
- **Mock corrupt** — the template answer with the score raised by 7
  points (in the claim values and the prose, so the answer is
  internally consistent but wrong against the evidence). Must FAIL
  the guardrail: the sensitivity check, proving the grounding metric
  can go below 100%.

Mock numbers are fixture numbers. They say the pipeline works;
they say nothing about the model.

## 3. Results (no-key run, 23 November 2026)

| System                   | Grounding (answers) | Grounding (checks) | Self-consistency    | Total cost      |
| ------------------------ | ------------------- | ------------------ | ------------------- | --------------- |
| Template baseline        | 100.0% (19/19)      | 100.0% (1355/1355) | n/a (deterministic) | $0              |
| LLM (reasoning model)    | pending key         | pending key        | pending key         | pending key     |
| Mock — correct (fixture) | 100.0% (19/19)      | 100.0% (1355/1355) | n/a (1 run)         | n/a (no tokens) |
| Mock — corrupt (fixture) | 0.0% (0/19)         | 98.6% (1340/1359)  | n/a (1 run)         | n/a (no tokens) |

Measured on 19 scenarios (the 20th, no-data, has no score to
explain). Per-scenario results are in
`apps/backend/eval/results/eval-results.md`.

### What the numbers say

- **The baseline is exactly as grounded as designed.** 19/19
  answers, 1,355/1,355 checks. This is the number the LLM has to
  match.
- **The guardrail is sensitive.** The corrupt mock failed every
  answer (0/19) — with exactly ONE failing check per scenario: the
  score value check (`'score' was 107 but the tool result says
100`). The other 1,340 checks passed, because the rest of the
  answer was correct. Answer-level grounding is strict by design: a
  single wrong number fails the answer. Check-level grounding shows
  how much was right.
- **The template is fast.** Baseline generation + verification took
  0.39–5.25 ms per scenario (mean 1.51 ms) — measured, not estimated.
  The LLM's latency is pending the key.
- **Prompts are ~5,000 characters.** 4,670–5,416 characters per
  scenario (98,502 total across 19). At the pinned R1 prices, the
  full live eval (19 scenarios × 1 call + 5 consistency repeats)
  would cost on the order of a few US cents — the exact figure
  awaits the provider's reported token counts.

## 4. Live runs (24–27 November 2026) — what happened, honestly

Three live runs have been made. The first two produced no LLM
metrics — both failed for reasons outside the model, and both are
recorded here because the report must not present a 0% as a model
score. The third ran on a free model and produced the first real
LLM measurements.

**Run 1 (~19:45–20:01 IST).** Key provided; 0 of 95 LLM runs
parseable: 54 provider-errors + 41 parse-errors. Diagnosis: the
harness never sent the structured-output instructions to the model
(production does), so R1 returned valid JSON missing the `claims`
array (40 of 41 parse errors); there was no parse retry, and the 30s
timeout killed several slow calls. Baseline grounding re-confirmed
100% (19/19). Cost: $0.0617. Fix (commit `b98cb67`): instructions
appended, one correction retry mirroring production, timeout 30s →
120s, provider retry with backoff (timeouts/429/5xx only), 1s pacing
between live repeats, HTTP status recorded in errors, and the
misleading `pending key` label replaced with `no successful runs`
when the key was present but no run succeeded. Seven tests added.

**Run 2 (20:51–20:56 IST).** 0 of 95 parseable again — a different
cause: 94 calls rejected instantly with **HTTP 402 (Payment
Required)** — the OpenRouter account was out of credits (about $0.02
remained; the first call consumed it, cost $0.0202). The one call
that reached the model burned 4096 tokens on reasoning alone, twice
(first call + correction retry = 8192 completion tokens), and
returned empty content both times: the 4096-token cap left R1 no
room to emit its answer. Baseline grounding re-confirmed 100%
(19/19) again. Fix: reasoning max tokens 4096 → 16384 (eval and
production — the cap is a ceiling, typical answers use 300–1500
tokens), eval timeout 120s → 300s (at the observed ~48 tokens/s, a
16K-token call can take over 5 minutes; the eval runs unattended).

**Run 3 — free model, part 1 (22:23–22:49 IST).** The paid account
was still at $0, so the eval ran on OpenRouter's free tier instead
(Vivek's decision, 21:55 IST). The free-model wiring (commit
`8f990ee`): the eval reads the same `LLM_MODEL_PRIMARY` /
`LLM_MODEL_REASONING` variables production uses, so one setting
changes both; `:free` models price to $0. The live catalog listed
11 `:free` models; the first pick, Gemma 4 31B, rejected every call
with HTTP 429 (upstream saturation — the quota counter stayed at
0), so the run used **`baidu/ernie-5.5-flash-preview:free`** instead.
Free-tier quota: 50 requests/day (this account is below the $10
lifetime-purchase tier), so the 95-call run split across two days:
part 1a (healthy-saver × 5) + part 1b (8 scenarios × 5) tonight
(45 calls + 5 smoke/diagnostic calls = exactly 50), part 2 (10
scenarios × 5) after the UTC-midnight reset. The parts were merged
with a script that recomputes every summary from the stored runs
(never averages part summaries); the script lives outside the repo
with the goal files.

The smoke test caught **two prompt defects that also affected
production** (the LLM explanation feature would have failed the
guardrail on every answer): no prompt ever named the citable tool,
so the model invented `readinessAssessment` and failed 0/24 checks
with every number correct (fixed in `dbf5fee` — the intros now name
`getReadinessScore` / `getStockFundamentals` and the exact value
keys); and the model copied a list (`"suggestions": []`) into a
claim's values, which the schema rejects — while the parse error
was the bare Zod message ("Invalid input") with no field path, so
the retry could not fix it (fixed in `63116c4` — values must be
scalars, errors name the field path, both parse retries receive
the error). A third fix (`5ec858f`) stops the model quoting the
30%/20% full-marks thresholds from the detail strings (formula
constants, not citable values) and dropping numberless claims.

**Part 1 results (9 of 19 scenarios, 45 runs, ERNIE 5.5 Flash
:free):** 45/45 runs ok (0 provider-errors, 0 parse-errors).
Baseline grounding 100% (9/9 answers, 630/630 checks). **LLM
grounding 86.7% (39/45 answers), 99.8% (3525/3531 checks). LLM
self-consistency 100%. Cost $0.0000.** Median latency ~13s. The 6
failing answers each failed exactly one check — a numberless claim
the model kept despite the instruction to drop it. The
self-consistency figure needed a correction: the first computation
said 72.5%, but that was a **measurement artifact** — the old band
extractor scanned the prose in a fixed candidate order and took the
first candidate found anywhere, so the model's ordinary verb use
("building the fund further") misread repeats as "Building" on
scenarios whose stated band was "Ready" (the score was correct and
all five factors were mentioned in every repeat). The extractor now
reads the band from the claim values, with a position-aware prose
fallback (`ac31d6f`); the merged report recomputes every conclusion
with the fixed code, and every scenario is 1.0.

**Run 3 — free model, part 2a (25 Nov 2026, ~20:31–20:49 IST).**
Part 2 (the remaining 10 scenarios) started with a fresh key paste
and a verified 0/50 quota. A **runtime restart killed the run at
27 of 50 calls** — the runner writes its results only when it
finishes, and its output went to `/tmp`, so all 27 calls' data was
lost (the quota counter kept the spend: 27 used, 23 remaining).
Recovery: the first 4 scenarios were re-run immediately (20 calls,
inside the 23 left), this time with the output in a durable
workspace folder and the console log to a file, so a restart can no
longer wipe a run. **Part 2a results (4 scenarios, 20 runs, ERNIE
5.5 Flash :free):** 20/20 runs ok (0 provider-errors, 0
parse-errors). Baseline grounding 100% (4/4 answers, 300/300
checks). **LLM grounding 85.0% (17/20 answers), 99.8% (1610/1613
checks). LLM self-consistency 100%. Cost $0.0000.** Per scenario:
mid-career-builder 60% (3/5), debt-free-high-surplus 100% (5/5),
single-stock-gambler 100% (5/5), retiree-steady 80% (4/5). The 3
failing answers each failed exactly one check. Merged with part 1,
the running totals are **13 of 19 scenarios: LLM grounding 86.2%
(56/65 answers), 99.8% (5135/5144 checks), self-consistency 100%,
cost $0.0000.** Quota closed the day at 46/50 used — one less than
the 27 + 20 arithmetic, so evidently one call was not counted. The
remaining 6 scenarios (freelancer-irregular, new-investor,
emergency-only, maxed-out, balanced-ready, partial-history) run on
26 Nov after the quota reset (30 calls).

**Run 3 — free model, part 2b (27 Nov 2026, 11:10–11:19 IST).** The
remaining 6 scenarios ran the next morning on a fresh key paste,
quota verified 0/50 before the run (30/50 after — exactly the 30
calls, no retries consumed). Output went to a durable workspace
folder with the console log to a file (the lesson from part 2's
restart loss). **Part 2b results (6 scenarios, 30 runs, ERNIE 5.5
Flash :free):** 30/30 runs ok (0 provider-errors, 0 parse-errors).
Baseline grounding 100% (6/6 answers, 547/547 checks). **LLM
grounding 80.0% (24/30 answers), 99.7% (2971/2979 checks). LLM
self-consistency 100%. Cost $0.0000.** Median latency 16.6s
(8.8–26.0s). Per scenario: freelancer-irregular 60% (3/5),
new-investor 100% (5/5), emergency-only 100% (5/5), maxed-out 60%
(3/5), balanced-ready 60% (3/5), partial-history 100% (5/5). The 6
failing answers failed 8 checks between them. Merged with parts 1 +
2a, the eval is now **complete — 19 of 19 scenarios: LLM grounding
84.2% (80/95 answers), 99.8% (8106/8123 checks), self-consistency
100%, cost $0.0000.**

**Scope note.** These numbers measure ERNIE 5.5 Flash, not the
pinned qwen-2.5-72B / DeepSeek R1. They are the first evidence the
harness measures a real model end-to-end (prompt → parse →
verify → metrics), and they validate the prompt and guardrail
design — but the pinned-model metrics in the final report still
require the top-up run.

## 4b. Failure analysis and guardrail fix (15 December 2026)

The 84.2% headline invited the obvious question: what did the model get
wrong in the 15 failed answers? The stored runs answer it, so this step
needed no new model calls.

**Finding: none of the 17 failed checks was a wrong fact.** Every one
was a true statement the guardrail could not verify:

| Cause | Failed checks | Example |
| --- | --- | --- |
| A claim citing only booleans/nulls, which the guardrail ignored | 12 | "The assessment is available and not stale." citing `available: true, stale: false` |
| An empty list cited as the word "empty" | 2 | "The suggestions list is empty" (evidence: `suggestions: []`) |
| A label read as a value by the number extractor | 3 | "cove**rs** 1-3 months" read as "**Rs** 1"; "SMALLCAP1"; list markers "(3)", "3." |

Three of these were found only after the first fix: the re-run still
failed 4 answers, and each was a further label misread. They are listed
in the commit history rather than hidden.

**The fix (commit `e2f21bb`), still strict by construction:**

- Booleans, nulls and empty lists in a claim are checked against the
  evidence's value for the same key, scoped to the named element when
  the claim names one (`available` exists on the assessment and on
  every factor, so a pooled lookup let a flipped value match a
  sibling; the first fix had exactly that flaw and caught only 59 of
  73 flips). A contradicting value fails. A key the evidence does not
  have is left unchecked, as before, so the change can only add checks.
- `Rs` and `INR` need a word boundary.
- Digits inside a name, bracketed list numbers and line/sentence-start
  list markers are labels. "The score fell by 3." is still a value.

**Re-verification (commit `323fa66`).** `node dist/eval/reverify-stored.js`
re-runs only the verifier over the exact 95 answers the model gave in
Run 3. Results (`apps/backend/eval/results/reverify-results.md`):

| | Answers passing | Checks passing |
| --- | --- | --- |
| Stored verdicts (old guardrail) | 84.2% (80/95) | 99.8% (8106/8123) |
| Current guardrail | **100.0% (95/95)** | **100.0% (9477/9477)** |

The check count rose because boolean, null and empty-list fields are
now checked instead of skipped.

**Sensitivity, on the same real answers** (so a looser guardrail cannot
hide behind the template mock):

| Corruption | Tested | Caught |
| --- | --- | --- |
| Score raised by 7 (the mock's own corruption) | 95 | 95 (100%) |
| First cited true/false flipped | 73 | 73 (100%) |

The no-key run was repeated with the new guardrail: baseline 19/19
answers, 1763/1763 checks; mock-corrupt 0/19 answers passing (all
caught).

**How to read these numbers.**

- They are **in-sample**: the rules were changed while looking at these
  95 answers, so 100% here shows the known failures are fixed, not that
  the guardrail is perfect on new answers. A fresh run (the pinned-model
  top-up run in §5, or another free-tier run) is the held-out test.
- They still measure ERNIE 5.5 Flash (:free), not the pinned models.
- Sensitivity is measured for two corruption types. Other errors (a
  wrong factor name, a swapped value between two factors) rely on the
  existing checks pinned in `ai.guardrail.spec.ts`, not on this run.
- What users saw before the fix was already safe: a rejected answer
  falls back to the template, so every answer shown was verified. The
  fix changes how often the model's own explanation is the one shown
  (84.2% → 100% on these answers), not whether a wrong number could
  reach a user.

## 5. What is pending (and what unblocks it)

| Pending item                              | Blocked on                                                           | How to complete                                                                                                                                                |
| ----------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LLM grounding rate (free model, full set) | —                                                                    | **Done 27 Nov 2026: 19/19 measured, 84.2% (80/95 answers), 99.8% (8106/8123 checks), self-consistency 100%, $0.0000 (ERNIE 5.5 Flash :free)**                  |
| Held-out check of the Dec 2026 guardrail fix | A fresh model run (new answers the rules were not tuned on) | Any live run: the pinned-model top-up run below, or a free-tier run (50 calls/day) |
| LLM grounding rate (pinned models)        | OpenRouter **account credits** (the key is valid; the balance is $0) | Top up ~$5 on the account that owns the key — one full run costs ~$1–2 — then re-run `node dist/eval/run-eval.js` with the key                                 |
| LLM self-consistency (pinned models)      | Same top-up                                                          | Same run (5 repeats per scenario)                                                                                                                              |
| LLM latency + cost (pinned models)        | Same top-up                                                          | Same run (usage reported by the provider)                                                                                                                      |
| Explanation-quality ratings               | Human raters                                                         | The rating pack now holds LLM outputs for all 19 scenarios (regenerated 27 Nov 2026 from the merged report); the team rates blind and unblinds with `key.json` |

**Production note.** Production's reasoning timeout was raised from
30s to 110s on 24 Nov 2026 (Vivek's decision): the live R1 calls took
8.5s (median, run 1) to ~85s (run 2, long reasoning), so at 30s most
production R1 answers would have failed into the template fallback.
110s, not 120s: the Next.js AI-route forwarder allows 120s, so the
LLM timeout sits 10s inside it and the fallback still reaches the
user when a call times out.

## 6. Observations (for the report discussion)

- **The formula is generous to strong cash flow.** The
  no-emergency-fund scenario (no buffer at all) still scores 74
  (Ready), and the new-investor scenario (two holdings, one at 55%)
  scores 87. The score weights cash flow at 70 of 100 points, so a
  user with a good surplus and no debt can land in Ready with a thin
  portfolio or no buffer. The explanations must name those weak
  factors plainly instead of hiding behind the headline score — this
  is what the explanation-quality ratings should probe.
- **Answer-level grounding is the honest headline.** The corrupt
  mock's 98.6% check-level rate looks good and its 0% answer-level
  rate looks terrible; both are true. A user reads one answer, so
  the answer-level rate is what matters — and it is the rate the
  report should quote, with the check-level rate as supporting
  detail.
- **The refusal path works.** The no-data scenario produced no
  score, no explanation, and no invented numbers — the system
  refused honestly, and the eval recorded the scenario as
  unavailable rather than scoring it zero.

## 7. Limitations and future work

- The eval covers one feature (explain-readiness). Chat, stock
  explanations, news explanations, and the screener need a seeded
  database before they can be evaluated offline.
- Self-consistency measures agreement on extracted conclusions, not
  on the full text: two runs can agree on the score, band, and
  factors while wording the explanation differently. Wording-level
  consistency is not measured.
- The human ratings are not yet collected (no LLM outputs exist
  yet). The pack is ready; the ratings are a team step.
- Prices are a 2026-11-23 snapshot. Re-check before quoting in the
  final report.
- The FinBERT sentiment baseline from the plan is optional extra
  credit and was not built (plan §2: "only if time permits").

## 8. Reproduction

From `apps/backend` (Node 24, dependencies installed):

```powershell
..\..\node_modules\.bin\nest build
node dist/eval/run-eval.js
```

Without a key, the run reproduces this document's numbers exactly
(the harness is deterministic; the report's `generatedAt` is the
only varying field). With `OPENROUTER_API_KEY` set, the same command
produces the live numbers. The test suite
(`node --experimental-vm-modules ../../node_modules/jest/bin/jest.js src/eval/`)
pins the harness mechanics, including the mock sensitivity check.
