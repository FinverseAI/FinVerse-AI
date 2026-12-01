"use client";

// Fix 10 — Awwwards "On-scroll animations": a section enters once,
// blur-to-sharp + fade-up via the existing .fv-motion-reveal token
// animation (500ms, --fv-ease-out), staggered with --fv-delay.
//
// Content is never hidden: the class is only added by
// IntersectionObserver after mount, so no-JS captures and anything
// the observer never reaches show everything (the Item 15 rule —
// the old scroll-reveal opacity-0 trap is not coming back). Under
// reduced motion the hook keeps the class off entirely and the
// section renders in its final state.
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useReducedMotion } from "../../lib/reduced-motion";

export default function Reveal({
  children,
  delay = 0,
}: {
  children: ReactNode;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [reducedMotion]);

  return (
    <div
      ref={ref}
      className={inView && !reducedMotion ? "fv-motion-reveal" : undefined}
      style={{ "--fv-delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}
