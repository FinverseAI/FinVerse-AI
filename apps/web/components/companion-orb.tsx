"use client";

/**
 * The AI companion's living orb (16 Dec 2026).
 *
 * Always gently alive: it breathes and its colours drift. It looks
 * toward the pointer, swells on hover, squishes when pressed or
 * touched and sends out a ripple. Its mood shows what the companion
 * is doing: calm when ready, swirling with orbiting dots while it
 * thinks, pulsing while an answer types out, and a ring ping when
 * there is something new.
 *
 * Only transform and opacity animate. Pointer movement writes two CSS
 * variables straight onto the element (no React re-render), at most
 * once a frame. Under prefers-reduced-motion it is a still gradient.
 */
import { useEffect, useRef } from "react";
import type { CompanionMood } from "../lib/companion-mood";

export function CompanionOrb({
  mood = "idle",
  size = 40,
  alert = false,
  className = "",
}: {
  mood?: CompanionMood;
  /** Diameter in px. */
  size?: number;
  /** Ping ring: something new is waiting. */
  alert?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  // Lean toward the pointer, wherever it is on the page.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      const box = el.getBoundingClientRect();
      const dx = x - (box.left + box.width / 2);
      const dy = y - (box.top + box.height / 2);
      const distance = Math.hypot(dx, dy) || 1;
      // Closer pointers pull harder; the pull never leaves the orb.
      const pull = Math.min(1, 220 / distance) * 0.18;
      el.style.setProperty("--orb-x", `${(dx / distance) * pull}`);
      el.style.setProperty("--orb-y", `${(dy / distance) * pull}`);
    };
    const onMove = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  function press() {
    ref.current?.setAttribute("data-pressed", "");
  }
  function release() {
    const el = ref.current;
    if (!el || !el.hasAttribute("data-pressed")) return;
    el.removeAttribute("data-pressed");
    // Restart the ripple: drop the attribute, force a reflow, set it.
    el.removeAttribute("data-ripple");
    void el.offsetWidth;
    el.setAttribute("data-ripple", "");
  }

  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-mood={mood}
      data-alert={alert ? "" : undefined}
      onPointerDown={press}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      style={{ width: size, height: size }}
      className={`fv-orb ${className}`}
    >
      <span className="fv-orb-body">
        <span className="fv-orb-blob fv-orb-blob-a" />
        <span className="fv-orb-blob fv-orb-blob-b" />
        <span className="fv-orb-blob fv-orb-blob-c" />
        <span className="fv-orb-gloss" />
      </span>
      <span className="fv-orb-orbit">
        <span />
        <span />
        <span />
      </span>
      <span className="fv-orb-ripple" />
      <span className="fv-orb-ping" />
    </span>
  );
}
