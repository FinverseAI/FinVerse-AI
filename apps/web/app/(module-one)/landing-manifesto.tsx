"use client";

/**
 * Phase 2 — manifesto (plan v1.0 §5/§8, super.money About): one
 * paragraph that fills grey → ink word-by-word on scroll. An
 * IntersectionObserver + scroll progress set each word's fill;
 * reduced motion renders the whole paragraph in ink.
 */
import { useEffect, useRef, useState } from "react";
import styles from "./landing.module.css";

const WORDS =
  "Money is not a number on a screen. It is the rent that is already due, the trip you are saving for, the month that has to add up. FinVerse keeps every rupee where you can see it — what came in, what went out, what is working, and what is still waiting for its job.".split(
    " ",
  );

export default function LandingManifesto() {
  const ref = useRef<HTMLParagraphElement>(null);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  // Reduced motion renders the whole paragraph in ink from first paint.
  const [progress, setProgress] = useState(() =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 1
      : 0,
  );

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReducedMotion(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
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

  const filled = Math.round(progress * WORDS.length);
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
