"use client";

/**
 * Fix 3 — landing hero money animation (Vivek: "landing page ke
 * right side mai ... paise se related animation ... kuch bilkul pop
 * up ho"): money pieces pop up staggered on load, then float gently
 * in the hero's empty right side. CSS only — no new libraries, no
 * images. Decorative: aria-hidden, pointer-events none, an
 * independent layer that never touches the pinned scroll-morph below
 * it (landing-hero.tsx) and never covers the headline, CTAs or
 * stats. Reduced motion renders the pieces once, statically, via the
 * shared store (lib/reduced-motion.ts) — same hydration-safe pattern
 * as the morph.
 * Fix 9 — 3D treatment: the cluster is a perspective scene (the coins
 * sway in 3D, the notes sway gently, mouse parallax tilts the whole
 * cluster a few degrees toward the cursor); reduced motion kills the
 * sway + tilt along with the pop + float.
 * 9 Dec 2026 — the plain ₹ shapes became detailed Indian currency
 * (Vivek's reference image): lavender ₹100, orange ₹200 and stone
 * grey-green ₹500 banknotes with "RESERVE BANK OF INDIA" + big
 * denomination + a stylised portrait medallion, and 10/5/2/1 rupee
 * coins (bimetallic 10, silver 5 + 2, gold 1) with embossed ₹ and
 * rim denomination text. Pure CSS/SVG art — no images, no
 * photorealistic face. Same slots, motion system and interactivity
 * as before; only the rendered elements changed.
 * 14 Dec 2026 — FinVerse's own notes, real materials (Vivek asked for
 * exact real notes; declined: lifelike currency copies are restricted
 * and the photos are copyrighted). The RBI line and the portrait are
 * gone: the notes say FINVERSE and carry a growth emblem. They gain
 * what makes printed money read as real — intaglio edge hatching, a
 * windowed metal thread, colour-shifting ink on the big number — and
 * the coins gain a raised milled rim and a struck inner ring. None of
 * it reproduces a real RBI design or security feature.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "../../lib/reduced-motion";
import styles from "./landing.module.css";

type MoneyVariant =
  | "note100"
  | "note200"
  | "note500"
  | "coin10"
  | "coin5"
  | "coin2"
  | "coin1"
  | "sparkVolt"
  | "sparkSage";

type MoneyPiece = {
  kind: "coin" | "note" | "spark";
  variant: MoneyVariant;
  /** Denomination mark: "₹100" on notes, "10" on coins. */
  denom?: string;
  /** Rim text on coins, e.g. "10 RUPEES". */
  rim?: string;
  /** Left/top as % of the layer (desktop absolute cluster). */
  left: number;
  top: number;
  /** Visual size in px (desktop); the mobile row scales it down. */
  size: number;
  /** Pop-in delay (s) and float duration / phase offset / travel. */
  popDelay: number;
  floatDuration: number;
  floatDelay: number;
  travel: number;
  /** Static tilt for notes (deg). */
  tilt?: number;
};

/**
 * Nine pieces: three banknotes (₹100 / ₹200 / ₹500), four coins
 * (10 / 5 / 2 / 1 rupees), two lime sparks — laid out like the
 * reference collage, notes tilted at different angles.
 */
const PIECES: MoneyPiece[] = [
  {
    kind: "note",
    variant: "note100",
    denom: "₹100",
    left: 2,
    top: 2,
    size: 212,
    popDelay: 0.1,
    floatDuration: 5.6,
    floatDelay: -0.8,
    travel: 9,
    tilt: -4,
  },
  {
    kind: "coin",
    variant: "coin2",
    denom: "2",
    rim: "2 RUPEES",
    left: 68,
    top: 0,
    size: 84,
    popDelay: 0.22,
    floatDuration: 6.4,
    floatDelay: -2.1,
    travel: 8,
  },
  {
    kind: "note",
    variant: "note200",
    denom: "₹200",
    left: 44,
    top: 30,
    size: 228,
    popDelay: 0.34,
    floatDuration: 5.0,
    floatDelay: -1.4,
    travel: 9,
    tilt: 3,
  },
  {
    kind: "coin",
    variant: "coin10",
    denom: "10",
    rim: "10 RUPEES",
    left: 5,
    top: 40,
    size: 106,
    popDelay: 0.46,
    floatDuration: 6.0,
    floatDelay: -3.0,
    travel: 10,
  },
  {
    kind: "coin",
    variant: "coin5",
    denom: "5",
    rim: "5 RUPEES",
    left: 77,
    top: 57,
    size: 78,
    popDelay: 0.58,
    floatDuration: 4.6,
    floatDelay: -0.4,
    travel: 7,
  },
  {
    kind: "note",
    variant: "note500",
    denom: "₹500",
    left: 23,
    top: 65,
    size: 204,
    popDelay: 0.7,
    floatDuration: 5.4,
    floatDelay: -2.6,
    travel: 8,
    tilt: -3,
  },
  {
    kind: "coin",
    variant: "coin1",
    denom: "1",
    rim: "1 RUPEE",
    left: 60,
    top: 79,
    size: 60,
    popDelay: 0.82,
    floatDuration: 6.8,
    floatDelay: -1.8,
    travel: 7,
  },
  {
    kind: "spark",
    variant: "sparkVolt",
    left: 90,
    top: 22,
    size: 14,
    popDelay: 0.94,
    floatDuration: 4.2,
    floatDelay: -0.9,
    travel: 6,
  },
  {
    kind: "spark",
    variant: "sparkSage",
    left: 1,
    top: 85,
    size: 11,
    popDelay: 1.02,
    floatDuration: 4.8,
    floatDelay: -3.4,
    travel: 6,
  },
];

const VARIANT_CLASS: Record<MoneyVariant, string> = {
  note100: styles.heroMoneyNote100!,
  note200: styles.heroMoneyNote200!,
  note500: styles.heroMoneyNote500!,
  coin10: styles.heroMoneyCoin10!,
  coin5: styles.heroMoneyCoinSilver!,
  coin2: styles.heroMoneyCoinSilver!,
  coin1: styles.heroMoneyCoinGold!,
  sparkVolt: styles.heroMoneySparkVolt!,
  sparkSage: styles.heroMoneySparkSage!,
};

function visualClass(piece: MoneyPiece): string {
  const base =
    piece.kind === "coin"
      ? styles.heroMoneyCoin
      : piece.kind === "note"
        ? styles.heroMoneyNote
        : styles.heroMoneySpark;
  return `${base} ${VARIANT_CLASS[piece.variant]}`;
}

/**
 * FinVerse emblem medallion (replaces the old portrait): an oval
 * frame with engraved hairline rings and three rising bars under a
 * growth arrow, in the note's ink tone. FinVerse's own mark — no
 * person and no real banknote motif.
 */
function EmblemMedallion() {
  return (
    <svg
      className={styles.heroMoneyPortrait}
      viewBox="0 0 60 76"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse
        cx="30"
        cy="38"
        rx="27"
        ry="35"
        className={styles.portraitFrame}
      />
      <ellipse
        cx="30"
        cy="38"
        rx="22.5"
        ry="30.5"
        className={styles.portraitField}
      />
      {[19, 15.5, 12].map((rx) => (
        <ellipse
          key={rx}
          cx="30"
          cy="38"
          rx={rx}
          ry={rx * 1.36}
          className={styles.emblemHairline}
        />
      ))}
      <rect
        x="18"
        y="44"
        width="6"
        height="12"
        rx="1"
        className={styles.emblemMark}
      />
      <rect
        x="27"
        y="37"
        width="6"
        height="19"
        rx="1"
        className={styles.emblemMark}
      />
      <rect
        x="36"
        y="29"
        width="6"
        height="27"
        rx="1"
        className={styles.emblemMark}
      />
      <path d="M16 38 L27 28 L33 32 L44 20" className={styles.emblemArrow} />
      <path
        d="M38.5 19.5 L44.5 19.5 L44.5 25.5"
        className={styles.emblemArrow}
      />
    </svg>
  );
}

/**
 * Guilloché rosette: two overlaid hypotrochoids (the spirograph curve
 * banknote engravers use for fine-line security art). Original
 * geometry, computed once at module scope so server and client render
 * the same path.
 */
function hypotrochoid(R: number, r: number, d: number, steps: number) {
  const k = (R - r) / r;
  const turns = r / gcd(R, r);
  let path = "";
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2 * turns;
    const x = 50 + (R - r) * Math.cos(t) + d * Math.cos(k * t);
    const y = 50 + (R - r) * Math.sin(t) - d * Math.sin(k * t);
    path += `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return `${path}Z`;
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

const ROSETTE_OUTER = hypotrochoid(40, 7, 12, 720);
const ROSETTE_INNER = hypotrochoid(25, 4, 10, 560);

function GuillocheRosette() {
  return (
    <svg
      className={styles.heroMoneyRosette}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <path d={ROSETTE_OUTER} />
      <path d={ROSETTE_INNER} />
      <circle cx="50" cy="50" r="47" />
    </svg>
  );
}

/**
 * Banknote face: guilloché rosette, intaglio edge hatching and blank
 * watermark window under the print, the windowed metal thread, then
 * the FinVerse emblem, the FINVERSE line and the denomination (the
 * big one in colour-shifting ink).
 */
function NoteFace({ denom }: { denom: string }) {
  return (
    <>
      <GuillocheRosette />
      <span className={styles.heroMoneyIntaglio} />
      <span className={styles.heroMoneyWatermark} />
      <span className={styles.heroMoneyThread} />
      <span className={styles.heroMoneyNoteBrand}>FINVERSE</span>
      <EmblemMedallion />
      <span className={styles.heroMoneyNoteDenomSmall}>{denom}</span>
      <span className={styles.heroMoneyNoteDenom}>{denom}</span>
    </>
  );
}

/**
 * Coin face: embossed ₹ in the centre, denomination text curved
 * around the rim (SVG textPath; the path id is denomination-scoped
 * so the four coins never collide).
 */
function CoinFace({ denom, rim }: { denom: string; rim: string }) {
  const pathId = `hero-coin-rim-${denom}`;
  return (
    <>
      <svg
        className={styles.heroMoneyCoinRim}
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <path
            id={pathId}
            d="M 50,50 m -37,0 a 37,37 0 1,1 74,0 a 37,37 0 1,1 -74,0"
          />
        </defs>
        <text className={styles.heroMoneyCoinRimText}>
          <textPath href={`#${pathId}`} startOffset="2%">
            {rim} • {rim} •
          </textPath>
        </text>
      </svg>
      <span className={styles.heroMoneyCoinRidge} />
      <span className={styles.heroMoneyCoinRing} />
      <span className={styles.heroMoneyCoinGlyph}>₹</span>
    </>
  );
}

export default function HeroMoney() {
  const reducedMotion = useReducedMotion();
  const layerRef = useRef<HTMLDivElement>(null);

  // Fix 9 — mouse parallax: rAF-throttled pointermove tilts the whole
  // cluster a few degrees toward the cursor (CSS vars --money-px /
  // --money-py drive the layer's translate + rotateY / rotateX).
  // Pointer only, never touch (a drag-scroll would fight it), and
  // never under reduced motion.
  useEffect(() => {
    if (reducedMotion) return;
    // Touch-only devices drag-scroll with pointermove, which would
    // fight the tilt — skip there. Desktops (and environments with
    // no primary pointer at all, e.g. headless) keep the handler.
    if (window.matchMedia("(pointer: coarse)").matches) return;
    let raf = 0;
    const onMove = (event: PointerEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = layerRef.current;
        if (!el) return;
        el.style.setProperty(
          "--money-px",
          `${((event.clientX / window.innerWidth - 0.5) * 2).toFixed(2)}`,
        );
        el.style.setProperty(
          "--money-py",
          `${((event.clientY / window.innerHeight - 0.5) * 2).toFixed(2)}`,
        );
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  return (
    <div
      ref={layerRef}
      className={`${styles.heroMoney}${
        reducedMotion ? ` ${styles.heroMoneyStatic}` : ""
      }`}
      data-testid="hero-money"
      aria-hidden="true"
    >
      {PIECES.map((piece, i) => (
        <span
          key={`${piece.variant}-${i}`}
          className={styles.heroMoneyItem}
          style={
            {
              "--money-left": piece.left,
              "--money-top": piece.top,
              "--money-size": `${piece.size}px`,
              "--money-pop-delay": `${piece.popDelay}s`,
              "--money-float-duration": `${piece.floatDuration}s`,
              "--money-float-delay": `${piece.floatDelay}s`,
              "--money-travel": `${piece.travel}px`,
              "--money-tilt": `${piece.tilt ?? 0}deg`,
            } as React.CSSProperties
          }
        >
          <span className={styles.heroMoneyFloat}>
            <span className={visualClass(piece)}>
              {piece.kind === "note" && piece.denom ? (
                <NoteFace denom={piece.denom} />
              ) : piece.kind === "coin" && piece.denom && piece.rim ? (
                <CoinFace denom={piece.denom} rim={piece.rim} />
              ) : null}
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}
