/**
 * 14 Dec 2026 — the goal trophy, rebuilt (Vivek: "as realistic as
 * possible, bade attractive elements and animation with transition").
 * Same method as the vault / shield / cash toys: SVG with metal
 * gradients that model a real light source, plus CSS 3D driven by one
 * number. The hero morph passes `t`, the trophy stage's own scroll
 * progress (0 as the stage starts, 1 when it is fully in):
 * - the trophy rises off its plinth and turns to face you;
 * - three gold coins drop into the cup one after another;
 * - a goal ring behind it fills from 0 to a full circle;
 * - at the end, confetti bursts once and the trophy settles into a
 *   slow sway, with a glint sweeping across the metal.
 * Reduced motion: the finished trophy, still, no confetti.
 * Colours come from the --metal-* tokens and theme tokens only.
 */
import type { CSSProperties } from "react";
import styles from "./landing.module.css";

const P = "fv-trophy";
const url = (name: string) => `url(#${P}-${name})`;
const stop = (offset: string, color: string, opacity = 1) => (
  <stop
    key={`${offset}-${color}`}
    offset={offset}
    style={{ stopColor: color, stopOpacity: opacity }}
  />
);

// The cup's outline, reused for its fill, its glint clip and its rim.
const CUP =
  "M112 96 H288 C288 96 292 182 262 222 C246 244 226 254 200 256 C174 254 154 244 138 222 C108 182 112 96 112 96 Z";

const CONFETTI = Array.from({ length: 28 }, (_, i) => {
  // Deterministic spread (same on server and client): a fan of
  // angles around the cup, alternating distances and spin.
  const angle = -170 + (i * 340) / 27;
  const dist = 150 + ((i * 37) % 5) * 34;
  return {
    x: Math.round(Math.cos((angle * Math.PI) / 180) * dist),
    y: Math.round(Math.sin((angle * Math.PI) / 180) * dist * 0.8) - 60,
    spin: ((i * 53) % 4) + 2,
    delay: (i % 7) * 40,
    kind: i % 4,
  };
});

function TrophySvg() {
  return (
    <svg
      viewBox="0 0 400 470"
      className={styles.trophySvg}
      role="img"
      aria-label="Goal trophy"
    >
      <defs>
        {/* Cylinder shading: light from the upper left, so the left
            third catches a hot highlight and the right edge rolls off
            into shadow. */}
        <linearGradient id={`${P}-body`} x1="0" y1="0" x2="1" y2="0">
          {stop("0", "var(--metal-gold-lo)")}
          {stop("0.16", "var(--metal-gold)")}
          {stop("0.3", "var(--metal-gold-hi)")}
          {stop("0.42", "var(--metal-gold)")}
          {stop("0.78", "var(--metal-gold-lo)")}
          {stop("1", "var(--metal-gold-edge)")}
        </linearGradient>
        <linearGradient id={`${P}-vshade`} x1="0" y1="0" x2="0" y2="1">
          {stop("0", "rgb(255 255 255)", 0.18)}
          {stop("0.55", "rgb(255 255 255)", 0)}
          {stop("1", "rgb(60 40 5)", 0.35)}
        </linearGradient>
        <linearGradient id={`${P}-handle`} x1="0" y1="0" x2="0" y2="1">
          {stop("0", "var(--metal-gold-hi)")}
          {stop("0.5", "var(--metal-gold)")}
          {stop("1", "var(--metal-gold-edge)")}
        </linearGradient>
        <radialGradient id={`${P}-mouth`} cx="50%" cy="40%" r="60%">
          {stop("0", "var(--metal-gold-ink)")}
          {stop("0.7", "var(--metal-gold-edge)")}
          {stop("1", "var(--metal-gold-lo)")}
        </radialGradient>
        <linearGradient id={`${P}-plinth`} x1="0" y1="0" x2="1" y2="0">
          {stop("0", "rgb(10 28 24)")}
          {stop("0.3", "rgb(34 70 62)")}
          {stop("0.55", "rgb(18 45 40)")}
          {stop("1", "rgb(8 22 19)")}
        </linearGradient>
        <linearGradient id={`${P}-glint`} x1="0" y1="0" x2="1" y2="0">
          {stop("0", "rgb(255 255 255)", 0)}
          {stop("0.5", "rgb(255 250 225)", 0.85)}
          {stop("1", "rgb(255 255 255)", 0)}
        </linearGradient>
        <radialGradient id={`${P}-floor`} cx="50%" cy="50%" r="50%">
          {stop("0", "rgb(18 45 40)", 0.38)}
          {stop("1", "rgb(18 45 40)", 0)}
        </radialGradient>
        <clipPath id={`${P}-cupclip`}>
          <path d={CUP} />
        </clipPath>
      </defs>

      {/* Floor shadow */}
      <ellipse cx="200" cy="446" rx="150" ry="18" fill={url("floor")} />

      {/* Plinth: two dark marble steps with a gold engraved plate */}
      <path d="M96 392 H304 L318 440 H82 Z" fill={url("plinth")} />
      <path
        d="M96 392 H304 L306 398 H94 Z"
        fill="rgb(255 255 255)"
        opacity="0.12"
      />
      <rect
        x="128"
        y="352"
        width="144"
        height="42"
        rx="4"
        fill={url("plinth")}
      />
      <rect
        x="128"
        y="352"
        width="144"
        height="4"
        rx="2"
        fill="rgb(255 255 255)"
        opacity="0.14"
      />
      <rect x="146" y="362" width="108" height="22" rx="3" fill={url("body")} />
      <text x="200" y="378" textAnchor="middle" className={styles.trophyPlate}>
        GOAL REACHED
      </text>

      {/* Stem and foot */}
      <path d="M170 336 H230 L240 352 H160 Z" fill={url("body")} />
      <path d="M186 258 H214 L220 336 H180 Z" fill={url("body")} />
      <ellipse cx="200" cy="300" rx="22" ry="7" fill={url("body")} />
      <ellipse
        cx="200"
        cy="298"
        rx="22"
        ry="3"
        fill="rgb(255 255 255)"
        opacity="0.25"
      />

      {/* Handles, drawn behind the cup */}
      <path
        d="M118 118 C58 112 58 206 132 204"
        fill="none"
        stroke={url("handle")}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <path
        d="M282 118 C342 112 342 206 268 204"
        fill="none"
        stroke={url("handle")}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <path
        d="M114 121 C70 120 70 196 128 199"
        fill="none"
        stroke="rgb(255 255 255)"
        strokeOpacity="0.35"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Cup body with cylinder light, vertical falloff and a moving glint */}
      <path d={CUP} fill={url("body")} />
      <path d={CUP} fill={url("vshade")} />
      <g clipPath={url("cupclip")}>
        <rect
          className={styles.trophyGlint}
          x="40"
          y="60"
          width="70"
          height="220"
          fill={url("glint")}
          transform="skewX(-18)"
        />
      </g>
      {/* Embossed ₹: a dark cut and a light lip offset by a pixel */}
      <text
        x="201"
        y="196"
        textAnchor="middle"
        className={styles.trophyGlyphLip}
      >
        ₹
      </text>
      <text x="200" y="194" textAnchor="middle" className={styles.trophyGlyph}>
        ₹
      </text>

      {/* Rim: an open mouth with depth, then a bright lip */}
      <ellipse cx="200" cy="96" rx="88" ry="16" fill={url("mouth")} />
      <ellipse
        cx="200"
        cy="96"
        rx="88"
        ry="16"
        fill="none"
        stroke={url("handle")}
        strokeWidth="6"
      />
      <path
        d="M120 92 C150 82 250 82 280 92"
        fill="none"
        stroke="rgb(255 255 255)"
        strokeOpacity="0.55"
        strokeWidth="2"
      />
    </svg>
  );
}

function Coin({ index }: { index: number }) {
  return (
    <span
      className={styles.trophyCoin}
      style={{ "--i": index } as CSSProperties}
      aria-hidden="true"
    >
      <span className={styles.trophyCoinFace}>₹</span>
    </span>
  );
}

export default function GoalTrophy({
  t,
  reducedMotion,
}: {
  t: number;
  reducedMotion: boolean;
}) {
  const progress = reducedMotion ? 1 : t;
  const won = progress >= 0.97;
  return (
    <div
      className={`${styles.trophyScene}${won ? ` ${styles.trophyWon}` : ""}${
        reducedMotion ? ` ${styles.trophyStatic}` : ""
      }`}
      style={{ "--t": progress.toFixed(3) } as CSSProperties}
    >
      <span className={styles.trophyRays} aria-hidden="true" />
      <svg
        className={styles.trophyRing}
        viewBox="0 0 200 200"
        aria-hidden="true"
      >
        <circle cx="100" cy="100" r="92" className={styles.trophyRingTrack} />
        <circle
          cx="100"
          cy="100"
          r="92"
          pathLength={100}
          className={styles.trophyRingFill}
        />
      </svg>
      <div className={styles.trophyLift}>
        <div className={styles.trophySway}>
          <TrophySvg />
          <Coin index={0} />
          <Coin index={1} />
          <Coin index={2} />
        </div>
      </div>
      <div className={styles.trophyConfetti} aria-hidden="true">
        {CONFETTI.map((c, i) => (
          <span
            key={i}
            className={styles.trophyBit}
            data-kind={c.kind}
            style={
              {
                "--x": `${c.x}px`,
                "--y": `${c.y}px`,
                "--spin": c.spin,
                "--d": `${c.delay}ms`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}
