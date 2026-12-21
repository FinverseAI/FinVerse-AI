# FinVerse AI — Performance and accessibility audit (December 2026)

This page records what was measured, what was fixed, and what is still
open. All numbers below were measured, not estimated; the method is
described so anyone can repeat it.

## Method

- **Tools:** Lighthouse 13.8.0 (Google's page-quality tool) and
  axe-core 4.14.1 (the accessibility engine Lighthouse itself uses,
  run here with its full rule set), both with the installed Chrome.
- **Build:** a local production build (`next build` + `next start`),
  not the dev server. The backend was not running, so pages that need
  it show their "unavailable" states; the app pages were scanned in
  the guest demo, which uses sample data.
- **Lighthouse:** 3 runs per page and device, median reported. Mobile
  uses Lighthouse's default throttling (slow 4G, 4× slower CPU).
- **A fair comparison:** the machine's load changed between sessions
  enough to move home-page scores by 10+ points. So `main` (before)
  and this branch (after) were measured back to back on the same day,
  same machine. An earlier "before" from another session is not used.
- **axe:** each page is scrolled to the bottom and back first, so
  scroll-triggered animations have finished and every element is
  visible to the scan.

## Lighthouse results (median of 3)

| Page           | Before (`main`)                        | After                                       |
| -------------- | -------------------------------------- | ------------------------------------------- |
| Login, mobile  | Perf 77 · LCP 6.0 s · 840 KB · A11y 96 | **Perf 89 · LCP 3.7 s · 428 KB · A11y 100** |
| Login, desktop | Perf 99 · LCP 0.93 s · A11y 96         | **Perf 100 · LCP 0.58 s · A11y 100**        |
| Home, mobile   | Perf 57 · LCP 4.3 s · A11y 93          | Perf 59 · LCP 4.4 s · **A11y 100**          |
| Home, desktop  | Perf 70 · TBT 690 ms · A11y 93         | Perf 68 · TBT ~800 ms · **A11y 100**        |

Best Practices was 96 and SEO 100 on every page except login SEO (63).

**Reading the table honestly:**

- **Login** improved for one clear reason: its background photo was a
  480 KB JPEG sent to every screen. It now goes through `next/image`,
  which sends a resized AVIF/WebP per screen width.
- **Home performance did not change** within measurement noise. The
  3D coin's animation loop now pauses when off screen, which cut total
  main-thread work, but the page's cost is dominated by its 25
  scroll-driven animations and the first render. Making the home page
  faster would mean simplifying those effects, which is a design
  decision, not a bug fix.
- **Login SEO 63 is deliberate:** auth pages carry `noindex` so
  search engines don't list them.
- **Best Practices 96** comes from console errors that are network
  failures to the backend, which wasn't running locally.

## Accessibility (axe-core, full rule set)

Light theme, final build:

| Page                                        | Result                             |
| ------------------------------------------- | ---------------------------------- |
| Home, Login, Dashboard, Transactions, Bills | No violations                      |
| Readiness, Planning, Screener               | No violations                      |
| Goals                                       | 1 accepted item (see below)        |
| Market                                      | 1 accepted item (see below)        |
| Portfolio                                   | Open: allocation chart (see below) |

### What was fixed

| Problem                                                                | Fix                                                                   |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Manifesto "unlit" words 1.76:1; chart amounts 1.5:1; mood score 1.79:1 | Darker text; amounts and score in ink                                 |
| Green, red and teal text failed on the sage cards (3.25–3.5:1)         | Light tokens darkened: gain `#136329`, loss `#9e2118`, teal `#065f53` |
| Skip links came after the menu, so keyboard users tabbed through it    | One "Skip to content" link, first on every app page                   |
| Bills calendar claimed to be a grid without rows                       | It is now a list of days                                              |
| Bill buttons' spoken names didn't contain their visible text           | Names start with the visible text ("Pay ₹1,850 for …")                |
| Heatmap buttons had `role="listitem"`, which dropped `aria-pressed`    | A labelled group of toggle buttons                                    |
| Malformed `<dl>` (proof strip, dashboard pots), skipped heading level  | Correct `<dd>`; headings in order                                     |
| Password toggle tap target too small; ticker outside any landmark      | 32 px minimum; ticker in a labelled `<aside>`                         |

### Accepted items

- **Goals cards and market heatmap cells** (`label-content-name-mismatch`).
  Each card is one link or button whose spoken name starts with its
  visible title ("Emergency fund, 63% saved"). That meets WCAG 2.5.3,
  which asks that the visible label be part of the name. axe is
  stricter and wants all of the card's text in the name; doing that
  would make screen readers read the whole card as one long name.

### Still open

- **Portfolio allocation chart:** the SVG chart is focusable and so are
  its slices (`nested-interactive`), and the slices' names don't match
  their text. Fixing it means reworking how the chart takes keyboard
  focus.
- **Dark theme is only partly audited.** A scripted switch to dark mode
  found 12 low-contrast grey labels on the dashboard (3.81:1) and 2
  items on the market page. The guest banner's dark-mode bug (white
  text on sage) was fixed.
- **Automated checks in CI (week 4, 21 Dec 2026).** Playwright + axe
  (`apps/web/e2e/`) now run on every pull request against the
  production build: WCAG 2.1 A/AA on 7 public pages and 3 guest pages
  (serious or critical violations fail CI), plus browser journeys
  (guest demo; sign-up blocked without consent; sign up, add a
  transaction, advice refused, export, delete account, with the real
  API and Postgres). Light mode and desktop width only; dark mode,
  mobile and the portfolio chart's keyboard focus are still checked by
  hand. The first run found and fixed two issues: the amber "Watch"
  budget label on sage cards (4.22:1, now 5.04:1) and the market
  heatmap cells, whose spoken name didn't match their visible text.

## How to repeat

```powershell
# from apps/web, after `next build`
$env:GUEST_LOGIN_ENABLED = "true"; node ../../node_modules/next/dist/bin/next start -p 3100
```

Then run Lighthouse against `http://localhost:3100/` and
`/auth/login`, and inject axe-core into each page. The site's script
policy only allows scripts that carry the page's nonce, so the
injected `<script>` must copy `nonce` from an existing script.
