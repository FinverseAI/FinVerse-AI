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
import { GroundShadow, MaterialDefs } from "./landing-materials";

const VOLT = "var(--color-fv-volt)";
const BODY = "#1A3A33";
const CAVITY = "#122D28";

/** Dial tick marks: 40 engraved graduations, every fifth longer. */
const TICKS = Array.from({ length: 40 }, (_, i) => i);

/**
 * The dial (13 Dec 2026, real materials): a polished chrome
 * combination dial with engraved graduations, a four-spoke handle
 * wheel with knobbed ends and a small volt hub — spins on its own.
 */
function Dial({ m = "vault" }: { m?: string }) {
  return (
    <g className={styles.vaultDial}>
      {/* Raised chrome plate the dial sits in. */}
      <circle cx="200" cy="160" r="56" fill={`url(#${m}-chrome)`} />
      <circle
        cx="200"
        cy="160"
        r="56"
        fill="none"
        stroke="black"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      <circle cx="200" cy="160" r="47" fill={`url(#${m}-rivet)`} />
      {TICKS.map((i) => (
        <line
          key={i}
          x1="200"
          y1={i % 5 === 0 ? 116 : 118}
          x2="200"
          y2="124"
          stroke="var(--metal-silver-ink)"
          strokeWidth={i % 5 === 0 ? 1.6 : 0.9}
          transform={`rotate(${i * 9} 200 160)`}
        />
      ))}
      {/* Handle wheel: four chrome spokes with knobbed ends. */}
      <path
        d="M200 128v64M168 160h64"
        stroke={`url(#${m}-chrome)`}
        strokeWidth="7"
        strokeLinecap="round"
      />
      {[
        [200, 128],
        [200, 192],
        [168, 160],
        [232, 160],
      ].map(([x, y]) => (
        <circle
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          r="6"
          fill={`url(#${m}-rivet)`}
        />
      ))}
      <circle cx="200" cy="160" r="12" fill={`url(#${m}-chrome)`} />
      <circle cx="200" cy="160" r="5" fill={VOLT} />
    </g>
  );
}

/** One volt coin with a forest ₹ glyph, centred at (cx, cy). */
function Coin({ cx, cy, r = 14 }: { cx: number; cy: number; r?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="url(#vault-gold)" />
      <circle
        cx={cx}
        cy={cy}
        r={r - 3}
        fill="none"
        stroke="var(--metal-gold-edge)"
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

/** Brushed-steel finish over a body-coloured rect: grain, key light
 * and a bevel (light top-left edge, dark bottom-right edge). */
function Steel({
  x,
  y,
  w,
  h,
  r,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={r} fill="url(#vault-brush)" />
      <rect x={x} y={y} width={w} height={h} rx={r} fill="url(#vault-light)" />
      <rect
        x={x + 1.5}
        y={y + 1.5}
        width={w - 3}
        height={h - 3}
        rx={r - 1}
        fill="none"
        stroke="white"
        strokeOpacity="0.16"
        strokeWidth="1.5"
      />
    </>
  );
}

/** Two chrome hinge barrels on the body's left edge. */
function Hinges() {
  return (
    <>
      <rect
        x="26"
        y="70"
        width="14"
        height="40"
        rx="5"
        fill="url(#vault-chromev)"
      />
      <rect
        x="26"
        y="210"
        width="14"
        height="40"
        rx="5"
        fill="url(#vault-chromev)"
      />
    </>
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
      <Steel x={64} y={56} w={272} h={208} r={14} />
      <Dial />
      {/* Corner bolts: domed steel rivets. */}
      <circle cx="84" cy="76" r="6" fill="url(#vault-rivet)" />
      <circle cx="316" cy="76" r="6" fill="url(#vault-rivet)" />
      <circle cx="84" cy="244" r="6" fill="url(#vault-rivet)" />
      <circle cx="316" cy="244" r="6" fill="url(#vault-rivet)" />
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
        <MaterialDefs prefix="vault" />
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
      <GroundShadow prefix="vault" cx={200} cy={304} rx={150} />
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
      <Steel x={36} y={28} w={328} h={264} r={22} />
      <Hinges />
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
      {/* Inner shadow falling from the cavity's top lip. */}
      <rect
        x="64"
        y="56"
        width="272"
        height="208"
        rx="14"
        fill="url(#vault-shade)"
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
        <MaterialDefs prefix="vault" />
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
      <GroundShadow prefix="vault" cx={200} cy={304} rx={150} />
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
      <Steel x={36} y={28} w={328} h={264} r={22} />
      <Hinges />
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
      {/* Inner shadow falling from the cavity's top lip. */}
      <rect
        x="64"
        y="56"
        width="272"
        height="208"
        rx="14"
        fill="url(#vault-shade)"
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
