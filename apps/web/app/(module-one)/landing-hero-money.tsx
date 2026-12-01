"use client";

/**
 * Fix 3 — landing hero money animation (Vivek: "landing page ke
 * right side mai ... paise se related animation ... kuch bilkul pop
 * up ho"): ₹ coins and notes pop up staggered on load, then float
 * gently in the hero's empty right side. CSS only — no new
 * libraries, no images, Forest & Volt tokens only. Decorative:
 * aria-hidden, pointer-events none, an independent layer that never
 * touches the pinned scroll-morph below it (landing-hero.tsx) and
 * never covers the headline, CTAs or stats. Reduced motion renders
 * the pieces once, statically, via the shared store
 * (lib/reduced-motion.ts) — same hydration-safe pattern as the morph.
 * Fix 9 — 3D treatment: the cluster is a perspective scene (the coins
 * sway in 3D, the notes sway gently, mouse parallax tilts the whole
 * cluster a few degrees toward the cursor); reduced motion kills the
 * sway + tilt along with the pop + float.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "../../lib/reduced-motion";
import styles from "./landing.module.css";

type MoneyTone = "volt" | "sage" | "paper";

type MoneyPiece = {
  kind: "coin" | "note" | "spark";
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
  tone: MoneyTone;
  /** Static tilt for notes (deg). */
  tilt?: number;
};

/**
 * Nine pieces: five coins, two notes, two sparks. The ₹ glyph is the
 * only mark — no amounts, nothing here is a figure.
 */
const PIECES: MoneyPiece[] = [
  {
    kind: "coin",
    left: 4,
    top: 3,
    size: 128,
    popDelay: 0.1,
    floatDuration: 5.6,
    floatDelay: -0.8,
    travel: 10,
    tone: "volt",
  },
  {
    kind: "coin",
    left: 60,
    top: 0,
    size: 88,
    popDelay: 0.22,
    floatDuration: 6.4,
    floatDelay: -2.1,
    travel: 8,
    tone: "sage",
  },
  {
    kind: "note",
    left: 50,
    top: 29,
    size: 168,
    popDelay: 0.34,
    floatDuration: 5.0,
    floatDelay: -1.4,
    travel: 9,
    tone: "volt",
    tilt: -7,
  },
  {
    kind: "coin",
    left: 8,
    top: 36,
    size: 104,
    popDelay: 0.46,
    floatDuration: 6.0,
    floatDelay: -3.0,
    travel: 10,
    tone: "volt",
  },
  {
    kind: "coin",
    left: 73,
    top: 50,
    size: 76,
    popDelay: 0.58,
    floatDuration: 4.6,
    floatDelay: -0.4,
    travel: 7,
    tone: "sage",
  },
  {
    kind: "note",
    left: 28,
    top: 60,
    size: 150,
    popDelay: 0.7,
    floatDuration: 5.4,
    floatDelay: -2.6,
    travel: 8,
    tone: "paper",
    tilt: 6,
  },
  {
    kind: "coin",
    left: 54,
    top: 73,
    size: 64,
    popDelay: 0.82,
    floatDuration: 6.8,
    floatDelay: -1.8,
    travel: 7,
    tone: "volt",
  },
  {
    kind: "spark",
    left: 88,
    top: 20,
    size: 14,
    popDelay: 0.94,
    floatDuration: 4.2,
    floatDelay: -0.9,
    travel: 6,
    tone: "volt",
  },
  {
    kind: "spark",
    left: 2,
    top: 82,
    size: 11,
    popDelay: 1.02,
    floatDuration: 4.8,
    floatDelay: -3.4,
    travel: 6,
    tone: "sage",
  },
];

function visualClass(piece: MoneyPiece): string {
  if (piece.kind === "coin") {
    return `${styles.heroMoneyCoin} ${
      piece.tone === "volt"
        ? styles.heroMoneyCoinVolt
        : styles.heroMoneyCoinSage
    }`;
  }
  if (piece.kind === "note") {
    return `${styles.heroMoneyNote} ${
      piece.tone === "volt"
        ? styles.heroMoneyNoteVolt
        : styles.heroMoneyNotePaper
    }`;
  }
  return `${styles.heroMoneySpark} ${
    piece.tone === "volt"
      ? styles.heroMoneySparkVolt
      : styles.heroMoneySparkSage
  }`;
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
          key={`${piece.kind}-${i}`}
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
              {piece.kind === "spark" ? null : "₹"}
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}
