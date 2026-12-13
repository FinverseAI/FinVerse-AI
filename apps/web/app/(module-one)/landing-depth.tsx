"use client";

/**
 * 13 Dec 2026 — landing depth layer (Vivek: "make every component more
 * lively, interactive and 3D"). One delegated controller instead of
 * turning every server-rendered section into a client component:
 *
 *  - 3D tilt: cards, demos, toys and the phone lean toward the cursor
 *    and lift on hover (writes --fv-tx / --fv-ty / --fv-lift and the
 *    glare position --fv-gx / --fv-gy; the CSS owns the transform).
 *  - Magnetic CTAs: the volt / ink pill actions drift toward the
 *    cursor (--fv-mag-x / --fv-mag-y, the individual `translate`
 *    property, so hover/active transforms are untouched).
 *  - Spotlight: the hero, forest / paper panels and the finale carry a
 *    soft volt light that follows the cursor (--fv-mx / --fv-my).
 *  - Hero headline: the big title turns a few degrees toward the
 *    cursor and its extruded shadow swings the other way (--fv-hx /
 *    --fv-hy on the hero section).
 *  - Scroll progress: a thin volt bar at the top of the viewport.
 *
 * The scroll-in depth entrance is CSS only (animation-timeline:
 * view()), so it works without this file. Everything here is a mouse
 * / pen enhancement: touch devices and reduced motion get no
 * listeners at all, and nothing is ever hidden — the layer only
 * writes custom properties, never opacity or layout.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "../../lib/reduced-motion";
import styles from "./landing.module.css";

const cls = (name: string | undefined) => (name ? `.${name}` : "");
const join = (selectors: string[]) => selectors.filter(Boolean).join(", ");

const TILT_SELECTOR = join([
  cls(styles.preview),
  cls(styles.tourDemo),
  cls(styles.toy),
  cls(styles.vault),
  cls(styles.phoneStage),
  cls(styles.pricingCard),
  styles.heroStats ? `${cls(styles.heroStats)} > div` : "",
  styles.proofGrid ? `${cls(styles.proofGrid)} > div` : "",
  styles.honestyList ? `${cls(styles.honestyList)} li` : "",
]);

const MAGNET_SELECTOR = join([
  cls(styles.heroPrimary),
  cls(styles.finalePrimary),
  cls(styles.login),
]);

const SPOT_SELECTOR = join([
  cls(styles.hero),
  cls(styles.panelForest),
  cls(styles.panelPaper),
  cls(styles.finale),
]);

/** Write a batch of custom properties on the next frame, once. */
function framed() {
  const queue = new Map<HTMLElement, Record<string, string>>();
  let frame = 0;
  return (el: HTMLElement, vars: Record<string, string>) => {
    queue.set(el, { ...queue.get(el), ...vars });
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      for (const [target, values] of queue) {
        for (const [key, value] of Object.entries(values)) {
          target.style.setProperty(key, value);
        }
      }
      queue.clear();
    });
  };
}

const clamp = (value: number) => Math.max(-1, Math.min(1, value));

export default function LandingDepth() {
  const barRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  // Scroll progress runs for every pointer type: it is a state
  // readout, not decoration.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const max =
        document.documentElement.scrollHeight - window.innerHeight || 1;
      bar.style.setProperty(
        "--fv-progress",
        String(Math.min(1, Math.max(0, window.scrollY / max))),
      );
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      return;
    }
    const root = barRef.current?.closest<HTMLElement>(cls(styles.home));
    if (!root) return;
    const write = framed();

    let tilted: HTMLElement | null = null;
    let magnet: HTMLElement | null = null;
    let spot: HTMLElement | null = null;

    const releaseTilt = () => {
      if (!tilted) return;
      write(tilted, { "--fv-tx": "0", "--fv-ty": "0", "--fv-lift": "0" });
      tilted = null;
    };
    const releaseMagnet = () => {
      if (!magnet) return;
      write(magnet, { "--fv-mag-x": "0px", "--fv-mag-y": "0px" });
      magnet = null;
    };
    const releaseSpot = () => {
      if (!spot) return;
      write(spot, { "--fv-mx": "-9999px", "--fv-my": "-9999px" });
      spot = null;
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const target = event.target as Element | null;
      if (!target) return;

      // 3D tilt + glare.
      const card = TILT_SELECTOR
        ? target.closest<HTMLElement>(TILT_SELECTOR)
        : null;
      if (card !== tilted) releaseTilt();
      if (card) {
        tilted = card;
        const box = card.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        const y = (event.clientY - box.top) / box.height;
        write(card, {
          "--fv-tx": clamp(x * 2 - 1).toFixed(3),
          "--fv-ty": clamp(y * 2 - 1).toFixed(3),
          "--fv-lift": "1",
          "--fv-gx": `${(x * 100).toFixed(1)}%`,
          "--fv-gy": `${(y * 100).toFixed(1)}%`,
        });
      }

      // Magnetic CTA: drift up to ~30% of the offset from centre.
      const button = MAGNET_SELECTOR
        ? target.closest<HTMLElement>(MAGNET_SELECTOR)
        : null;
      if (button !== magnet) releaseMagnet();
      if (button) {
        magnet = button;
        const box = button.getBoundingClientRect();
        const dx = event.clientX - (box.left + box.width / 2);
        const dy = event.clientY - (box.top + box.height / 2);
        write(button, {
          "--fv-mag-x": `${(dx * 0.3).toFixed(1)}px`,
          "--fv-mag-y": `${(dy * 0.4).toFixed(1)}px`,
        });
      }

      // Spotlight + hero headline turn.
      const section = SPOT_SELECTOR
        ? target.closest<HTMLElement>(SPOT_SELECTOR)
        : null;
      if (section !== spot) releaseSpot();
      if (section) {
        spot = section;
        const box = section.getBoundingClientRect();
        const vars: Record<string, string> = {
          "--fv-mx": `${(event.clientX - box.left).toFixed(0)}px`,
          "--fv-my": `${(event.clientY - box.top).toFixed(0)}px`,
        };
        if (section.classList.contains(styles.hero ?? "")) {
          vars["--fv-hx"] = clamp(
            ((event.clientX - box.left) / box.width) * 2 - 1,
          ).toFixed(3);
          vars["--fv-hy"] = clamp(
            ((event.clientY - box.top) / box.height) * 2 - 1,
          ).toFixed(3);
        }
        write(section, vars);
      }
    };

    const onLeave = () => {
      releaseTilt();
      releaseMagnet();
      releaseSpot();
    };

    root.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerleave", onLeave);
    return () => {
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      onLeave();
    };
  }, [reducedMotion]);

  return (
    <div ref={barRef} className={styles.scrollProgress} aria-hidden="true" />
  );
}
