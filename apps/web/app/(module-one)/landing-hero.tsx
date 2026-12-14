"use client";

/**
 * Phase 2 — landing hero morph (plan v1.0 §5/§8): ONE pinned
 * scroll-morph, coins → portfolio donut → goal trophy, then normal
 * scroll — no full scroll-jacking. Sticky positioning + an rAF scroll
 * handler drive the three stages; reduced motion shows the final
 * (trophy) state statically. The donut slices come from the guest
 * portfolio passed in as props — never invented here.
 */
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../../lib/reduced-motion";
import CoinRain from "./landing-rain";
import DoodlePattern from "./landing-doodle";
import GoalTrophy from "./landing-trophy";
import styles from "./landing.module.css";

export type MorphHolding = {
  symbol: string;
  value: number;
  color: string;
};

// Fix 4 — every slice must read on the canvas in BOTH themes. The old
// third colour was the light canvas (#F4F6F1), so INFY.NS's ~27% slice
// was invisible in the light theme (and #7FB069 was not a token at
// all). Theme-aware tokens, like the dashboard donut uses: volt,
// sage, ink and gain all contrast with the canvas in light and dark.
const HOLDING_COLORS = [
  "var(--color-fv-volt)",
  "var(--color-fv-sage)",
  "var(--color-fv-ink)",
  "var(--color-fv-gain)",
];

function Donut({ holdings }: { holdings: MorphHolding[] }) {
  const total = holdings.reduce((sum, holding) => sum + holding.value, 0);
  const radius = 80;
  const circumference = 2 * Math.PI * radius;
  // Cumulative slice offsets, computed purely — no mutation during render.
  const slices = holdings.reduce<
    {
      symbol: string;
      value: number;
      color: string;
      dash: number;
      offset: number;
    }[]
  >((list, holding) => {
    const fraction = total > 0 ? holding.value / total : 0;
    const dash = fraction * circumference;
    const previous = list.at(-1);
    const offset = previous ? previous.offset + previous.dash : 0;
    return [...list, { ...holding, dash, offset }];
  }, []);
  return (
    <svg
      viewBox="0 0 220 220"
      className={styles.morphDonut}
      role="img"
      aria-label="Portfolio allocation donut"
    >
      <circle
        cx="110"
        cy="110"
        r={radius}
        fill="none"
        strokeWidth="34"
        stroke="var(--color-fv-hairline)"
      />
      {/* 14 Dec 2026 — a real ring, not a flat stroke: a bevel
        gradient over the slices (dark at both edges, lit across the
        middle) gives the ring a rounded surface, a thin gloss arc
        catches the light top-left, and each slice stops 1.5 units
        short so a seam shows between holdings. */}
      <defs>
        <radialGradient
          id="fv-donut-bevel"
          gradientUnits="userSpaceOnUse"
          cx="110"
          cy="110"
          r="97"
        >
          <stop offset="0.649" stopColor="rgb(0 0 0)" stopOpacity="0" />
          <stop offset="0.65" stopColor="rgb(0 0 0)" stopOpacity="0.3" />
          <stop offset="0.74" stopColor="rgb(255 255 255)" stopOpacity="0.3" />
          <stop offset="0.84" stopColor="rgb(255 255 255)" stopOpacity="0" />
          <stop offset="0.93" stopColor="rgb(0 0 0)" stopOpacity="0.06" />
          <stop offset="1" stopColor="rgb(0 0 0)" stopOpacity="0.32" />
        </radialGradient>
      </defs>
      {slices.map((holding) => (
        <circle
          key={holding.symbol}
          cx="110"
          cy="110"
          r={radius}
          fill="none"
          strokeWidth="34"
          stroke={holding.color}
          strokeDasharray={`${Math.max(0, holding.dash - 1.5)} ${
            circumference - Math.max(0, holding.dash - 1.5)
          }`}
          strokeDashoffset={-holding.offset}
          transform="rotate(-90 110 110)"
        />
      ))}
      <circle
        cx="110"
        cy="110"
        r={radius}
        fill="none"
        strokeWidth="34"
        stroke="url(#fv-donut-bevel)"
        pointerEvents="none"
      />
      <circle
        cx="110"
        cy="110"
        r="90"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        stroke="rgb(255 255 255)"
        strokeOpacity="0.45"
        strokeDasharray={`${(2 * Math.PI * 90 * 0.14).toFixed(1)} ${(
          2 *
          Math.PI *
          90 *
          0.86
        ).toFixed(1)}`}
        transform="rotate(-160 110 110)"
        className={styles.morphDonutGloss}
      />
      <text
        x="110"
        y="104"
        textAnchor="middle"
        className={styles.morphDonutLabel}
      >
        Invested
      </text>
      <text
        x="110"
        y="128"
        textAnchor="middle"
        className={styles.morphDonutValue}
      >
        {holdings.length} holdings
      </text>
    </svg>
  );
}

/**
 * Fix 9 — 3D coin stack (Vivek: the stack is good, make it MORE
 * 3D-looking and MORE dynamic): the five coins live in a perspective
 * scene (landing.module.css) — tilted toward the viewer, each on its
 * own translateZ layer, spinning around the stack's axis and bobbing
 * in depth at its own rate. `scroll` is the coins stage's progress
 * (0 at the top, 1 as the stage fades) and steepens the tilt / opens
 * the spacing; mouse parallax tilts the stack a few degrees toward
 * the cursor (rAF-throttled, pointer only, never under reduced
 * motion). Reduced motion renders the final arrangement statically.
 */
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
/** Smoothstep: eases in and out, so the explosion starts and lands soft. */
const smooth = (t: number) => t * t * (3 - 2 * t);

function Coins({
  scroll,
  reducedMotion,
}: {
  scroll: number;
  reducedMotion: boolean;
}) {
  const stackRef = useRef<HTMLDivElement>(null);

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
        const el = stackRef.current;
        if (!el) return;
        const nx = event.clientX / window.innerWidth - 0.5;
        const ny = event.clientY / window.innerHeight - 0.5;
        el.style.setProperty("--coin-ry", `${(nx * 14).toFixed(2)}deg`);
        el.style.setProperty("--coin-rx", `${(ny * -10).toFixed(2)}deg`);
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  // 13 Dec 2026 — scroll-scrubbed exploded view (Vivek: "scroll ke
  // sath aur bhi tagdi aur 3d"; technique from the Awwwards element
  // "Scroll Triggered 3D Animation", GRASS Vionaro V8: the product
  // pulls apart into its layers while the camera moves; borrowed, not
  // copied). Over the coins stage's own progress the stack explodes
  // along its axis, fans into a spiral, the camera orbits, pushes in
  // and rises to a top-down view; past the midpoint the coins keep
  // flying apart as the stage hands off to the donut. Reduced motion
  // keeps the CSS rest values (no vars written).
  const explode = smooth(clamp01((scroll - 0.04) / 0.46));
  const fly = smooth(clamp01((scroll - 0.5) / 0.5));
  const choreography: Record<string, string> = reducedMotion
    ? {}
    : {
        "--coin-explode": explode.toFixed(3),
        "--coin-fly": fly.toFixed(3),
        "--coin-gap": `${(14 + explode * 44 + fly * 34).toFixed(1)}px`,
        "--coin-orbit": `${(-28 + scroll * 64).toFixed(1)}deg`,
        "--coin-dolly": (0.9 + explode * 0.2 + fly * 0.14).toFixed(3),
      };

  // CSS custom properties aren't in React.CSSProperties; build them as
  // a plain record first, then cast once.
  const stackStyle: Record<string, string | number> = {
    "--coin-scroll": scroll,
    ...choreography,
  };

  return (
    <div
      ref={stackRef}
      className={`${styles.morphCoins} ${styles.morphCoinsSettle}${
        reducedMotion ? ` ${styles.morphCoinsStatic}` : ""
      }`}
      style={stackStyle as React.CSSProperties}
      aria-label="A stack of rupee coins"
    >
      <div className={styles.morphCoinsFloat}>
        <div className={styles.morphCoinsTilt}>
          <div className={styles.morphCoinsSpin}>
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className={styles.morphCoin}
                style={{ "--coin-i": i } as React.CSSProperties}
              >
                {/* 13 Dec 2026 — real coin thickness: four milled-edge
                  discs stacked behind the face (3px apart), so the
                  tilted stack shows a reeded metal edge, not a gap. */}
                {[1, 2, 3, 4].map((k) => (
                  <span
                    key={k}
                    className={styles.morphCoinEdge}
                    style={{ "--edge-k": k } as React.CSSProperties}
                  />
                ))}
                <span className={styles.morphCoinFace}>₹</span>
              </span>
            ))}
          </div>
        </div>
        <span className={styles.morphCoinsShadow} aria-hidden="true" />
      </div>
    </div>
  );
}

export default function HeroMorph({
  holdings,
}: {
  holdings: { symbol: string; value: number }[];
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  // Phase 6: the preference comes from the shared external store
  // (lib/reduced-motion.ts) — a lazy matchMedia initializer would
  // render a different morph stage than the SSR HTML and fail
  // hydration (React #418).
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = el.offsetHeight - window.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -rect.top / total)) : 1;
      setProgress(p);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  // Stage windows over progress: coins 0–0.4, donut 0.3–0.7, trophy 0.6–1.
  const p = reducedMotion ? 1 : progress;
  const fade = (from: number, to: number) =>
    Math.min(1, Math.max(0, (p - from) / (to - from)));
  const coinsOpacity = 1 - fade(0.18, 0.4);
  const donutOpacity = fade(0.28, 0.45) * (1 - fade(0.62, 0.78));
  const trophyOpacity = fade(0.66, 0.85);
  // 14 Dec 2026: the trophy stage's own progress drives the rebuilt
  // trophy (rise, turn, coins into the cup, goal ring, confetti).
  const trophyProgress = fade(0.62, 0.96);
  // Fix 9: the coins stage's own progress (0 → 1 across its window)
  // drives the 3D stack's tilt and spacing.
  const coinsScroll = Math.min(1, Math.max(0, p / 0.4));
  const stageLabel =
    p < 0.33
      ? "Coins — every rupee in"
      : p < 0.66
        ? "Portfolio — every rupee invested"
        : "Goal — every rupee with a job";
  const colored = holdings.map((holding, i) => ({
    ...holding,
    color: HOLDING_COLORS[i % HOLDING_COLORS.length]!,
  }));

  return (
    <div ref={wrapRef} className={styles.morphWrap} aria-hidden="false">
      <div className={styles.morphSticky}>
        {/* Follow-up fix (1 Dec 2026): the Fix 6 doodle tile at canvas
          tone fills the stage's empty cream behind the stack — the
          morph's own scope note (Fix 6) is extended by this fix. */}
        <DoodlePattern tone="canvas" />
        <div className={styles.morphStage} style={{ opacity: coinsOpacity }}>
          {/* Volt Coin Rain (1 Dec 2026): the settle glow sits behind
            the stack inside the coins stage, so it fades with the
            stage and pulses on the hero coin's 6s cycle. */}
          <span className={styles.morphSettleGlow} aria-hidden="true" />
          <Coins scroll={coinsScroll} reducedMotion={reducedMotion} />
        </div>
        <div className={styles.morphStage} style={{ opacity: donutOpacity }}>
          <Donut holdings={colored} />
        </div>
        <div className={styles.morphStage} style={{ opacity: trophyOpacity }}>
          <GoalTrophy t={trophyProgress} reducedMotion={reducedMotion} />
        </div>
        {/* Volt Coin Rain (1 Dec 2026): rendered after the stages so
          it paints above them (the gutters never overlap the stack,
          and the hero coin arcs onto it) and below the caption. The
          ambient rain runs through all three stages; only the hero
          coin fades with the coins stage (heroOpacity). */}
        <CoinRain heroOpacity={coinsOpacity} />
        <p className={styles.morphCaption} aria-live="polite">
          {stageLabel}
        </p>
      </div>
    </div>
  );
}
