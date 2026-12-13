"use client";

/**
 * Fix 12 follow-up (1 Dec 2026) — the ₹ banknote steps toy, animated.
 * The payouts panel's three lime ₹ note stacks climbed like stairs
 * but sat still. Now they build one by one on a calm 6s loop, CSS
 * keyframes only: each stack rises from below with a small settle
 * bounce, staggered left → right (lowest step first), and a small ₹
 * coin hops up the steps — landing on each stack top in turn, with a
 * squash on each landing — and rests on the top step. The stacks sink
 * back and the coin fades at the loop's end, so the loop restarts
 * cleanly. Transform / opacity only. Forest & Volt tokens only; the
 * stacks' fills are the same four brand literals the static toy used
 * (#C7D3BA sage, #F4F6F1 cream, #D5FC65 volt, #122D28 forest).
 * Reduced motion renders the built steps statically (all three stacks
 * up, the coin resting on the top step) via the shared hook + the
 * media query.
 */
import { useReducedMotion } from "../../lib/reduced-motion";
import styles from "./landing.module.css";
import { GroundShadow, MaterialDefs } from "./landing-materials";

/** 13 Dec 2026, real materials: each stack is a bundle of notes in
 * the hero's note colours — sheet edges down the side, a paper band
 * round the middle — and the hopping coin is struck brass. */
const NOTE_FILLS = [
  "var(--note-500-a)",
  "var(--note-200-a)",
  "var(--note-100-a)",
];

// The three stacks climb like stairs: each step 72px right and 34px
// higher than the last. The animated wrapper (<g class>) must stay
// separate from the positioned inner <g> — a CSS transform on the
// same element would override its translate attribute.
const STACKS = [
  { x: 48, y: 150, cls: styles.cashStack0 },
  { x: 120, y: 116, cls: styles.cashStack1 },
  { x: 192, y: 82, cls: styles.cashStack2 },
];

export default function CashToy() {
  const reducedMotion = useReducedMotion();
  return (
    <svg
      viewBox="0 0 320 240"
      className={`${styles.toy}${reducedMotion ? ` ${styles.cashStatic}` : ""}`}
      role="img"
      aria-label="Stacks of cash climbing like steps, with a rupee coin hopping up them"
    >
      <defs>
        <MaterialDefs prefix="cash" />
      </defs>
      <GroundShadow prefix="cash" cx={160} cy={186} rx={130} />
      {STACKS.map((stack) => (
        <g key={stack.x} className={stack.cls}>
          <g transform={`translate(${stack.x} ${stack.y})`}>
            {[0, -12, -24].map((y, i) => (
              <g key={y}>
                <rect
                  x="0"
                  y={y}
                  width="76"
                  height="26"
                  rx="3"
                  style={{ fill: NOTE_FILLS[i] }}
                  stroke="black"
                  strokeOpacity="0.3"
                  strokeWidth="1"
                />
                {/* Sheet edges: the bundle's thickness. */}
                <path
                  d={`M2 ${y + 20}h72M2 ${y + 22.5}h72M2 ${y + 25}h72`}
                  stroke="white"
                  strokeOpacity="0.5"
                  strokeWidth="0.8"
                />
                <rect
                  x="0"
                  y={y}
                  width="76"
                  height="26"
                  rx="3"
                  fill="url(#cash-light)"
                />
              </g>
            ))}
            {/* Paper band round the top bundle. */}
            <rect
              x="30"
              y="-25"
              width="16"
              height="28"
              fill="#F4F6F1"
              stroke="black"
              strokeOpacity="0.2"
              strokeWidth="0.8"
            />
            <text x="38" y="-6" textAnchor="middle" className={styles.toyNote}>
              ₹
            </text>
          </g>
        </g>
      ))}
      {/* The hopping coin: a volt disc with a forest ₹. Its hop
        waypoints are the three stack tops (coin centre 14px above
        each top edge): (86, 112), (158, 78), (230, 44). */}
      <g className={styles.cashCoin} aria-hidden="true">
        <circle
          cx="0"
          cy="0"
          r="14"
          fill="url(#cash-gold)"
          stroke="var(--metal-gold-edge)"
          strokeWidth="1.5"
        />
        <circle
          cx="0"
          cy="0"
          r="11"
          fill="none"
          stroke="var(--metal-gold-edge)"
          strokeOpacity="0.6"
          strokeWidth="1"
        />
        <text x="0" y="5" textAnchor="middle" className={styles.toyNote}>
          ₹
        </text>
      </g>
    </svg>
  );
}
