import { useId } from "react";
import styles from "./landing.module.css";

/**
 * Fix 6 — doodle-pattern landing background (Vivek, 1 Dec: a
 * WhatsApp-style doodle pattern on the landing page).
 *
 * One reusable 320×320 tiled SVG pattern of thin line-art doodles,
 * FinVerse-themed: candlesticks, a ₹ coin, a piggy bank, a wallet, a
 * pie chart, an upward-trend arrow, a calculator, a vault and a
 * target. Static by design — no animation, so it respects
 * reduced-motion by nature and never competes with the hero money
 * pop-up (Fix 3), which floats above it in the hero's right side.
 *
 * Decorative only: aria-hidden, pointer-events none, absolute behind
 * the section content. The strokes use currentColor; the tone picks
 * the colour + opacity per surface and theme (CSS):
 * - "canvas" — on the page canvas: forest ink at 0.055 in light
 *   cream, pale sage at 0.10 on dark forest.
 * - "forest" — on a forest panel, which inverts in dark (off-white
 *   in dark): sage at 0.10 in light, literal forest #122d28 at 0.06
 *   in dark (the ink token IS the panel background in dark).
 * - "night" — on the near-black finale, which is dark in both
 *   themes: pale sage at 0.09 always.
 * Forest & Volt tokens only — no new colours, no amounts.
 */
export type DoodleTone = "canvas" | "forest" | "night";

const TONE_CLASS: Record<DoodleTone, string | undefined> = {
  canvas: styles.doodleCanvas,
  forest: styles.doodleForest,
  night: styles.doodleNight,
};

export default function DoodlePattern({
  tone = "canvas",
}: {
  tone?: DoodleTone;
}) {
  // useId returns ":r0:" — colons are legal in an id but break
  // url(#…) references, so strip them.
  const patternId = `doodle-${useId().replaceAll(":", "")}`;
  const toneClass = TONE_CLASS[tone] ?? styles.doodleCanvas;
  return (
    <div
      className={`${styles.doodle} ${toneClass}`}
      data-testid="doodle-pattern"
      data-tone={tone}
      aria-hidden="true"
    >
      <svg width="100%" height="100%" aria-hidden="true" focusable="false">
        <defs>
          <pattern
            id={patternId}
            width="320"
            height="320"
            patternUnits="userSpaceOnUse"
          >
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Candlestick chart */}
              <g transform="translate(48 48) rotate(-6)">
                <path d="M-16 -8 V-22 M-16 8 V20 M-4 -14 V-24 M-4 2 V14 M8 -6 V-18 M8 10 V22" />
                <rect x="-20" y="-8" width="8" height="16" rx="1.5" />
                <rect x="-8" y="-14" width="8" height="16" rx="1.5" />
                <rect x="4" y="-6" width="8" height="16" rx="1.5" />
              </g>
              {/* ₹ coin */}
              <g transform="translate(160 48) rotate(5)">
                <circle r="19" />
                <text
                  y="8"
                  textAnchor="middle"
                  fill="currentColor"
                  stroke="none"
                  fontFamily="Georgia, 'Times New Roman', serif"
                  fontSize="24"
                  fontWeight="700"
                >
                  ₹
                </text>
              </g>
              {/* Piggy bank */}
              <g transform="translate(272 48) rotate(-4)">
                <ellipse rx="20" ry="13" />
                <path d="M-12 -11 l2 -6 5 5" />
                <rect x="14" y="-3" width="8" height="7" rx="2" />
                <path d="M-4 -13 h9" />
                <circle cx="2" cy="-20" r="4" />
                <path d="M-12 12 v5 M11 12 v5" />
                <path d="M-20 -1 q-6 -1 -5 -6" />
              </g>
              {/* Wallet */}
              <g transform="translate(48 160) rotate(7)">
                <rect x="-22" y="-13" width="44" height="27" rx="6" />
                <path d="M-22 -1 h44" />
                <path d="M-16 -8 h10" />
                <circle cx="12" cy="6" r="4" />
              </g>
              {/* Pie chart */}
              <g transform="translate(160 160) rotate(-8)">
                <circle r="18" />
                <path d="M0 0 V-18 A18 18 0 0 1 15.6 9 Z" />
                <circle r="2.5" fill="currentColor" stroke="none" />
              </g>
              {/* Upward-trend arrow */}
              <g transform="translate(272 160) rotate(4)">
                <path d="M-22 12 L-8 -2 L0 6 L22 -14" />
                <path d="M13 -14 h9 v9" />
              </g>
              {/* Calculator */}
              <g transform="translate(48 272) rotate(-5)">
                <rect x="-15" y="-20" width="30" height="40" rx="4" />
                <rect x="-10" y="-15" width="20" height="8" rx="1.5" />
                <path d="M-10 -1 h4 M-2 -1 h4 M6 -1 h4 M-10 8 h4 M-2 8 h4 M6 8 h4" />
              </g>
              {/* Vault / safe */}
              <g transform="translate(160 272) rotate(6)">
                <rect x="-20" y="-18" width="40" height="36" rx="5" />
                <circle r="9" />
                <path d="M0 -9 V-13 M0 9 V13 M-9 0 H-13 M9 0 H13" />
                <circle r="2.5" fill="currentColor" stroke="none" />
              </g>
              {/* Target */}
              <g transform="translate(272 272) rotate(-7)">
                <circle r="18" />
                <circle r="11" />
                <circle r="3.5" fill="currentColor" stroke="none" />
                <path d="M12 -12 L21 -21 M21 -21 h-7 M21 -21 v7" />
              </g>
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
}
