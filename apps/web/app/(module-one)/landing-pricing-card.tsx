"use client";

/**
 * 13 Dec 2026 — pricing as a 3D flip card. Front: the one true price
 * (₹0). Back: what that price covers, the same list the pricing copy
 * states. Flips on hover (fine pointers) and on click / Enter /
 * Space everywhere; aria-pressed reports which face is showing. Both
 * faces stay in the accessibility tree, so the content is the same
 * for every reader. Nothing invented: there is no paid plan.
 */
import { useState } from "react";
import styles from "./landing.module.css";

const included = [
  "Budgets and bills",
  "Goals",
  "Market research and watchlists",
  "Alerts",
  "FinVerse AI",
];

export default function PricingCard() {
  const [flipped, setFlipped] = useState(false);
  return (
    <div className={styles.pricingCard}>
      <button
        type="button"
        className={`${styles.pricingFlip}${flipped ? ` ${styles.pricingFlipped}` : ""}`}
        aria-pressed={flipped}
        onClick={() => setFlipped((value) => !value)}
      >
        <span className={`${styles.pricingFace} ${styles.pricingFront}`}>
          <span className={styles.pricingTag}>Every feature</span>
          <span className={styles.pricingPrice}>₹0</span>
          <span className={styles.pricingPer}>per month, no paid plan</span>
          <span className={styles.pricingHint}>
            Flip to see what&rsquo;s included
          </span>
        </span>
        <span className={`${styles.pricingFace} ${styles.pricingBack}`}>
          <span className={styles.pricingTag}>Included for ₹0</span>
          <span className={styles.pricingList}>
            {included.map((item) => (
              <span key={item} className={styles.pricingItem}>
                {item}
              </span>
            ))}
          </span>
          <span className={styles.pricingHint}>
            Tax &amp; Compliance is planned, not built, not charged for.
          </span>
        </span>
      </button>
    </div>
  );
}
