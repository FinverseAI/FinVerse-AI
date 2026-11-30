# FinVerse AI — UI turnaround audit (30 Nov 2026)

Scope: landing `apps/web/app/(module-one)/` (page, landing-page, landing-preview,
landing-motion, landing.module.css), dashboard `apps/web/app/(module-one)/dashboard/`
+ `apps/web/components` (dashboard components live under the dashboard folder;
no separate `apps/web/components` dashboard components exist), market
`apps/web/app/(module-two)/market/` (incl. `stock/[symbol]/`), plus the shared
`apps/web/app/globals.css` tokens they all consume.
Direction: locked `DESIGN.md` (bg `#141518`, teal `#2dd4bf` only accent, hairline
borders, cards 12px / buttons 8px, motion 150–250ms ease-out state-change only).
Filter: `antislop` R-01–R-40. Severity: P0 blocking (Hard Gate), P1 (Purpose-Gate /
DESIGN.md lock), P2 polish (listed, left unfixed with reason).

## P0 — blocking (Hard Gate)

1. `apps/web/app/(module-one)/dashboard/ai-chat.tsx:150,191,332,427,740,851` —
   R-02 em dash in user-visible copy (null-money placeholders, greeting prefix,
   "computed figures" label, error + disclaimer sentences). P0.
2. `apps/web/app/(module-one)/dashboard/balance-breakdown-card.tsx:461,467,476` —
   R-02 em dash in empty-state copy. P0.
3. `apps/web/app/(module-one)/dashboard/dashboard-dialog.tsx:177,183,189,195,210,432,455,481,590,655` —
   R-02 em dash in report category labels ("Actual — …") and dialog copy. P0.
4. `apps/web/app/(module-one)/dashboard/expense-breakdown-card.tsx:50` —
   R-02 em dash in panel copy. P0.
5. `apps/web/app/(module-one)/dashboard/expense-entry.tsx:71,90,102,146,159,191,263,281,313` —
   R-02 em dash in voice/receipt error strings and the receipt button title. P0.
6. `apps/web/app/(module-one)/dashboard/planning-cards.tsx:111,238` —
   R-02 em dash in budget helper + goal-saved prefix. P0.
7. `apps/web/app/(module-one)/dashboard/readiness-card.tsx:43,121,270,325,352` —
   R-02 em dash in readiness copy. P0.
8. `apps/web/app/(module-one)/dashboard/spending-analysis.tsx:129,186,234,340,421,424,427` —
   R-02 em dash in null placeholders and helper copy. P0.
9. `apps/web/app/(module-one)/dashboard/tracker-overview.tsx:206,663,722,735` —
   R-02 em dash as null placeholder. P0.
10. `apps/web/app/(module-one)/dashboard/upcoming-bills.tsx:239,241,256,330,401,631,675` —
    R-02 em dash in bill frequency options and helper copy. P0.
11. `apps/web/app/(module-two)/market/holding-form.tsx:19,20,115` —
    R-02 em dash in currency option labels and symbol help. P0.
12. `apps/web/app/(module-two)/market/holdings.tsx:22,115,179,188,229,238,255` —
    R-02 em dash in null placeholders and empty-state copy. P0.
13. `apps/web/app/(module-two)/market/market-board.tsx:228,230,240` —
    R-02 em dash in null placeholders and RSI explainer. P0.
14. `apps/web/app/(module-two)/market/optimizer.tsx:82,264,298,491,508,541,554,568,575,652,674,709` —
    R-02 em dash in null placeholders, aria-label, and explainer copy. P0.
15. `apps/web/app/(module-two)/market/page.tsx:10` —
    R-02 em dash in the market page description. P0.
16. `apps/web/app/(module-two)/market/portfolio.tsx:47,154,181,186,209,239,244,253,270,328,383,389` —
    R-02 em dash in comments-rendered-as-copy, empty states, and stale-price notes. P0.
17. `apps/web/app/(module-two)/market/screener.tsx:410,508` —
    R-02 em dash in screener helper copy. P0.
18. `apps/web/app/(module-two)/market/watchlist.tsx:250` —
    R-02 em dash in alert label. P0.
19. `apps/web/app/(module-two)/market/stock/[symbol]/stock-filings.tsx:101,108` —
    R-02 em dash in filings fallback copy. P0.
20. `apps/web/app/(module-two)/market/stock/[symbol]/stock-news.tsx:184` —
    R-02 em dash in news tone explainer. P0.
21. `apps/web/app/(module-two)/market/stock/[symbol]/stock-profile.tsx:239,336,416,424,433,471,477,514,520,532,536,540,578,581,588,596,604,612,620,628,641,649,657,665,673,681,689,697,705` —
    R-02 em dash in null placeholders and indicator explainers. P0.
22. `apps/web/app/(module-two)/market/stock/[symbol]/stock-snapshot.tsx:53,68,76,84,92` —
    R-02 em dash as null placeholder. P0.
23. `apps/web/lib/ai.ts:119` (`formatEvidenceValue` returns `"—"` for null) —
    R-02 em dash rendered in AI chat evidence lines; test `apps/web/test/ai.test.mjs:29`
    asserts the same character, so lib + test change together. P0.
24. `apps/web/app/(module-one)/landing.module.css:226,274,389` —
    R-01/R-29 purple as the AI accent (preview nav, "Net saved" total, AI answer
    icon). DESIGN.md allows one accent (teal) + semantic green/blue/warning/red;
    purple is a second decorative accent. P0.
25. `apps/web/app/globals.css:17,51,438-440` —
    R-29 `--color-dash-purple` token (dark `#9b8cf0` / light `#6044a0`) + the
    `[data-tone="purple"]` rule. Not in DESIGN.md tokens; remove once all
    usages are remapped. P0.
26. `apps/web/app/(module-one)/dashboard/tracker-overview.module.css:13,322,377,838` —
    R-01/R-29 `--violet` drives the savings metric colour, its track fill, and
    the first snapshot stat. P0.
27. `apps/web/app/(module-one)/dashboard/planning-cards.tsx:475` —
    R-01/R-29 goal progress bar `tone="purple"`. P0.
28. `apps/web/app/(module-one)/dashboard/spending-analysis.tsx:426` —
    R-01/R-29 annual table "net" column `text-dash-purple`. P0.
29. `apps/web/app/(module-two)/market/portfolio.tsx:19-23` —
    R-01/R-29/R-31 allocation colours include `var(--color-dash-purple)` while
    the comment directly above claims "No cyan, violet or yellow" — the comment
    and the code contradict each other. P0.
30. `apps/web/app/(module-one)/dashboard/tracker-overview.module.css:204,207-209` —
    R-10/DESIGN.md bank card uses `backdrop-filter: blur(16px)` over a
    translucent light-theme background (`#f9f9facc`): glass blur on a dashboard
    card that sits on a solid surface, so the blur serves nothing. P0.

## P1 — fix (Purpose-Gate / DESIGN.md lock)

31. `apps/web/app/(module-one)/landing-page.tsx:96,99` —
    R-15 generic CTAs: "Get started" and "Explore FinVerse". P1.
32. `apps/web/app/globals.css:22-24` —
    R-11/DESIGN.md radius tokens are 16px (`--radius-control`, `--radius-panel`,
    `--radius-dialog`) and `--pill-radius: 999px` makes every button pill-shaped;
    DESIGN.md locks cards 12px / buttons+inputs 8px. P1.
33. `apps/web/app/(module-one)/dashboard/dashboard.module.css:50,230-236,255` —
    R-11/DESIGN.md sidebar rail 16px (`1rem`) and `.dash-panel` / sidebar 16px
    radius; the comment itself says "16px radius". P1.
34. `apps/web/app/(module-one)/dashboard/tracker-overview.module.css:199` —
    R-11/DESIGN.md bank card radius `0.9rem` (14.4px) vs 12px. P1.
35. `apps/web/app/(module-two)/market/market.css:134,585` —
    R-11/DESIGN.md news-list radius `0.875rem` (14px) and advanced-screen
    `0.8rem` (12.8px) vs 12px. P1.
36. `apps/web/app/globals.css:236-243` —
    R-19/DESIGN.md `.fv-reveal` scroll entrance runs 600ms; DESIGN.md caps
    motion at 150–250ms. P1.
37. `apps/web/app/(module-one)/dashboard/tracker-overview.module.css:379-380,392,724-725,779,901,905` —
    R-19/DESIGN.md track/bar/enter animations run 450–720ms; cap at 250ms. P1.
38. `apps/web/app/(module-one)/dashboard/ui.tsx:88` —
    R-19/DESIGN.md `ProgressBar` fill uses `duration-300` (300ms); cap at 200ms. P1.

## P2 — polish (listed; 39, 40, 41, 43 left unfixed, 42/44/45/46 fixed in rebuild)

39. `apps/web/app/(module-one)/landing.module.css:303` —
    R-07 `repeating-linear-gradient` gridlines under the preview bar chart.
    Left: they are chart gridlines serving readability, not decorative
    background. No change.
40. `apps/web/app/globals.css:301-302` —
    R-10 `glass-dialog::backdrop` `blur(6px)`. Left: single modal scrim, the
    standard backdrop treatment, dose cap allows 1–2 elements. No change.
41. `apps/web/app/globals.css:123` + `navigation.tsx:90,225`, `ui.tsx:80,88`,
    `market.css:111,322` —
    R-11 `rounded-full` on avatar, badge, progress track, range track,
    breadth/allocation strips. Left: small functional elements (a range track
    and a segmented strip must be pill-shaped); not "every element pill-shaped".
    No change.
42. `apps/web/app/(module-one)/onboarding/onboarding-form.tsx:561,55` —
    R-11 `rounded-2xl` error box and an R-02 em dash in a goal prompt
    ("Add at least one — you can add more later."). FIXED in rebuild
    (Phase 2, implementer B): em dash reworded, error box `rounded-lg`.
43. `apps/web/app/(module-two)/market/market-workspace.tsx:32` —
    R-16-adjacent "Smart Screener" section label. Left: product naming, needs
    an owner decision; "Smart" is not in the R-16 banned list. No change.
44. `apps/web/app/globals.css:26,261-264` —
    Dead code: `--blur-dialog: 32px` is defined but never used; the
    `.dashboard-header` shadow is overridden to `none` by
    `dashboard.module.css`. FIXED in rebuild (Phase 2, implementer B):
    `--blur-dialog` deleted (zero visible effect).
45. `apps/web/app/(module-one)/dashboard/tracker-overview.module.css:396,665,807` —
    Staggered entrance delays (`--delay` 115/170/210ms) on dashboard panels.
    FIXED in rebuild (Phase 2, implementer B): `.enter` class + staggered
    `--delay` removed from all 5 overview panels.
46. `apps/web/lib/export-pdf.ts:81,166,211,218` —
    R-02 em dash in PDF export strings ("FinVerse — Transactions",
    "Actual — …"). FIXED (Phase 2, implementer C): reworded; tests still green.

## Verified clean (no finding)

- No fake stats, testimonials, buzzwords, or generic FAQ anywhere in the three
  surfaces (R-17/R-18/R-28/R-36 greps empty); no gradients, glows, or
  glassmorphism beyond findings 30/40 (R-01/R-10/R-13).
- Every nav link resolves: dashboard rail anchors `#overview`, `#spending-analysis`,
  `#planning`, `#insights` all exist as ids; market rail links to real sections
  (`/market#overview|portfolio|watchlist|screener|optimizer`); landing nav anchors
  `#money|#markets|#ai` exist. No dead buttons found (R-24/R-26).
- Loading / empty / error states present on dashboard and market data views (R-27).
- Landing preview example data (monthly income/expenses, NIFTY 50 prices, AI
  answer) is labelled "Sample data" / "Example price history" / "Example answer":
  honest placeholder, not a fake claim (R-17/R-38).
- No `rounded-2xl/3xl` on cards in the three surfaces; the onboarding
  `rounded-2xl` (finding 42) was fixed to `rounded-lg` in the rebuild.
- `summary-cards.tsx` is live code (imported by `tracker-overview.tsx:762`), not dead.

## Fix log (Phase 1 implementer)

- P0 fixed: findings 1–30. Em dash sweep: user-visible "—" reworded with comma /
  period / colon / parentheses; standalone null placeholders use "–" (en dash,
  the tabular no-data convention; R-02 bans the em dash character only).
  Purple remapped: AI accent → teal `--color-dash-accent`; savings metric →
  accent; goal progress `tone="purple"` → `tone="accent"`; annual net column →
  `text-dash-accent`; portfolio allocation purple → green
  (`--color-dash-green`, distinct from teal/blue) + stale comment corrected;
  `--color-dash-purple` token and `[data-tone="purple"]` removed, plus the
  now-dead `"purple"` member of the `Tone` union (`dashboard/data.ts:4`).
  Bank card blur removed, light background made solid `#f9f9fa`.
- P1 fixed: findings 31–38. CTAs: "Get started" → "Create an account",
  "Explore FinVerse" → "See the workspaces". Radius tokens: control 16px → 8px,
  panel/dialog 16px → 12px, pill 999px → 8px; dashboard panels + rail 16px → 12px;
  bank card 14.4px → 12px; market news-list 14px → 12px, advanced-screen 12.8px → 12px.
  Motion: `.fv-reveal` 600ms → 250ms ease-out; tracker fills/bars/enter 450–720ms → 250ms;
  `ProgressBar` duration-300 → duration-200.
- Test coupling: `test/components.test.mjs:679` regex updated for the reworded
  receipt title; `test/ai.test.mjs:29` updated for the en-dash null evidence value.
  Both tests still assert the same behaviour, new copy only.
- P2 left: findings 39, 40, 41, 43 (reasons above). P2 fixed in rebuild:
  42 (onboarding em dash + rounded-2xl), 44 (--blur-dialog deleted),
  45 (entrance choreography removed), 46 (export-pdf em dashes).
- Not run: `next build` forbidden in this lane (RAM balloon). No visual/browser
  check done; verify visually in the rebuild lane.
