"use client";

/**
 * Fix 12 — live bank vault for the GOALS panel: a larger animated
 * vault that stays alive the whole time the section is on screen.
 * One 12s idle loop, CSS keyframes only (transform / opacity, so it
 * can never block input or shift layout):
 *
 *   - the dial turns slowly the whole loop (12s per revolution);
 *   - the door swings open on its left hinge (rotateY, perspective
 *     on the svg) at 10–28%, holds open, swings shut at 56–74%;
 *   - three ₹ coins drop into the vault while it is open, staggered
 *     (32–40% / 38–46% / 44–52%), and fade as the door closes;
 *   - a volt glow inside the vault + a halo behind it brighten
 *     while the door is open, and the coin pile settles with a small
 *     scale pulse.
 *
 * The panel inverts between themes (forest in light, off-white in
 * dark — Fix 5), so the vault body / interior are the same literal
 * token values the old static toy used (#1A3A33 body, #122D28
 * cavity): dark enough to read on the off-white panel, and defined
 * by the volt frame + sage rim on the forest panel. Volt parts use
 * the var(--color-fv-volt) token so the hue follows the theme.
 * Reduced motion renders the vault statically — door swung open,
 * coins settled, glow on — with no animation classes at all (the
 * useReducedMotion hook pattern from the hero; the CSS media query
 * in landing.module.css covers the first paint before hydration).
 */

import { useReducedMotion } from "../../lib/reduced-motion";
import styles from "./landing.module.css";

const VOLT = "var(--color-fv-volt)";
const BODY = "#1A3A33";
const CAVITY = "#122D28";

/** The dial: volt ring, four spokes, volt hub — spins on its own. */
function Dial() {
  return (
    <g className={styles.vaultDial}>
      <circle
        cx="200"
        cy="160"
        r="42"
        fill="none"
        stroke={VOLT}
        strokeWidth="7"
      />
      <path
        d="M200 118v20M200 182v20M158 160h20M222 160h20"
        stroke={VOLT}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="200" cy="160" r="11" fill={VOLT} />
    </g>
  );
}

/** One volt coin with a forest ₹ glyph, centred at (cx, cy). */
function Coin({ cx, cy, r = 14 }: { cx: number; cy: number; r?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={VOLT} />
      <circle
        cx={cx}
        cy={cy}
        r={r - 3}
        fill="none"
        stroke={CAVITY}
        strokeWidth="1.5"
      />
      <text
        x={cx}
        y={cy + r * 0.36}
        textAnchor="middle"
        className={styles.vaultCoinGlyph}
      >
        ₹
      </text>
    </g>
  );
}

/** The settled pile at the bottom of the cavity. */
function CoinPile() {
  return (
    <g className={styles.vaultPile}>
      <Coin cx={118} cy={240} r={16} />
      <Coin cx={152} cy={246} r={16} />
      <Coin cx={186} cy={240} r={16} />
      <Coin cx={220} cy={246} r={16} />
      <Coin cx={254} cy={240} r={16} />
      <Coin cx={169} cy={222} r={16} />
      <Coin cx={203} cy={222} r={16} />
    </g>
  );
}

function VaultDoor() {
  return (
    <g className={styles.vaultDoor}>
      <rect
        x="64"
        y="56"
        width="272"
        height="208"
        rx="14"
        fill={BODY}
        stroke={VOLT}
        strokeWidth="2"
      />
      <Dial />
      {/* Corner bolts. */}
      <circle cx="84" cy="76" r="5" fill={VOLT} />
      <circle cx="316" cy="76" r="5" fill={VOLT} />
      <circle cx="84" cy="244" r="5" fill={VOLT} />
      <circle cx="316" cy="244" r="5" fill={VOLT} />
    </g>
  );
}

/** Reduced motion: the same vault, static — door already swung open
 * (a narrow 2D slab on the hinge), coins settled, glow on. */
function StaticVault() {
  return (
    <svg
      viewBox="0 0 400 320"
      className={`${styles.vault} ${styles.vaultStatic}`}
      role="img"
      aria-label="A bank vault with its door open, rupee coins inside"
    >
      <defs>
        <radialGradient id="vault-glow-static">
          <stop
            offset="0%"
            style={{ stopColor: "var(--color-fv-volt)" }}
            stopOpacity="0.55"
          />
          <stop
            offset="100%"
            style={{ stopColor: "var(--color-fv-volt)" }}
            stopOpacity="0"
          />
        </radialGradient>
      </defs>
      <ellipse cx="200" cy="170" rx="185" ry="140" fill={VOLT} opacity="0.2" />
      <rect
        x="28"
        y="20"
        width="344"
        height="280"
        rx="26"
        fill="none"
        stroke="var(--color-fv-sage)"
        strokeOpacity="0.45"
        strokeWidth="2"
      />
      <rect
        x="36"
        y="28"
        width="328"
        height="264"
        rx="22"
        fill={BODY}
        stroke={VOLT}
        strokeWidth="2.5"
      />
      <rect
        x="64"
        y="56"
        width="272"
        height="208"
        rx="14"
        fill={CAVITY}
        stroke={VOLT}
        strokeWidth="2"
      />
      <rect
        x="64"
        y="56"
        width="272"
        height="208"
        rx="14"
        fill="url(#vault-glow-static)"
      />
      <CoinPile />
      {/* Door swung open, drawn as a flat slab on the left hinge. */}
      <g transform="translate(64 56) scale(0.32 1)">
        <rect
          x="0"
          y="0"
          width="272"
          height="208"
          rx="14"
          fill={BODY}
          stroke={VOLT}
          strokeWidth="2"
        />
        <g transform="translate(-64 -56)">
          <Dial />
        </g>
      </g>
    </svg>
  );
}

export default function VaultToy() {
  const reducedMotion = useReducedMotion();
  if (reducedMotion) return <StaticVault />;
  return (
    <svg
      viewBox="0 0 400 320"
      className={styles.vault}
      role="img"
      aria-label="A live bank vault: the dial turns, the door swings open and rupee coins drop in"
    >
      <defs>
        <radialGradient id="vault-glow">
          <stop
            offset="0%"
            style={{ stopColor: "var(--color-fv-volt)" }}
            stopOpacity="0.6"
          />
          <stop
            offset="100%"
            style={{ stopColor: "var(--color-fv-volt)" }}
            stopOpacity="0"
          />
        </radialGradient>
        <radialGradient id="vault-halo">
          <stop
            offset="0%"
            style={{ stopColor: "var(--color-fv-volt)" }}
            stopOpacity="0.32"
          />
          <stop
            offset="100%"
            style={{ stopColor: "var(--color-fv-volt)" }}
            stopOpacity="0"
          />
        </radialGradient>
      </defs>
      {/* Soft volt halo behind the vault, breathing with the loop. */}
      <ellipse
        cx="200"
        cy="170"
        rx="185"
        ry="140"
        fill="url(#vault-halo)"
        className={styles.vaultHalo}
      />
      {/* Sage rim + volt-framed body. */}
      <rect
        x="28"
        y="20"
        width="344"
        height="280"
        rx="26"
        fill="none"
        stroke="var(--color-fv-sage)"
        strokeOpacity="0.45"
        strokeWidth="2"
      />
      <rect
        x="36"
        y="28"
        width="328"
        height="264"
        rx="22"
        fill={BODY}
        stroke={VOLT}
        strokeWidth="2.5"
      />
      {/* Cavity: the dark interior the door reveals. */}
      <rect
        x="64"
        y="56"
        width="272"
        height="208"
        rx="14"
        fill={CAVITY}
        stroke={VOLT}
        strokeWidth="2"
      />
      <rect
        x="64"
        y="56"
        width="272"
        height="208"
        rx="14"
        fill="url(#vault-glow)"
        className={styles.vaultGlow}
      />
      {/* Coins dropping in while the door is open — each falls from
        the top of the cavity onto the pile, then fades as the door
        closes (the closing door hides the reset). */}
      <g className={styles.vaultDropA}>
        <Coin cx={140} cy={84} />
      </g>
      <g className={styles.vaultDropB}>
        <Coin cx={200} cy={84} />
      </g>
      <g className={styles.vaultDropC}>
        <Coin cx={260} cy={84} />
      </g>
      <CoinPile />
      <VaultDoor />
    </svg>
  );
}
