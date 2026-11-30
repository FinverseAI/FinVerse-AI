"use client";

/**
 * Phase 2 — manifesto (plan v1.0 §5/§8, super.money About): one
 * paragraph that fills grey → ink word-by-word on scroll. An
 * IntersectionObserver + scroll progress set each word's fill;
 * reduced motion renders the whole paragraph in ink.
 */
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../../lib/reduced-motion";
import styles from "./landing.module.css";

const WORDS =
  "Money is not a number on a screen. It is the rent that is already due, the trip you are saving for, the month that has to add up. FinVerse keeps every rupee where you can see it — what came in, what went out, what is working, and what is still waiting for its job.".split(
    " ",
  );

export default function LandingManifesto() {
  const ref = useRef<HTMLParagraphElement>(null);
  // Phase 6: the preference comes from the shared external store
  // (lib/reduced-motion.ts) — a lazy matchMedia initializer would
  // render different word classes than the SSR HTML and fail
  // hydration (React #418). Reduced motion renders the whole
  // paragraph in ink (the `filled` derivation below).
  const reducedMotion = useReducedMotion();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      // The mount race: this effect's first update() runs while the
      // store still holds the server snapshot (false), so the flag
      // is re-checked here instead of trusting the closure.
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const rect = el.getBoundingClientRect();
      const viewport = window.innerHeight;
      const p = Math.min(
        1,
        Math.max(
          0,
          (viewport * 0.85 - rect.top) / (rect.height + viewport * 0.3),
        ),
      );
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

  // The fill derives from the flag, not only the scroll progress —
  // the scroll effect's first update() runs while the store still
  // holds the server snapshot, and would otherwise leave
  // reduced-motion users at progress 0.
  const filled = Math.round((reducedMotion ? 1 : progress) * WORDS.length);
  return (
    <section className={styles.manifesto} aria-labelledby="manifesto-heading">
      <p className={styles.eyebrow}>MANIFESTO / WHY FINVERSE EXISTS</p>
      <h2 id="manifesto-heading" className="sr-only">
        Why FinVerse exists
      </h2>
      <p ref={ref} className={styles.manifestoText}>
        {WORDS.map((word, index) => (
          <span
            key={`${word}-${index}`}
            className={
              index < filled ? styles.manifestoWordOn : styles.manifestoWordOff
            }
          >
            {word}{" "}
          </span>
        ))}
      </p>
    </section>
  );
}
