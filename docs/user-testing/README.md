# FinVerse user testing kit

This kit runs a small, honest usability study of FinVerse: real people try real tasks, and you measure what happened. It is the "test with users" step of the project loop (problem → build → **test** → improve).

Nothing in this folder contains results. Results come only from sessions you run.

## Files

| File                                           | Use it for                                                             |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| [consent.md](consent.md)                       | Read and sign before each session                                      |
| [facilitator-script.md](facilitator-script.md) | What to say, the 6 tasks, and when each task counts as done            |
| [observation-sheet.md](observation-sheet.md)   | Notes during the session, one copy per participant                     |
| [sus-questionnaire.md](sus-questionnaire.md)   | The System Usability Scale, plus 4 FinVerse questions, after the tasks |
| [results-template.md](results-template.md)     | The write-up: numbers, problems found, what you changed                |
| `sus-responses.csv`, `task-results.csv`        | Where the raw answers go; the scoring script reads them                |

## What the study measures

| Question                                  | Measure                                                         |
| ----------------------------------------- | --------------------------------------------------------------- |
| Can people do the main jobs without help? | Task completion rate (done / partly / not done)                 |
| How hard is it?                           | Time per task, errors, and moments they got stuck               |
| How usable does it feel overall?          | SUS score (0–100)                                               |
| Do people trust the AI's numbers?         | The 4 FinVerse questions after SUS                              |
| What should change?                       | Problems seen, ranked by how many people hit them and how badly |

## Who to recruit

- **5–8 people** who match FinVerse's intended users: students and early-career earners in India who manage their own money. Five sessions usually show the most common problems; more people give a steadier SUS score.
- **Not** people who built FinVerse, and ideally not close friends of the team (they tend to be kind rather than honest).
- Mix comfort levels: some who already use a money or stock app, some who don't.
- Record only an anonymous code (P01, P02…), not names, in the result files.

## Protect people's data

- **Never ask participants to enter their real income, spending, bills or holdings.** Use the guest demo for browsing tasks, and a fresh test account with made-up numbers for tasks that add data.
- Prepare one test account per participant beforehand (any email address you control works for sign-up). Delete each account after its session (Settings → Delete account).
- Don't record the screen or audio unless the participant agrees on the consent form.
- Check with your project guide whether your department needs ethics approval for a study like this, and follow its rules.

## Before the first session

1. Open https://finverse-eelh.onrender.com/ a minute before, so the free server has woken up (the first request after a quiet period can take about 30 seconds).
2. Prepare the test account, and log out of it.
3. Do one practice run with a teammate, and fix anything unclear in the script.
4. Print or open: consent form, observation sheet, SUS questionnaire.

## One session (about 30 minutes)

| Step                       | Time      |
| -------------------------- | --------- |
| Welcome and consent        | 3 min     |
| Background questions       | 2 min     |
| 6 tasks, thinking aloud    | 15–20 min |
| SUS and FinVerse questions | 5 min     |
| Short interview            | 3–5 min   |

## After all sessions

1. Type the answers into `sus-responses.csv` and `task-results.csv`.
2. Run the scoring script from the repository root:

   ```bash
   node scripts/sus-score.mjs docs/user-testing/sus-responses.csv docs/user-testing/task-results.csv
   ```

3. Fill in `results-template.md` with the printed numbers and the problems you saw.
4. Fix the most serious problems, and if you can, test the fix with 2–3 new people. That before/after is the strongest evidence for the report.

## Reading a SUS score honestly

- SUS gives one number from 0 to 100. It is **not** a percentage.
- A score around **68** is often cited as the average across many studies (Sauro, 2011). Compare your score with that, and always report the confidence interval: with 5–8 people it is wide.
- Treat SUS as one signal. The problems you watched people hit are more useful for improving FinVerse than the number itself.

## Sources

- Brooke, J. (1996). SUS: A "quick and dirty" usability scale. In P. W. Jordan, B. Thomas, B. A. Weerdmeester and I. L. McClelland (Eds.), _Usability Evaluation in Industry_ (pp. 189–194). Taylor & Francis.
- Bangor, A., Kortum, P. and Miller, J. (2009). Determining what individual SUS scores mean: Adding an adjective rating scale. _Journal of Usability Studies_, 4(3), 114–123.
- Sauro, J. (2011). _A Practical Guide to the System Usability Scale_. Measuring Usability LLC.

Check each source yourself before citing it in the report.
