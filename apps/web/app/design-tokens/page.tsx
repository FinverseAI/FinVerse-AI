import type { Metadata } from "next";
import { CountUpDemo, RevealDemo, SwapDemo, ThemeToggleButton } from "./demos";

export const metadata: Metadata = {
  title: "Design tokens — Forest & Volt",
  description:
    "FinVerse Forest & Volt design tokens: colour, type, shape, motion and measured WCAG AA contrast in both themes. Dev reference, not a product page.",
};

/**
 * Forest & Volt token board (Phase 0, Velto's "Board 08").
 * Dev/design reference only — deliberately NOT linked from the nav.
 * Every swatch and sample reads the --fv-* tokens live, so flipping the
 * theme re-themes this whole page. Token values and labels only here:
 * no demo money figures, no invented amounts.
 */

const SWATCHES = [
  {
    name: "Canvas",
    token: "--color-fv-canvas",
    light: "#F4F6F1",
    dark: "#122D28",
    use: "Main background",
    text: "var(--color-fv-ink)",
  },
  {
    name: "Ink",
    token: "--color-fv-ink",
    light: "#122D28",
    dark: "#F4F6F1",
    use: "Text, dark cards, header",
    text: "var(--color-fv-canvas)",
  },
  {
    name: "Volt",
    token: "--color-fv-volt",
    light: "#D5FC65",
    dark: "#B8E62E",
    use: "THE accent — one primary action per screen",
    text: "#122d28",
  },
  {
    name: "Sage",
    token: "--color-fv-sage",
    light: "#C7D3BA",
    dark: "#C7D3BA",
    use: "Secondary surfaces, icon chips",
    text: "#122d28",
  },
  {
    name: "Paper",
    token: "--color-fv-paper",
    light: "#FFFFFF",
    dark: "#1A3A33",
    use: "Cards on canvas",
    text: "var(--color-fv-ink)",
  },
  {
    name: "Gain",
    token: "--color-fv-gain",
    light: "#1A7F37",
    dark: "#4ADE80",
    use: "Gains / income — always with ↑ or a label",
    // Canvas-var text passes on the gain fill in both themes: off-white
    // on light #1A7F37, forest on dark #4ADE80.
    text: "var(--color-fv-canvas)",
  },
  {
    name: "Loss",
    token: "--color-fv-loss",
    light: "#C92A1E",
    dark: "#FF8A7A",
    use: "Losses / expenses — always with ↓ or a label",
    // Same rule as Gain: off-white on light #C92A1E, forest on dark #FF8A7A.
    text: "var(--color-fv-canvas)",
  },
  {
    name: "Muted",
    token: "--color-fv-muted",
    light: "#5F6B6A",
    dark: "#A8B5A0",
    use: "Secondary copy, labels",
    text: "var(--color-fv-canvas)",
  },
] as const;

const TYPE_SAMPLES = [
  {
    name: "Hero figure",
    spec: "64–110px · Playfair Display · tight leading",
    sample: "Forest & Volt",
    className: "font-fv-serif text-fv-hero",
    note: "Big money figures only — net worth, score, goal totals.",
  },
  {
    name: "Page title",
    spec: "40–56px · Manrope 700",
    sample: "Your money, made clear.",
    className: "font-fv-sans text-fv-title font-bold",
    note: "One idea per page, sentence case.",
  },
  {
    name: "Section title",
    spec: "28–32px · Manrope 600",
    sample: "Money in & out",
    className: "font-fv-sans text-fv-section font-semibold",
    note: "Numbered editorial sections: 01 / MONEY IN & OUT.",
  },
  {
    name: "Body",
    spec: "15–17px · line-height 1.6 · tabular numerals",
    sample:
      "Every rupee has a job. Colour means money and nothing else — volt is the one primary action, green and red are gain and loss only.",
    className: "font-fv-sans text-fv-body",
    note: "Hierarchy by size and weight, never by colour.",
  },
  {
    name: "Eyebrow",
    spec: "11–12px · uppercase · letterspaced",
    sample: "Portfolio / Today",
    className:
      "font-fv-sans text-fv-eyebrow font-semibold uppercase tracking-[0.12em]",
    note: "Mono-style microcopy: SIP / ACTIVE, BILL DUE / 3 DAYS.",
  },
] as const;

type ContrastRow = {
  text: string;
  surface: string;
  ratio: string;
  verdict: "PASS" | "FAIL — never use";
};

const LIGHT_CONTRAST: ContrastRow[] = [
  {
    text: "Ink #122D28",
    surface: "Canvas #F4F6F1",
    ratio: "13.48 : 1",
    verdict: "PASS",
  },
  {
    text: "Ink #122D28",
    surface: "Paper #FFFFFF",
    ratio: "14.67 : 1",
    verdict: "PASS",
  },
  {
    text: "Ink #122D28",
    surface: "Volt #D5FC65",
    ratio: "12.53 : 1",
    verdict: "PASS",
  },
  {
    text: "Ink #122D28",
    surface: "Sage #C7D3BA",
    ratio: "9.40 : 1",
    verdict: "PASS",
  },
  {
    text: "Muted #5F6B6A",
    surface: "Canvas #F4F6F1",
    ratio: "5.08 : 1",
    verdict: "PASS",
  },
  {
    text: "Muted #5F6B6A",
    surface: "Paper #FFFFFF",
    ratio: "5.53 : 1",
    verdict: "PASS",
  },
  {
    text: "Gain #1A7F37",
    surface: "Canvas #F4F6F1",
    ratio: "4.67 : 1",
    verdict: "PASS",
  },
  {
    text: "Gain #1A7F37",
    surface: "Paper #FFFFFF",
    ratio: "5.08 : 1",
    verdict: "PASS",
  },
  {
    text: "Loss #C92A1E",
    surface: "Canvas #F4F6F1",
    ratio: "5.03 : 1",
    verdict: "PASS",
  },
  {
    text: "Loss #C92A1E",
    surface: "Paper #FFFFFF",
    ratio: "5.48 : 1",
    verdict: "PASS",
  },
  {
    text: "Volt #D5FC65",
    surface: "Canvas #F4F6F1",
    ratio: "1.08 : 1",
    verdict: "FAIL — never use",
  },
  {
    text: "Sage #C7D3BA",
    surface: "Canvas #F4F6F1",
    ratio: "1.43 : 1",
    verdict: "FAIL — never use",
  },
];

const DARK_CONTRAST: ContrastRow[] = [
  {
    text: "Ink #F4F6F1",
    surface: "Forest #122D28",
    ratio: "13.48 : 1",
    verdict: "PASS",
  },
  {
    text: "Ink #F4F6F1",
    surface: "Card #1A3A33",
    ratio: "11.37 : 1",
    verdict: "PASS",
  },
  {
    text: "Volt #B8E62E",
    surface: "Forest #122D28",
    ratio: "10.06 : 1",
    verdict: "PASS",
  },
  {
    text: "Volt #B8E62E",
    surface: "Card #1A3A33",
    ratio: "8.48 : 1",
    verdict: "PASS",
  },
  {
    text: "Ink #122D28",
    surface: "Volt #B8E62E",
    ratio: "10.06 : 1",
    verdict: "PASS",
  },
  {
    text: "Muted #A8B5A0",
    surface: "Forest #122D28",
    ratio: "6.83 : 1",
    verdict: "PASS",
  },
  {
    text: "Muted #A8B5A0",
    surface: "Card #1A3A33",
    ratio: "5.76 : 1",
    verdict: "PASS",
  },
  {
    text: "Gain #4ADE80",
    surface: "Forest #122D28",
    ratio: "8.42 : 1",
    verdict: "PASS",
  },
  {
    text: "Gain #4ADE80",
    surface: "Card #1A3A33",
    ratio: "7.10 : 1",
    verdict: "PASS",
  },
  {
    text: "Loss #FF8A7A",
    surface: "Forest #122D28",
    ratio: "6.40 : 1",
    verdict: "PASS",
  },
  {
    text: "Loss #FF8A7A",
    surface: "Card #1A3A33",
    ratio: "5.40 : 1",
    verdict: "PASS",
  },
];

function SectionHeading({
  index,
  title,
  blurb,
}: {
  index: string;
  title: string;
  blurb: string;
}) {
  return (
    <header className="mb-8">
      <p className="font-fv-sans text-fv-eyebrow font-semibold uppercase tracking-[0.12em] text-[var(--color-fv-muted)]">
        {index} / {title}
      </p>
      <h2 className="font-fv-serif text-fv-section mt-2 text-[var(--color-fv-ink)]">
        {title}
      </h2>
      <p className="mt-2 max-w-2xl text-[var(--text-fv-body)] leading-[1.6] text-[var(--color-fv-muted)]">
        {blurb}
      </p>
    </header>
  );
}

function ContrastTable({
  rows,
  caption,
}: {
  rows: ContrastRow[];
  caption: string;
}) {
  return (
    <div className="overflow-x-auto rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)]">
      <table className="w-full min-w-[36rem] border-collapse bg-[var(--color-fv-paper)] text-left text-sm">
        <caption className="px-4 py-3 text-left font-semibold text-[var(--color-fv-ink)]">
          {caption}
        </caption>
        <thead>
          <tr className="border-b border-[var(--color-fv-hairline)] text-[var(--color-fv-muted)]">
            <th className="px-4 py-3 font-medium">Text</th>
            <th className="px-4 py-3 font-medium">Surface</th>
            <th className="px-4 py-3 font-medium tabular-nums">Ratio</th>
            <th className="px-4 py-3 font-medium">WCAG AA (≥ 4.5 : 1)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={`${row.text}-${row.surface}`}
              className="border-b border-[var(--color-fv-hairline)] last:border-0"
            >
              <td className="px-4 py-3 text-[var(--color-fv-ink)]">
                {row.text}
              </td>
              <td className="px-4 py-3 text-[var(--color-fv-ink)]">
                {row.surface}
              </td>
              <td className="px-4 py-3 tabular-nums text-[var(--color-fv-ink)]">
                {row.ratio}
              </td>
              <td
                className="px-4 py-3 font-semibold"
                style={{
                  color:
                    row.verdict === "PASS"
                      ? "var(--color-fv-gain)"
                      : "var(--color-fv-loss)",
                }}
              >
                {row.verdict}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DesignTokensPage() {
  return (
    <main className="fv-theme-fade min-h-screen bg-[var(--color-fv-canvas)] font-fv-sans text-[var(--color-fv-ink)]">
      <div className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-8">
          <p className="font-fv-sans text-fv-eyebrow font-semibold uppercase tracking-[0.12em] text-[var(--color-fv-muted)]">
            FinVerse · Design system · Board 08
          </p>
          <ThemeToggleButton />
        </div>

        {/* Hero — one volt panel, forest serif. Bold in both themes. */}
        <section className="mt-8 rounded-[var(--fv-radius-card)] bg-[var(--color-fv-volt)] px-6 py-12 sm:px-12 sm:py-16">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#122d28]">
            Forest &amp; Volt · Phase 0
          </p>
          <h1 className="font-fv-serif text-fv-hero mt-4 text-[#122d28]">
            Forest &amp; Volt.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-[1.6] text-[#122d28]">
            One forest. One volt. Money in serif, everything else in Manrope.
            Colour means money and nothing else.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            {[
              "Light canvas #F4F6F1",
              "Dark forest #122D28",
              "Volt #D5FC65 / #B8E62E",
              "Manrope + Playfair",
            ].map((chip) => (
              <span
                key={chip}
                className="rounded-[var(--fv-radius-pill)] border border-[#122d28]/25 px-3 py-1 text-xs font-semibold text-[#122d28]"
              >
                {chip}
              </span>
            ))}
          </div>
        </section>

        <p className="mt-6 text-sm leading-[1.6] text-[var(--color-fv-muted)]">
          Dev reference — not linked from the nav. Tokens live in{" "}
          <code>apps/web/app/globals.css</code> as <code>--fv-*</code> /{" "}
          <code>--color-fv-*</code>, riding the existing <code>data-theme</code>{" "}
          switch (dark forest is the base,{" "}
          <code>[data-theme=&quot;light&quot;]</code> overrides to the off-white
          canvas). Fonts are self-hosted woff2 in <code>app/fonts/</code> — the
          build never fetches a font CDN.
        </p>

        {/* 01 / Colour */}
        <section className="mt-[var(--fv-space-section)]">
          <SectionHeading
            index="01"
            title="Colour"
            blurb="Four colours, one accent. Volt is the single primary action per screen; green and red are gain and loss only, always paired with a label or arrow — never colour alone. Hairlines are forest at 12% (light) and white at 12% (dark)."
          />
          <div className="grid gap-[var(--fv-space-row)] sm:grid-cols-2 lg:grid-cols-4">
            {SWATCHES.map((swatch) => (
              <figure
                key={swatch.name}
                className="overflow-hidden rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)]"
              >
                <div
                  className="flex h-28 flex-col justify-between p-4"
                  style={{
                    background: `var(${swatch.token})`,
                    color: swatch.text,
                  }}
                >
                  <span className="font-fv-serif text-2xl">{swatch.name}</span>
                  <span className="text-xs font-semibold uppercase tracking-[0.08em]">
                    {swatch.light}
                    {swatch.light !== swatch.dark ? ` / ${swatch.dark}` : ""}
                  </span>
                </div>
                <figcaption className="bg-[var(--color-fv-paper)] px-4 py-3">
                  <p className="text-xs leading-[1.6] text-[var(--color-fv-muted)]">
                    <code className="text-[var(--color-fv-ink)]">
                      {swatch.token}
                    </code>
                    <br />
                    {swatch.use}
                  </p>
                </figcaption>
              </figure>
            ))}
            <figure className="overflow-hidden rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)]">
              <div className="flex h-28 flex-col justify-between border-b border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-4">
                <span className="font-fv-serif text-2xl text-[var(--color-fv-ink)]">
                  Hairline
                </span>
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--color-fv-muted)]">
                  12% · 1px borders
                </span>
              </div>
              <figcaption className="bg-[var(--color-fv-paper)] px-4 py-3">
                <p className="text-xs leading-[1.6] text-[var(--color-fv-muted)]">
                  <code className="text-[var(--color-fv-ink)]">
                    --color-fv-hairline
                  </code>
                  <br />
                  Borders and dividers only — never text.
                </p>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* 02 / Type */}
        <section className="mt-[var(--fv-space-section)]">
          <SectionHeading
            index="02"
            title="Type"
            blurb="Two voices: a Didone-style serif (Playfair Display) for the big money figures only, and a geometric sans (Manrope, tabular numerals) for everything else. Hierarchy by size and weight, not by colour."
          />
          <div className="divide-y divide-[var(--color-fv-hairline)] rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)]">
            {TYPE_SAMPLES.map((sample) => (
              <div
                key={sample.name}
                className="grid gap-2 p-[var(--fv-space-card)] md:grid-cols-[12rem_1fr] md:gap-6"
              >
                <div>
                  <p className="text-sm font-semibold text-[var(--color-fv-ink)]">
                    {sample.name}
                  </p>
                  <p className="mt-1 text-xs leading-[1.6] text-[var(--color-fv-muted)]">
                    {sample.spec}
                  </p>
                  <p className="mt-1 text-xs leading-[1.6] text-[var(--color-fv-muted)]">
                    {sample.note}
                  </p>
                </div>
                <p
                  className={`${sample.className} break-words text-[var(--color-fv-ink)]`}
                >
                  {sample.sample}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 03 / Shape & space */}
        <section className="mt-[var(--fv-space-section)]">
          <SectionHeading
            index="03"
            title="Shape & space"
            blurb="Cards are flat: a 1px hairline, a very soft diffuse shadow, no heavy elevation. Primary actions are full pills; small tags keep a soft corner. No gradients on surfaces."
          />
          <div className="grid gap-[var(--fv-space-row)] md:grid-cols-3">
            <div className="rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-[var(--fv-space-card)]">
              <p className="font-fv-serif text-xl text-[var(--color-fv-ink)]">
                Card · 22px
              </p>
              <p className="mt-2 text-sm leading-[1.6] text-[var(--color-fv-muted)]">
                Radius 20–24px, padding 16–24px, one idea per card. Token:{" "}
                <code>--fv-radius-card</code>.
              </p>
            </div>
            <div className="rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-[var(--fv-space-card)]">
              <p className="font-fv-serif text-xl text-[var(--color-fv-ink)]">
                Pill · 999px
              </p>
              <p className="mt-3">
                <span className="inline-block rounded-[var(--fv-radius-pill)] bg-[var(--color-fv-volt)] px-4 py-2 text-sm font-bold text-[#122d28]">
                  Add money
                </span>
              </p>
              <p className="mt-3 text-sm leading-[1.6] text-[var(--color-fv-muted)]">
                Primary CTAs, segmented controls, filter chips. Token:{" "}
                <code>--fv-radius-pill</code>.
              </p>
            </div>
            <div className="rounded-[var(--fv-radius-card)] border border bg-[var(--color-fv-paper)] p-[var(--fv-space-card)]">
              <p className="font-fv-serif text-xl text-[var(--color-fv-ink)]">
                Tag · 14px
              </p>
              <p className="mt-3 flex flex-wrap gap-2">
                <span className="rounded-[var(--fv-radius-tag)] bg-[var(--color-fv-sage)] px-3 py-1 text-xs font-semibold text-[#122d28]">
                  Large cap
                </span>
                <span className="rounded-[var(--fv-radius-tag)] border border-[var(--color-fv-hairline)] px-3 py-1 text-xs font-semibold text-[var(--color-fv-muted)]">
                  Dividend
                </span>
              </p>
              <p className="mt-3 text-sm leading-[1.6] text-[var(--color-fv-muted)]">
                Small tags 12–16px. Token: <code>--fv-radius-tag</code>.
              </p>
            </div>
          </div>
          <p className="mt-4 text-sm text-[var(--color-fv-muted)]">
            List rows gap 12–16px (<code>--fv-space-row</code>); page sections
            sit 80–120px apart (<code>--fv-space-section</code>).
          </p>
        </section>

        {/* 04 / Motion */}
        <section className="mt-[var(--fv-space-section)]">
          <SectionHeading
            index="04"
            title="Motion"
            blurb="Motion signals state, never decorates. A number counts up because it changed; a section reveals because you arrived. Theme changes cross-fade in 300ms. Reduced motion disables all of it except instant state swaps."
          />
          <div className="grid gap-[var(--fv-space-row)] md:grid-cols-3">
            <div className="rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-[var(--fv-space-card)]">
              <h3 className="font-fv-serif text-xl text-[var(--color-fv-ink)]">
                Reveal
              </h3>
              <div className="mt-4">
                <RevealDemo />
              </div>
            </div>
            <div className="rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-[var(--fv-space-card)]">
              <h3 className="font-fv-serif text-xl text-[var(--color-fv-ink)]">
                Count-up
              </h3>
              <div className="mt-4">
                <CountUpDemo />
              </div>
            </div>
            <div className="rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-[var(--fv-space-card)]">
              <h3 className="font-fv-serif text-xl text-[var(--color-fv-ink)]">
                State swap
              </h3>
              <div className="mt-4">
                <SwapDemo />
              </div>
            </div>
          </div>
        </section>

        {/* 05 / Contrast */}
        <section className="mt-[var(--fv-space-section)]">
          <SectionHeading
            index="05"
            title="Contrast — measured"
            blurb="Every text/surface pair below was computed with the WCAG relative-luminance formula (scripts/check-contrast.mjs), not asserted. AA needs 4.5 : 1 for normal text. Two planned pairs fail and are therefore forbidden, not shipped silently — and two plan values were darkened to the nearest passing value."
          />
          <div className="grid gap-[var(--fv-space-row)]">
            <ContrastTable
              rows={LIGHT_CONTRAST}
              caption="Light theme — off-white canvas"
            />
            <ContrastTable
              rows={DARK_CONTRAST}
              caption="Dark theme — forest canvas"
            />
          </div>
          <div className="mt-6 grid gap-[var(--fv-space-row)] md:grid-cols-2">
            <div className="rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-[var(--fv-space-card)]">
              <h3 className="font-fv-serif text-xl text-[var(--color-fv-ink)]">
                Forbidden pairs
              </h3>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-[1.6] text-[var(--color-fv-muted)]">
                <li>
                  Volt text on the light canvas (1.08 : 1) — volt is a surface,
                  never text on light. Ink text on volt is 12.53 : 1.
                </li>
                <li>
                  Sage text on the canvas (1.43 : 1) — sage is a surface and
                  chip fill only. Ink on sage is 9.40 : 1.
                </li>
                <li>
                  Light gain #1A7F37 (2.89 : 1) and light loss #D92D20 (3.04 :
                  1) on forest — the dark theme uses #4ADE80 / #FF8A7A instead.
                </li>
              </ul>
            </div>
            <div className="rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-[var(--fv-space-card)]">
              <h3 className="font-fv-serif text-xl text-[var(--color-fv-ink)]">
                Plan values adjusted
              </h3>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-[1.6] text-[var(--color-fv-muted)]">
                <li>
                  Muted (light) #6B7280 measured 4.44 : 1 — just short of AA.
                  Shipped #5F6B6A at 5.08 : 1.
                </li>
                <li>
                  Loss (light) #D92D20 measured 4.44 : 1 — just short of AA.
                  Shipped #C92A1E at 5.03 : 1.
                </li>
                <li>
                  Dark volt #B8E62E chosen from measurement: 10.06 : 1 on
                  forest, 8.48 : 1 on cards — same hue family, deepened for AA.
                </li>
              </ul>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
