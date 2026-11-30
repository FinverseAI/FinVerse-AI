<!-- Per-surface screenshot-vs-reference checklist (revamp item 100).
     Every changed surface gets one row: a desktop 1440px and a mobile
     390px screenshot, each judged against the named reference, with an
     explicit ACHIEVED / NOT ACHIEVED verdict. A surface with no
     reference, or with a NOT ACHIEVED verdict, is not ready to merge —
     say which reference is missing or what still differs. -->

## What changed

<!-- One line per surface touched, e.g. "Dashboard readiness card",
     "Market portfolio", "Onboarding step 2". -->

-

## Screenshot vs reference

<!-- Copy one row per changed surface. Attach the screenshots (desktop
     1440px, mobile 390px) and give a verdict per surface against the
     reference you compared it with. -->

| Surface                         | Reference compared against                       | Desktop 1440px | Mobile 390px | Verdict                 |
| ------------------------------- | ------------------------------------------------ | -------------- | ------------ | ----------------------- |
| _e.g. Dashboard readiness card_ | _e.g. `DESIGN.md` § readiness card / Figma link_ | _screenshot_   | _screenshot_ | ACHIEVED / NOT ACHIEVED |
|                                 |                                                  |                |              |                         |

<!-- If a surface has no reference to compare against, say so in its row
     instead of marking it ACHIEVED. If the verdict is NOT ACHIEVED, list
     the exact differences in the row or below — never ship a failing
     surface as complete. -->

## Gates

- [ ] `npm run test --workspace web` green (272 baseline, 0 fail)
- [ ] `npm run lint --workspace web` clean (`--max-warnings 0`)
- [ ] `npm run check-types --workspace web` clean (except the known pre-existing `auth/server.ts` PrismaClient error)
- [ ] `npx prettier --check` clean on every changed file
- [ ] Guest demo still works (guest login, read-only mutations refused with the explanatory message)
- [ ] No invented amounts, prices, or ratings; money renders in its own currency (no mixed-currency sum shown as ₹)
