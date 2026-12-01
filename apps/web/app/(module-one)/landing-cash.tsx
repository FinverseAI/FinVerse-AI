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
      {STACKS.map((stack) => (
        <g key={stack.x} className={stack.cls}>
          <g transform={`translate(${stack.x} ${stack.y})`}>
            <rect
              x="0"
              y="0"
              width="76"
              height="26"
              rx="4"
              fill="#C7D3BA"
              stroke="#122D28"
              strokeWidth="2"
            />
            <rect
              x="0"
              y="-12"
              width="76"
              height="26"
              rx="4"
              fill="#F4F6F1"
              stroke="#122D28"
              strokeWidth="2"
            />
            <rect
              x="0"
              y="-24"
              width="76"
              height="26"
              rx="4"
              fill="#D5FC65"
              stroke="#122D28"
              strokeWidth="2"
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
          fill="#D5FC65"
          stroke="#122D28"
          strokeWidth="2"
        />
        <text x="0" y="5" textAnchor="middle" className={styles.toyNote}>
          ₹
        </text>
      </g>
    </svg>
  );
}
