"use client";

/**
 * Fix 12 follow-up (1 Dec 2026) — the shield + lock toy, animated.
 * The security panel's guardrails visual was static: a white shield,
 * a dark lock with a volt dot, over the doodle pattern. Now it reads
 * as "protected / locked safe" on a calm 6s loop, CSS keyframes only:
 * the shackle snaps shut at the loop's opening beat, the shield gives
 * a soft volt glow + pulse as the lock lands, and a check draws in
 * below the lock. The lock is shut for ~85% of the loop. Transform /
 * opacity only (the check's draw is a stroke-dashoffset paint on one
 * small path, never layout). Forest & Volt tokens only; the toy's
 * fills are the same four brand literals the static toy used
 * (#C7D3BA sage, #F4F6F1 cream, #122D28 forest, #D5FC65 volt).
 * Reduced motion renders the locked state statically (shackle shut,
 * glow dim, check drawn) via the shared hook + the media query.
 */
import { useReducedMotion } from "../../lib/reduced-motion";
import styles from "./landing.module.css";
import { GroundShadow, MaterialDefs } from "./landing-materials";

export default function ShieldToy() {
  const reducedMotion = useReducedMotion();
  return (
    <svg
      viewBox="0 0 320 240"
      className={`${styles.toy}${
        reducedMotion ? ` ${styles.shieldStatic}` : ""
      }`}
      role="img"
      aria-label="A padlock and shield: the shackle snaps shut, the shield glows, and a check draws in"
    >
      <defs>
        <MaterialDefs prefix="shield" />
        <radialGradient id="shield-glow">
          {/* Fix round 2 (1 Dec 2026): 0.55 was too faint under the
             0.28 CSS peak — 0.75 headroom for the stronger pulse. */}
          <stop
            offset="0%"
            style={{ stopColor: "var(--color-fv-volt)" }}
            stopOpacity="0.75"
          />
          <stop
            offset="100%"
            style={{ stopColor: "var(--color-fv-volt)" }}
            stopOpacity="0"
          />
        </radialGradient>
      </defs>
      {/* Soft volt glow behind the shield, pulsing when the lock snaps shut. */}
      <ellipse
        className={styles.shieldGlow}
        cx="160"
        cy="130"
        rx="125"
        ry="105"
        fill="url(#shield-glow)"
      />
      <GroundShadow prefix="shield" cx={160} cy={236} rx={80} />
      <g className={styles.shieldPulse}>
        {/* 13 Dec 2026, real materials: a polished steel shield with
            a bevelled rim, an enamel face, and a brass padlock with a
            chrome shackle and a cut keyhole. */}
        <path
          d="M160 24 248 56v66c0 56-38 92-88 110-50-18-88-54-88-110V56L160 24Z"
          fill="url(#shield-chrome)"
        />
        <path
          d="M160 24 248 56v66c0 56-38 92-88 110-50-18-88-54-88-110V56L160 24Z"
          fill="url(#shield-light)"
        />
        <path
          d="M160 44 228 70v52c0 44-30 74-68 89-38-15-68-45-68-89V70l68-26Z"
          fill="#F4F6F1"
          stroke="black"
          strokeOpacity="0.25"
          strokeWidth="1.5"
        />
        <path
          d="M160 44 228 70v52c0 44-30 74-68 89-38-15-68-45-68-89V70l68-26Z"
          fill="url(#shield-shade)"
          opacity="0.35"
        />
        <path
          className={styles.shieldShackle}
          d="M144 116v-16a16 16 0 0 1 32 0v16"
          fill="none"
          stroke="url(#shield-chromev)"
          strokeWidth="8"
        />
        <rect
          x="136"
          y="116"
          width="48"
          height="40"
          rx="8"
          fill="url(#shield-gold)"
        />
        <rect
          x="136"
          y="116"
          width="48"
          height="40"
          rx="8"
          fill="url(#shield-light)"
        />
        <circle cx="160" cy="134" r="5" fill="#122D28" />
        <path d="M158.5 136h3l1.5 9h-6Z" fill="#122D28" />
        <path
          className={styles.shieldCheck}
          d="M142 186l12 12 24-24"
          fill="none"
          stroke="#122D28"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
