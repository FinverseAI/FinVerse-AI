# Stored answers re-verified with the current guardrail

Source: `eval-results.json` (live run, generated 2026-11-27T05:49:53.756Z). The model's answers are unchanged; only the verifier was re-run.

| | Answers passing | Checks passing |
| --- | --- | --- |
| Before (stored verdicts) | 84.2% (80/95) | see eval-results.md |
| After (current guardrail) | 100.0% (95/95) | 100.0% (9477/9477) |

## Sensitivity on the same real answers

| Corruption | Tested | Caught |
| --- | --- | --- |
| Score raised by 7 | 95 | 95 (100.0%) |
| First cited true/false flipped | 73 | 73 (100.0%) |

## Per scenario

| Scenario | Runs | Passed before | Passed after |
| --- | --- | --- | --- |
| healthy-saver | 5 | 3 | 5 |
| over-spender | 5 | 5 | 5 |
| concentrated-portfolio | 5 | 5 | 5 |
| diversified-portfolio | 5 | 5 | 5 |
| high-debt | 5 | 3 | 5 |
| no-emergency-fund | 5 | 5 | 5 |
| volatile-holdings | 5 | 3 | 5 |
| no-portfolio | 5 | 5 | 5 |
| young-starter | 5 | 5 | 5 |
| mid-career-builder | 5 | 3 | 5 |
| debt-free-high-surplus | 5 | 5 | 5 |
| single-stock-gambler | 5 | 5 | 5 |
| retiree-steady | 5 | 4 | 5 |
| freelancer-irregular | 5 | 3 | 5 |
| new-investor | 5 | 5 | 5 |
| emergency-only | 5 | 5 | 5 |
| maxed-out | 5 | 3 | 5 |
| balanced-ready | 5 | 3 | 5 |
| partial-history | 5 | 5 | 5 |
