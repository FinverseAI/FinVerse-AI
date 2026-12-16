"use client";

/**
 * 13 Dec 2026 — finale 3D coin: a real CSS 3D rupee coin (a stack of
 * discs for thickness, an embossed ₹ face and a FinVerse "F" back)
 * that idles in a slow spin. Drag it (mouse, pen or touch) to throw
 * it; it eases back to the idle spin. Decorative, aria-hidden; the
 * finale's heading and action carry the meaning. Reduced motion
 * renders it once at a static three-quarter angle.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "../../lib/reduced-motion";
import styles from "./landing.module.css";

const EDGE_LAYERS = 14;
const IDLE_SPEED = 0.55; // deg per frame

export default function Coin3D() {
  const coinRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const coin = coinRef.current;
    if (!coin || reducedMotion) return;
    let angle = -24;
    let velocity = IDLE_SPEED;
    let dragging = false;
    let lastX = 0;
    let frame = 0;

    // Spin only while the coin is on screen and the tab is visible.
    // Each frame restyles 14 edge layers and the glare; left running
    // from page load (the coin sits at the very bottom), it kept a
    // phone's main thread busy for the whole visit (Lighthouse, Dec
    // 2026: ~2.5 s of blocking time on mobile).
    let onScreen = false;
    const tick = () => {
      if (!dragging) velocity += (IDLE_SPEED - velocity) * 0.025;
      angle += velocity;
      coin.style.setProperty("--fv-coin-angle", `${angle.toFixed(2)}deg`);
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      const shouldRun = onScreen && document.visibilityState === "visible";
      if (shouldRun && !frame) {
        frame = requestAnimationFrame(tick);
      } else if (!shouldRun && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = Boolean(entry?.isIntersecting);
      sync();
    });
    observer.observe(coin);
    document.addEventListener("visibilitychange", sync);

    const onDown = (event: PointerEvent) => {
      dragging = true;
      lastX = event.clientX;
      coin.setPointerCapture(event.pointerId);
    };
    const onMove = (event: PointerEvent) => {
      if (!dragging) return;
      const dx = event.clientX - lastX;
      lastX = event.clientX;
      velocity = Math.max(-30, Math.min(30, dx * 0.9));
    };
    const onUp = () => {
      dragging = false;
    };
    coin.addEventListener("pointerdown", onDown);
    coin.addEventListener("pointermove", onMove);
    coin.addEventListener("pointerup", onUp);
    coin.addEventListener("pointercancel", onUp);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      coin.removeEventListener("pointerdown", onDown);
      coin.removeEventListener("pointermove", onMove);
      coin.removeEventListener("pointerup", onUp);
      coin.removeEventListener("pointercancel", onUp);
    };
  }, [reducedMotion]);

  return (
    <div className={styles.coinStage} aria-hidden="true">
      <div ref={coinRef} className={styles.coin3d}>
        {Array.from({ length: EDGE_LAYERS }, (_, i) => (
          <span
            key={i}
            className={styles.coinEdge}
            style={
              {
                "--fv-z": `${(i - (EDGE_LAYERS - 1) / 2).toFixed(1)}px`,
              } as React.CSSProperties
            }
          />
        ))}
        <span className={`${styles.coinFace} ${styles.coinFront}`}>
          <span className={styles.coinRim}>FINVERSE · EVERY RUPEE</span>
          <span className={styles.coinGlyph}>₹</span>
        </span>
        <span className={`${styles.coinFace} ${styles.coinBack}`}>
          <span className={styles.coinRim}>HAS A JOB · FINVERSE</span>
          <span className={styles.coinGlyph}>F</span>
        </span>
      </div>
      <span className={styles.coinShadow} />
    </div>
  );
}
