# FinVerse AI — DESIGN.md (locked, 30 Nov 2026)

Reference: Stripe discipline + Linear density, on FinVerse's own tokens. Do not rebrand. Do not add purple gradients, glows, or a new accent colour.

## Tokens (incumbent, from `apps/web/app/globals.css` — keep)

- Dark: bg `#141518`, sidebar `#1f2125`, surface `#24262b`, raised `#292b30`, inset `#0b0b0c`, border `rgba(255,255,255,0.10)`, text `#e6e6e6`, muted `#8b8f98`
- Light: bg `#eeeff1`, surface `#f9f9fa`, text `#202125`, muted `#56585f`
- One accent: teal `#2dd4bf` (dark) / `#087768` (light). Green `#7fd68a`, blue `#2fb5c9`, warning `#ebc184`, red `#f2a0a7` — semantic only, never decorative.
- Money always in tabular figures, ₹ prefix, no invented amounts, no fake counts.

## Rules

- One accent, one bright element per screen (a chart, a readiness ring, a real holding table). Chrome stays quiet: hairline borders, flat surfaces, no gradient mesh, no glass blur on top of blur.
- Radius: cards 12px, inputs/buttons 8px. No `rounded-3xl` everywhere.
- Type: system sans, display 28–32px / 600, body 14–16px, labels 12px uppercase only for section labels, never for headlines.
- Motion: 150–250ms ease-out only, for state change (expand, toast, number tick). No pulsing, no floating blobs, no entrance choreography on a dashboard.
- Every screen ships empty / loading / error states. Every button goes somewhere. No dead nav links.
- Real data only: Yahoo prices cached + stale-marked, readiness from the deterministic formula, LLM answers carry verified numbers or a fallback flag.

## Skill stack (installed 30 Nov 2026, in `~/workspace/custom-skills/`)

Order of use: `antislop` audit → `awesome-design-md` (Stripe/Linear reference) → `impeccable` shape/critique → `tailwind-design-system` tokens → `better-ui` + `motion-craft` polish → `web-design-guidelines` review → `ponytail` (smallest diff) → `superpowers-tdd` + `superpowers-verification` (tests + verify by looking). `ui-ux-pro-max` for style/palette lookup when a new screen has no reference. `napkin` (`.claude/napkin.md`) carries the lessons between sessions.
