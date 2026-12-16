# Questionnaire

Participant: P__

## Part A: System Usability Scale (SUS)

For each statement, circle one number: **1 = strongly disagree**, **5 = strongly agree**. Answer quickly with your first reaction, and answer every item. If you're unsure, circle 3.

| #   | Statement                                                                               | 1   | 2   | 3   | 4   | 5   |
| --- | --------------------------------------------------------------------------------------- | --- | --- | --- | --- | --- |
| 1   | I think that I would like to use FinVerse frequently.                                   | ○   | ○   | ○   | ○   | ○   |
| 2   | I found FinVerse unnecessarily complex.                                                 | ○   | ○   | ○   | ○   | ○   |
| 3   | I thought FinVerse was easy to use.                                                     | ○   | ○   | ○   | ○   | ○   |
| 4   | I think that I would need the support of a technical person to be able to use FinVerse. | ○   | ○   | ○   | ○   | ○   |
| 5   | I found the various functions in FinVerse were well integrated.                         | ○   | ○   | ○   | ○   | ○   |
| 6   | I thought there was too much inconsistency in FinVerse.                                 | ○   | ○   | ○   | ○   | ○   |
| 7   | I would imagine that most people would learn to use FinVerse very quickly.              | ○   | ○   | ○   | ○   | ○   |
| 8   | I found FinVerse very cumbersome to use.                                                | ○   | ○   | ○   | ○   | ○   |
| 9   | I felt very confident using FinVerse.                                                   | ○   | ○   | ○   | ○   | ○   |
| 10  | I needed to learn a lot of things before I could get going with FinVerse.               | ○   | ○   | ○   | ○   | ○   |

The ten statements are the standard SUS items (Brooke, 1996), with "the system" replaced by "FinVerse", which is common practice. Don't change their wording or order, or the score can't be compared with other studies.

## Part B: FinVerse AI questions

Same scale: 1 = strongly disagree, 5 = strongly agree. These are scored separately from SUS.

| #   | Statement                                                             | 1   | 2   | 3   | 4   | 5   |
| --- | --------------------------------------------------------------------- | --- | --- | --- | --- | --- |
| B1  | I trusted the numbers the assistant gave me.                          | ○   | ○   | ○   | ○   | ○   |
| B2  | I understood where the assistant's numbers came from.                 | ○   | ○   | ○   | ○   | ○   |
| B3  | The companion's updates told me something useful.                     | ○   | ○   | ○   | ○   | ○   |
| B4  | I would act on what the assistant told me without checking it myself. | ○   | ○   | ○   | ○   | ○   |

B4 is a check: for a finance tool, very high agreement can mean too much trust, so read it next to B1 and B2.

---

**Scoring (for the team, not the participant):** for items 1, 3, 5, 7 and 9, subtract 1 from the answer; for items 2, 4, 6, 8 and 10, subtract the answer from 5. Add the ten results and multiply by 2.5. The score runs from 0 to 100. `scripts/sus-score.mjs` does this for you.
