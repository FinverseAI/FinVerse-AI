# FinVerse AI — DESIGN.md (Forest & Volt, Phase 0, 30 Nov 2026)

Overridden by Vivek Bartwal, team leader, 30 Nov 2026 — the 30 Nov lock (dark #141518, teal-only accent) was replaced by the Forest & Volt system by his explicit order ('Abhi banao — lock override karke', 30 Nov 23:07 IST). Rollback risk accepted by him.

Reference: Velto restraint (forest + volt + off-white, one accent) + super.money boldness (volt full-bleed, pinned hero morph) + hole.money serif numerals + poulo micro-interactions + decocode editorial punch. The bar is next-level like those five sites — not a competent restyle. If a page is only "fine", rework it.

## Tokens — Forest & Volt (`apps/web/app/globals.css`, `--fv-*` / `--color-fv-*`)

The tokens ride the existing `data-theme` switch on `<html>` (dark forest is the base, `[data-theme="light"]` overrides to the warm cream canvas). The incumbent `--color-dash-*` tokens are untouched in Phase 0 — existing pages keep them until their phase migrates them — except for Fix 5 (1 Dec 2026), which warmed the LIGHT dash surfaces to the cream family (see the note under the light table) because the app shell and landing page paint `--color-dash-bg`, not `--color-fv-canvas`. The documented token board lives at `/design-tokens` (dev reference, not linked from the nav).

### Colour — light theme (warm cream canvas)

| Token      | Value            | Use                                                               |
| ---------- | ---------------- | ----------------------------------------------------------------- |
| `canvas`   | `#FAF6EC`        | main background                                                   |
| `ink`      | `#122D28`        | text, dark cards, header, sidebar                                 |
| `volt`     | `#D5FC65`        | THE accent — one primary action per screen, active nav, key words |
| `sage`     | `#C7D3BA`        | secondary surfaces, icon chips, muted bars                        |
| `paper`    | `#FDFBF5`        | cards on canvas                                                   |
| `hairline` | `#122D28` at 12% | borders, dividers                                                 |
| `gain`     | `#1A7F37`        | gains / income — always with ↑ or a label                         |
| `loss`     | `#C92A1E`        | losses / expenses — always with ↓ or a label                      |
| `muted`    | `#5F6B6A`        | secondary copy, labels                                            |

**Fix 5 — the light dash surfaces are cream too.** The app shell (`.dashboard:not(dialog)`) and the landing page (`.landing-page`) paint `--color-dash-bg`, so warming only the `--fv-*` canvas would have left /dashboard and /planning on the old cool grey. Light dash surfaces, warmed to match: `bg #FAF6EC` (= canvas) · `sidebar` / `surface #FDFBF5` (= paper) · `raised #F3EDDB` · `track` / `inset #ECE4D0`. Dash text on the cream canvas still passes AA: text 14.90 : 1 · muted 6.58 : 1 · accent 5.06 : 1 · green 6.21 : 1 · blue 6.34 : 1 · budget 5.10 : 1 · warning 6.10 : 1 · red 6.07 : 1 (on paper each is equal or better). Dark dash values are unchanged.

**Fix 6 — doodle-pattern landing background (1 Dec 2026).** A WhatsApp-style tiled SVG pattern of thin line-art doodles (candlesticks, ₹ coin, piggy bank, wallet, pie chart, trend arrow, calculator, vault, target) lives behind the landing hero, the three product panels and the finale — plus, by extension, the morph stage (1 Dec 2026, the coin-stack section's doodle behind the stack) and each tour demo frame (Fix 11) — never the preview or any app page. One reusable 320×320 tile (`DoodlePattern`, `apps/web/app/(module-one)/landing-doodle.tsx`), static, `aria-hidden`, `pointer-events: none`, `currentColor` strokes. Three tones, all ≤ 0.10 opacity so text stays fully readable: on-canvas — forest ink 0.055 on light cream, pale sage 0.10 on dark forest; on-forest-panel — sage 0.10 on forest in light, literal forest `#122D28` 0.06 on the off-white panel in dark (the ink token IS the panel background in dark, so the token would be invisible — same hardcoded forest the hero CTAs / morph coins already use); on the near-black finale — pale sage 0.09 in both themes. No new colours, no amounts.

**Fix 7 — global AI chat sidebar + right-edge tag (1 Dec 2026; supersedes the FAB).** One sidebar on every page (landing, auth, dashboard, all app pages, settings), opened by ONE entry point: a long volt edge tag docked to the right edge, vertically centred, bulb icon on top and "Ask FinVerse Agent" written vertically (bottom-to-top), rounded on the left corners, flush to the right edge. The tag is deliberately flashy — strong volt glow, a pulsing ring around the bulb, a slow shimmer sweep, a small pulsing dot — so the eye goes straight to it on arrival; calm motion, static under `prefers-reduced-motion` (hook + media query, the hero's pattern). Volt background, forest `#122D28` text (12.53 : 1 light / 10.06 : 1 dark); on mobile it shrinks and stays vertically centred so it never meets the bottom tab bar. The earlier entry points are gone: the top-bar bulb (app shell + landing header) and the floating FAB were removed 1 Dec 2026, and the pill nav's duplicate "AI Chat" item with them — the sidebar's only entry point is the tag. The sidebar slides in from the right on transform only, non-modal (no backdrop, no scroll lock), closes on Escape or its close button, and on mobile ends 4.75rem above the viewport bottom so the tab bar stays usable (the dock's clearance). It IS the dashboard Ask panel's `AiChat` — same streaming SSE + POST fallback, sources + verified flags + "not advice" line — no second backend. Context-aware via the dock's `finverse:ask-context` event (stock price, dashboard net-worth derivation, readiness score) with a route-based page name + questions as fallback; a figure context only shows on the route that sent it. Guest mode: the flag comes from the server (`GET /api/auth/guest` — the cookie is httpOnly and the profile fixture carries no user field, so neither can be read client-side); until the server answers the chat stays unmounted behind a "Checking your session…" note, and a guest sees the same honest disabled message as the dashboard panel.

**Fix 5 — two surface-as-text uses that only worked in one theme.** The dashboard metric % figures used the metric colour as text: expense sage 1.51 : 1 and savings volt 1.13 : 1 on light paper (both forbidden pairs) — in light only the text is deepened 35% toward ink (sage → 5.90 : 1, volt → 5.06 : 1); the track fills keep the pure colours. The landing forest-panel eyebrow was sage on forest in light but the panel inverts in dark, so the eyebrow vanished on off-white (1.43 : 1) — in dark only it is forest text (13.48 : 1). No single static colour passes on both sides of either inversion, hence the theme-scoped overrides.

### Colour — dark theme (forest canvas)

Canvas becomes forest `#122D28`, ink becomes off-white `#F4F6F1`, cards become `#1A3A33` (forest + one step lighter), hairlines white at 12%. Volt deepens to `#B8E62E` (same hue family, set from measurement — see below). Muted `#A8B5A0`, gain `#4ADE80`, loss `#FF8A7A`.

### Typography

- **Display (money + headlines):** Playfair Display, a Didone-style serif, for the big money figures — net worth, readiness score, goal totals — and, on the landing page, for every headline (hero, section titles, panel sentences, tour card headings, finale). Sentence case, tight leading. One heading weight: **700** (the manifesto paragraph is body copy, not a heading, and keeps 600).
- **UI / data:** Manrope, a geometric-humanist sans, for everything else, with tabular numerals on every ₹ figure. Hierarchy by size/weight, not colour.
- **Scale:** hero figure 64–110px (serif) · page title 40–56px · section title 28–32px · body 15–17px (line-height 1.6) · eyebrow 11–12px letter-spaced uppercase (mono-style), e.g. `PORTFOLIO / TODAY`, `BILLS DUE`.
- **Landing hierarchy (13 Dec 2026 typography pass):** a section's title is its loudest line, so landing section titles use the page-title token `--text-fv-title` (40–56px), and anything inside a section sits below it — tour card headings 27–36px. (App pages keep 28–32px section titles under their 40–56px page titles.) Body lines cap at ~65 characters. Headings use `text-wrap: balance`, paragraphs `text-wrap: pretty`. 
- **Landing display scale (13 Dec 2026 add-ons):** four display tokens only: `--text-fv-hero` (hero) > `--text-fv-display` (finale, 40–72px) > `--text-fv-title` (section titles, proof heading, panel sentences, 40–56px) > `--text-fv-heading` (tour cards and the manifesto paragraph at weight 500, 27–36px). Stat figures keep their own sizes. One accent word per headline in Playfair italic (`styles.accent`, a real italic face). Section titles grow 500→700 weight as they scroll in, driven by `--fv-enter`, so reduced motion stays at 700. Titled sections are numbered by a CSS counter on their eyebrow (hidden from screen readers).
- **Microcopy:** small uppercase mono labels for secondary states — `SIP / ACTIVE`, `BILL DUE / 3 DAYS`, `GOAL / 68% FUNDED`, `LIVE PRICE / 15-MIN DELAY`, `AI SUGGESTION / NOT ADVICE`.
- **App-wide UI font (13 Dec 2026):** `--font-sans` and `<body>` are Manrope, so every page and the AI drawer use it; Geist sans is no longer loaded (Geist Mono stays for mono labels). On the dashboard, figures, chart axes and goal scales are Manrope with tabular numerals; its serif page and section headings use the one heading weight, 700. Weights stay on 400/500/600/700 (no 550/650).
- **Fonts are self-hosted:** Manrope + Playfair Display (upright + italic, variable) as woff2 in `apps/web/app/fonts/`, wired via `@font-face` in `globals.css`. The build never depends on a font CDN fetch. Fallbacks — sans: `system-ui` stack; serif: Georgia, "Times New Roman", serif.

### Shape, spacing, elevation

- Cards 20–24px radius (`--fv-radius-card: 22px`); primary CTAs, segmented controls and filter chips fully rounded (999px pills); small tags 12–16px.
- Cards are flat: 1px hairline border, very soft diffuse shadow, no heavy elevation. Dark hero cards are borderless — colour alone.
- Spacing: 16–24px card padding, 12–16px list-row gaps, 80–120px between page sections; one idea per card.
- **No gradients** on surfaces. The only gradient allowed is the single floating action card ("Ask AI").

## Design principles (the test every screen must pass)

1. **Numerals first.** Money is the biggest thing on every screen — one huge tabular figure, small grey label above it, paise smaller.
2. **Colour means money, nothing else.** Volt = the one primary action per screen. Green/red = gain/loss only, always paired with a label or arrow, never colour alone. Everything else is ink, off-white, sage, hairlines.
3. **One idea per screen, one action per screen.** A dashboard section does one job; a page has one primary CTA. Clutter is removed, not restyled.
4. **Motion signals state, never decorates.** A number counts up because it changed; a card greys because it is frozen; a section reveals because you arrived. No motion exists just to be seen.
5. **Honest by default.** Mixed totals are never shown as one number; every AI answer carries its source and a "not advice" line; thin data shows "Not enough data yet" instead of an invented insight; every price carries its delay label.
6. **Proof over adjectives.** Dated, verifiable numbers (XIRR, savings rate, bills on time, vs NIFTY 50) with a collapsible full report — instead of marketing copy about the product.

## Motion tokens

- Reveal: blur-to-sharp + fade-up on scroll, 500ms ease-out, staggered 60ms per card.
- Numbers: count-up 600ms ease-out when a value changes or first appears.
- State changes (freeze, select, tab switch): instant swap, ≤150ms — communicated by content, not by a slide.
- Landing hero: one pinned scroll-morph (coins → portfolio donut → goal trophy), then normal scroll. No full scroll-jacking.
- Hover: underline in volt for links; cards dim + reveal a ↗ chip; buttons invert/fill. No bounce anywhere.
- Loading/sync: thin progress bar + `Syncing 000–100` monospace counter with a small line-art ₹ coin — never a spinner.
- Theme toggle: full re-theme incl. charts, 300ms cross-fade.
- **Reduced motion:** `prefers-reduced-motion` disables all of the above except instant state swaps. **Performance budget:** every screen interactive in under 2s on the Render free tier after warm-up; no animation may block input.

**Fix 10 — Awwwards-inspired motion (1 Dec 2026).** Source: the Awwwards "CSS & JS Animations" collection (145 items; first 32 read on 1 Dec 2026) — "On-scroll animations", "Text Morphing" (Studiogusto "Big Title Interaction"), "Random Shapes – Page Transitions" (igma, with the related "Panel transition" / "Page Transition" elements), "Button", "Contact Hover Animation", "List Hover" — plus the shared winners' pattern of hand-tuned cubic-bezier easings (no default ease). Applied, Forest & Volt tokens only, transform/opacity only:

- Hero headline rises word by word out of masks, 50ms apart, 550ms on the new `--fv-ease-expressive: cubic-bezier(0.16, 1, 0.3, 1)` (sped up 1 Dec 2026 — the old 700ms/70ms entrance left the subtext and buttons missing for over a second on load); the volt phrase's highlight lives on the rising inner span, so its bar arrives with the word instead of sitting empty above it; descenders clear the mask (0.12em bottom padding, compensating margin).
- Hero eyebrow / sub / actions / note load-stagger on the existing `.fv-motion-reveal` (0/150/250/350ms).
- Section reveals via a new `Reveal` component (`landing-reveal.tsx`): IntersectionObserver, once, adds `.fv-motion-reveal` only after mount — content is never hidden (the Item 15 rule); reduced motion renders the final state.
- Page transition: every route change enters fade + 14px rise, 350ms, expressive ease, via a pathname-keyed wrapper in the root layout (`components/page-transition.tsx`, fill backwards-only so no transform persists to trap sticky/fixed descendants). React's `<ViewTransition>` is NOT exported by the installed react 19.2.8 (verified) — the Next docs' ViewTransition pattern needs a React upgrade first; this is the no-dependency equivalent.
- Buttons: arrow slides 4px on the three pill actions; secondary link underline sweeps to volt; footer links get a volt underline sweeping in from the left (scaleX).
- Deliberately NOT done: preloader (delays first paint), WebGL/gradient backgrounds (gradients banned), sliders/carousel (tour = Fix 11), vault visual (Fix 12), manifesto layout/right side (Fix 13), coin stack (Fix 9), FAB/sidebar (Fix 7), shell (Fix 8), tables/forms/data (instant by rule).

**Fix 11 — tour slides, free-flowing demos with real content (1 Dec 2026).** Vivek: the tour slides felt too empty. Every demo frame now carries real derived content: the Add demo shows the three newest current-month transactions; Bills shows all six demo bills with due labels against today (the demo pays the electricity bill); Goals shows a mini progress bar per goal plus the saved/total across goals; Portfolio shows the per-holding gain and the largest holding; Screener shows the real shortlist — the chips (P/E < 25, ROE > 15%, large cap ≥ ₹1 lakh crore) applied to the seven stocks that carry demo fundamentals, market-cap order — plus why the rest missed and the count of the ten that carry no fundamentals and can never be screened (the old rows were wrong: RELIANCE P/E 28.4 and TCS P/E 26.1 both fail the chips); AI shows the grocery breakdown behind its answer. Composition loosens the grid: staggered list rows, varied element sizes, even slides drop their demo below the copy, and the Fix 6 doodle tile at canvas tone fills each frame behind the content — a deliberate extension of Fix 6, which had scoped the doodle to hero/panels/finale only. Flow-in entrances (8px rise + fade, expressive ease, staggered) on loop beats; reduced motion renders the static final state (useLoop returns the last step, no timers). No new colours, no invented amounts.

### Where animation lives

| Surface            | Animation                                           |
| ------------------ | --------------------------------------------------- |
| Landing hero       | One pinned morph (coins → donut → trophy)           |
| Landing tour       | Scroll-snap deck + left rail + top progress bar     |
| Landing demos      | Looping in-frame flows with Replay                  |
| Landing manifesto  | Grey → ink word-by-word fill                        |
| Dashboard hero     | Count-up on first paint + on month change           |
| Dashboard sections | Blur-to-sharp + fade-up, 60ms stagger               |
| Goal gauges        | Liquid fill on load                                 |
| Portfolio          | Constellation graph settles from centre; Deck flip  |
| Market movers      | Stacked-card deck, prev/next arrows                 |
| Numbers everywhere | Count-up 600ms on change                            |
| Money moves        | Review screen → receipt → toast                     |
| Sync/loading       | 000–100 counter + line-art ₹ coin                   |
| AI chat            | Suggestion chips; answers stream in; sources listed |
| Theme toggle       | Full re-theme incl. charts, 300ms cross-fade        |
| Hover everywhere   | Volt underline / dim + ↗ chip / invert-fill         |

**What is NOT animated:** tables, filters, form inputs, the screener grid, settings toggles. Dense data stays instant — motion is for arrival, state change and celebration only.

## Contrast — measured, not asserted (WCAG AA ≥ 4.5 : 1)

Computed with the relative-luminance formula in `scripts/check-contrast.mjs` (run: `node scripts/check-contrast.mjs` — exits non-zero if any required pair fails). The same checks run in `apps/web/test/design-tokens.test.mjs`.

Light theme — ink on canvas 13.59 : 1 · ink on paper 14.17 : 1 · ink on volt 12.53 : 1 · ink on sage 9.40 : 1 · muted on canvas 5.12 : 1 · muted on paper 5.34 : 1 · gain on canvas 4.71 : 1 · gain on paper 4.91 : 1 · loss on canvas 5.08 : 1 · loss on paper 5.29 : 1.

Dark theme — ink (off-white) on forest 13.48 : 1 · ink on card 11.37 : 1 · volt #B8E62E on forest 10.06 : 1 · volt on card 8.48 : 1 · forest text on volt 10.06 : 1 · muted on forest 6.83 : 1 · muted on card 5.76 : 1 · gain on forest 8.42 : 1 · gain on card 7.10 : 1 · loss on forest 6.40 : 1 · loss on card 5.40 : 1.

### Forbidden pairs (measured failures — never use)

- Volt text on the light canvas: **1.08 : 1**. Volt is a surface, never text on light. Ink text on volt is 12.53 : 1.
- Sage text on the canvas: **1.45 : 1**. Sage is a surface/chip fill only. Ink on sage is 9.40 : 1.
- Light gain `#1A7F37` (2.89 : 1) and light loss `#D92D20` (3.04 : 1) on forest — the dark theme uses `#4ADE80` / `#FF8A7A` instead.

### Plan values adjusted to the nearest passing value

- Muted (light) `#6B7280` measured 4.44 : 1 — just short of AA. Shipped `#5F6B6A` at 5.12 : 1.
- Loss (light) `#D92D20` measured 4.44 : 1 — just short of AA. Shipped `#C92A1E` at 5.08 : 1.
- Dark volt `#B8E62E` chosen from measurement: 10.06 : 1 on forest, 8.48 : 1 on cards — same hue family, deepened for AA. (The light volt `#D5FC65` already passes on forest at 12.53 : 1; the deepening is a deliberate dark-theme step, not a fix.)
- Dark loss `#F97066` measured 5.26 : 1 on forest but 4.44 : 1 on cards — shipped `#FF8A7A` (6.40 : 1 / 5.40 : 1) so loss text passes on card surfaces too.

## Rules (carried over)

- One accent, one bright element per screen (a chart, a readiness ring, a real holding table). Chrome stays quiet: hairline borders, flat surfaces, no gradient mesh, no glass blur on top of blur.
- Money always in tabular figures, ₹ prefix, no invented amounts, no fake counts.
- Every screen ships empty / loading / error states. Every button goes somewhere. No dead nav links.
- Real data only: Yahoo prices cached + stale-marked, readiness from the deterministic formula, LLM answers carry verified numbers or a fallback flag.

## Follow-up fix round (1 Dec 2026)

On top of the 16-commit fix batch (418d6e8, live 1 Dec ~13:47 IST), a follow-up round fixed what the live verification (1 Dec 13:50–13:53 IST, 1919×998) found, plus Vivek's later asks. **Both-themes rule (1 Dec, Vivek):** every design, texture and animation must suit BOTH themes (light cream + dark forest) — verify each in both. Everything below ships in both themes.

- **Tour Goals gauge (was 0% funded):** the slide label now uses the true derived percent (₹1,50,000 of ₹3,00,000 = 50% funded); the gauge bar still animates.
- **Manifesto fill:** the word-by-word fill now completes once the paragraph is in view (the old denominator demanded the paragraph's bottom reach 55% of viewport height).
- **Hero entrance:** the volt highlight rides the rising inner span (never an empty bar over a clipped word); the rise is 550ms/50ms and the sub/actions/note arrive at 50/120/190ms (see the Fix 10 note).
- **Tour gaps:** slides hug their content (no full-viewport empty bands); snap + rail tracking unchanged.
- **Coin-stack section:** the Fix 5 sparse-section fill (bigger stack, doodle behind, 240vh) is superseded by **Volt Coin Rain** — Vivek's pick (option #1 of 4 Awwwards-researched options, 1 Dec 2026; Jon Kantner's "The Emoji Train" + "Flipping Out", technique borrowed, not copied). Fast rain in the left/right gutters (~60% volt ₹ coins, ~25% candlesticks, ~15% banknotes, 1.2–2.2s falls, tumbling end-over-end); every 6s a hero coin arcs in, bounces once off the top coin and lands, the stack dips 2–3px and a volt glow pulses. Fallen coins fade above the floor line; nothing crosses the centre clear-zone or the caption band. CSS-only core (30 nodes, 8 per gutter on mobile), seeded randomisation so SSR and hydration agree, transform/opacity only, paused off-screen, static scatter under reduced motion. Dark: volt rain on forest; light: forest discs with volt ₹ on cream. The ambient rain runs through all three morph stages; only the hero coin fades with the coins stage. The hero's landing offset is tuned by eye — confirm in the browser pass.
- **Dashboard hero:** the trend chart owns the left column and flexes to the row height (the tall net-worth card no longer leaves an empty column); the section rail sits inset (left-6) so its dots are fully inside the viewport. The chart's steep-drop-then-flat shape is the real demo data — data and scale untouched.
- **AI chat entry:** see the Fix 7 note — the FAB + top-bar bulb are gone, replaced by the flashy right-edge tag; the pill nav's duplicate "AI Chat" item is removed.
- **Market:** the demo watchlist grows 4 → 16 NSE large-caps, no inner scroll (the landing strip's "tracked stocks" count follows it); guests read live Yahoo headlines (top 10, six symbols, never invented — a failed feed shows the honest empty state); benchmark lines go red when in loss, per line, legend to match (theme-aware `--color-dash-red`).
- **Shield + ₹ steps toys:** both product-panel toys loop on calm 6s cycles (vault pattern): the shackle snaps shut, the shield glows/pulses, a check draws in; the three note stacks build one by one and a ₹ coin hops up the steps. Reduced motion renders the locked / built states statically.
- **Dashboard reorganisation:** one vertical rhythm — activity tools on top, hero (§01 Overview) first, then §02 Bills due, §03 Goals, §04 Portfolio, §05 Spending analysis, §06 Cash flow history (un-buried from the collapsed `<details>`), §07 Financial insights (was unnumbered), §08 Ask FinVerse. The old unlabelled widgets strip is split into its three widgets, each folded into its section (receipt → §02, budget gauge → §03, net-flow candles → §06). Two spacing values only: 16px between sections, 12px inside a section. Nothing deleted for content reasons.
- **Open flags from the round (not built):** the card Vivek screenshotted is the MarketwatchRail in the market shell (left column on market pages incl. the overview) — it reads the same 16-item watchlist, so no new overview card was needed; the dashboard Header's bell + Add transaction sit under the shell TopBar's bell + Add menu — a consolidation candidate, not done here.

## Skill stack (installed 30 Nov 2026, in `~/workspace/custom-skills/`)

Order of use: `antislop` audit → `awesome-design-md` (Stripe/Linear reference) → `impeccable` shape/critique → `tailwind-design-system` tokens → `better-ui` + `motion-craft` polish → `web-design-guidelines` review → `ponytail` (smallest diff) → `superpowers-tdd` + `superpowers-verification` (tests + verify by looking). `ui-ux-pro-max` for style/palette lookup when a new screen has no reference. `napkin` (`.claude/napkin.md`) carries the lessons between sessions.
