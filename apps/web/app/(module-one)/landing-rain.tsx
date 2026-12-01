"use client";

/**
 * Volt Coin Rain — the coin-stack section's new look (Vivek's pick,
 * option #1, 1 Dec 2026; Awwwards "The Emoji Train" + "Flipping Out"
 * by Jon Kantner — technique borrowed, not copied). Fast rain in the
 * left/right gutters around the central stack: ~60% volt ₹ coins,
 * ~25% candlestick bars, ~15% cream banknotes, falling 1.2–2.2s and
 * tumbling end-over-end. Every 6s one hero coin arcs in, bounces
 * once off the top coin and lands; the stack dips 2–3px and a soft
 * volt glow pulses (see morph-coins-settle / morph-settle-glow in
 * landing.module.css). Fallen coins fade above the floor line;
 * nothing crosses the centre clear-zone or the caption band (the
 * gutters are 33% wide and masked at the bottom). CSS-only core:
 * 30 DOM nodes (8 per gutter on mobile), randomised custom props
 * from a seeded PRNG — deterministic, so the SSR HTML and the
 * hydrated client render the same rain (Math.random() would differ
 * and fail hydration). One fall keyframe + one flip keyframe,
 * transform/opacity only. IntersectionObserver pauses the field
 * off-screen; reduced motion freezes it to a static scatter.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./landing.module.css";

type RainKind = "coin" | "candle" | "note";

type RainItem = {
  kind: RainKind;
  x: string; // % across its gutter
  dur: string; // s per fall (1.2–2.2)
  delay: string; // s, negative — rain already mid-fall on load
  size: string; // px (coin diameter / candle height / note width)
  spin: string; // deg of rotateY flip per fall
  rest: string; // % down the gutter (reduced-motion scatter)
  up: boolean; // candles: up-bar (volt) vs down-bar (muted)
};

const KIND_CLASS: Record<RainKind, string | undefined> = {
  coin: styles.rainItemCoin,
  candle: styles.rainItemCandle,
  note: styles.rainItemNote,
};

// mulberry32 — a tiny deterministic PRNG (see the header note).
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildGutter(seed: number): RainItem[] {
  const rand = mulberry32(seed);
  return Array.from({ length: 15 }, (_, i) => {
    // Mix ~60/25/15: notes at i 3 and 11, candles at i%4 == 2,
    // coins elsewhere — and the first four are mixed, so the
    // reduced-motion scatter (first 4 per gutter) is mixed too.
    const kind: RainKind =
      i === 3 || i === 11 ? "note" : i % 4 === 2 ? "candle" : "coin";
    const dur = 1.2 + rand() * 1.0;
    const delay = -rand() * 2.4;
    const size =
      kind === "coin"
        ? 22 + rand() * 12
        : kind === "candle"
          ? 26 + rand() * 18
          : 40 + rand() * 12;
    const spin = (360 + Math.floor(rand() * 2) * 180) * (rand() < 0.5 ? 1 : -1);
    return {
      kind,
      x: `${(5 + rand() * 85).toFixed(1)}%`,
      dur: `${dur.toFixed(2)}s`,
      delay: `${delay.toFixed(2)}s`,
      size: `${Math.round(size)}px`,
      spin: `${spin}deg`,
      rest: `${(12 + rand() * 66).toFixed(1)}%`,
      up: rand() < 0.5,
    };
  });
}

export default function CoinRain({ heroOpacity }: { heroOpacity: number }) {
  const left = useMemo(() => buildGutter(20261201), []);
  const right = useMemo(() => buildGutter(20261202), []);
  const ref = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const first = entries[0];
        if (first) setPaused(!first.isIntersecting);
      },
      { threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const renderGutter = (items: RainItem[], side: string | undefined) => (
    <div className={`${styles.rainGutter} ${side}`} aria-hidden="true">
      {items.map((item, i) => (
        <span
          key={i}
          className={`${styles.rainItem} ${KIND_CLASS[item.kind]}${
            item.kind === "candle" && !item.up
              ? ` ${styles.rainItemCandleDown}`
              : ""
          }`}
          style={
            {
              "--x": item.x,
              "--dur": item.dur,
              "--delay": item.delay,
              "--size": item.size,
              "--spin": item.spin,
              "--rest": item.rest,
            } as React.CSSProperties
          }
        >
          <span className={styles.rainFlip}>
            {item.kind === "candle" ? null : "₹"}
          </span>
        </span>
      ))}
    </div>
  );

  return (
    <div
      ref={ref}
      className={`${styles.rain}${paused ? ` ${styles.rainPaused}` : ""}`}
      aria-hidden="true"
    >
      {renderGutter(left, styles.rainGutterLeft)}
      {renderGutter(right, styles.rainGutterRight)}
      {/* The hero coin only makes sense while the coins stage is
        visible — it fades with the stage, while the ambient rain
        keeps falling through the donut and trophy stages. */}
      <div
        className={styles.rainHero}
        style={{ opacity: heroOpacity }}
        aria-hidden="true"
      >
        <span className={styles.rainHeroCoin}>₹</span>
      </div>
    </div>
  );
}
