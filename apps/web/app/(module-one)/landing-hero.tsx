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
      {slices.map((holding) => (
        <circle
          key={holding.symbol}
          cx="110"
          cy="110"
          r={radius}
          fill="none"
          strokeWidth="34"
          stroke={holding.color}
          strokeDasharray={`${holding.dash} ${circumference - holding.dash}`}
          strokeDashoffset={-holding.offset}
          transform="rotate(-90 110 110)"
        />
      ))}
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

function Coins() {
  return (
    <div className={styles.morphCoins} aria-label="A stack of rupee coins">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={styles.morphCoin}
          style={{ "--coin-i": i } as React.CSSProperties}
        >
          ₹
        </span>
      ))}
    </div>
  );
}

function Trophy() {
  return (
    <svg
      viewBox="0 0 220 220"
      className={styles.morphTrophy}
      role="img"
      aria-label="Goal trophy"
    >
      <path d="M70 30h80v46a40 40 0 0 1-80 0V30Z" fill="var(--color-fv-volt)" />
      <path
        d="M70 44H44a26 26 0 0 0 26 32M150 44h26a26 26 0 0 1-26 32"
        fill="none"
        stroke="var(--color-fv-volt)"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <path
        d="M110 116v26M84 168h52M96 142h28"
        stroke="var(--color-fv-volt)"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <text
        x="110"
        y="82"
        textAnchor="middle"
        className={styles.morphTrophyGlyph}
      >
        ₹
      </text>
    </svg>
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
        <div className={styles.morphStage} style={{ opacity: coinsOpacity }}>
          <Coins />
        </div>
        <div className={styles.morphStage} style={{ opacity: donutOpacity }}>
          <Donut holdings={colored} />
        </div>
        <div className={styles.morphStage} style={{ opacity: trophyOpacity }}>
          <Trophy />
        </div>
        <p className={styles.morphCaption} aria-live="polite">
          {stageLabel}
        </p>
      </div>
    </div>
  );
}
