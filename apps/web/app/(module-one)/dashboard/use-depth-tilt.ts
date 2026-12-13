"use client";

/**
 * 13 Dec 2026 — dashboard depth (Vivek: "dashboard bhi 3D bana do";
 * agreed level: "depth, not tilt"). The net-worth card is the one
 * element on the dashboard that tilts: a few degrees toward a fine
 * pointer, with a moving light. It writes --fv-tx / --fv-ty / --fv-lift
 * and the light position --fv-gx / --fv-gy; the CSS module owns the
 * transform. Touch and reduced motion get no listeners, so the card
 * stays flat for them. Figures never move while you read them: the
 * tilt is capped at 3deg and eases back on leave.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "../../../lib/reduced-motion";

export function useDepthTilt<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      return;
    }
    let frame = 0;
    let next: Record<string, string> | null = null;
    const flush = () => {
      frame = 0;
      if (!next) return;
      for (const [key, value] of Object.entries(next)) {
        el.style.setProperty(key, value);
      }
      next = null;
    };
    const queue = (vars: Record<string, string>) => {
      next = { ...next, ...vars };
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const box = el.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      queue({
        "--fv-tx": (x * 2 - 1).toFixed(3),
        "--fv-ty": (y * 2 - 1).toFixed(3),
        "--fv-lift": "1",
        "--fv-gx": `${(x * 100).toFixed(1)}%`,
        "--fv-gy": `${(y * 100).toFixed(1)}%`,
      });
    };
    const onLeave = () =>
      queue({ "--fv-tx": "0", "--fv-ty": "0", "--fv-lift": "0" });
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [reducedMotion]);

  return ref;
}
