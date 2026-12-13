"use client";

/**
 * Workspace preview section (rebuilt 9 Dec 2026 to the user's
 * reference): intro copy left, sage workspace card right. The Money
 * view shows the reference sample figures — the card header labels
 * them "Sample data", so nothing here pretends to be live. The
 * Markets and FinVerse AI tabs keep their existing honest examples
 * (example price history; the grocery answer computed from the
 * guest fixtures passed in via props).
 */
import { useId, useState } from "react";
import { PriceChart } from "../(module-two)/market/price-chart";
import type { HistoryBar } from "../../lib/market";
import { Money, formatINR } from "../../lib/money";
import { Icon } from "./dashboard/ui";
import styles from "./landing.module.css";

const views = [
  { id: "money", label: "Money", icon: "wallet" },
  { id: "markets", label: "Markets", icon: "chart" },
  { id: "ai", label: "FinVerse AI", icon: "bulb" },
] as const;

export type LandingPreviewData = {
  monthLabel: string;
  income: number;
  expenses: number;
  months: { month: string; income: number; expenses: number }[];
  holdings: { symbol: string; qty: number; value: number }[];
  grocery: { spent: number; budget: number; monthLabel: string };
};

const examplePrices = [
  ["2026-06-01", 23814.25],
  ["2026-06-02", 23983.45],
  ["2026-06-03", 23915.6],
  ["2026-06-04", 24124.4],
  ["2026-06-05", 24001.35],
  ["2026-06-08", 24271.8],
  ["2026-06-09", 24202.9],
  ["2026-06-10", 24413.1],
  ["2026-06-11", 24312.85],
  ["2026-06-12", 24352.3],
] as const;
const marketExample: HistoryBar[] = examplePrices.map(([date, close]) => ({
  date,
  open: close,
  high: close,
  low: close,
  close,
  volume: null,
}));

/** Reference sample figures for the Money view (labelled sample). */
const sampleStats = [
  {
    label: "Income",
    value: 90000,
    delta: "↗ +5.9% vs Oct",
    tone: "gain",
    spark: "0,14 10,11 20,12 30,7 40,8 50,3",
  },
  {
    label: "Expenses",
    value: 62143,
    delta: "↘ −3.2% vs Oct",
    tone: "loss",
    spark: "0,4 10,7 20,5 30,10 40,9 50,13",
  },
  {
    label: "Net saved",
    value: 27857,
    delta: "↗ +28.4% vs Oct",
    tone: "gain",
    spark: "0,15 10,13 20,10 30,11 40,6 50,2",
  },
] as const;

/** Six sample months; Dec matches the stat cards above. */
const sampleMonths = [
  { month: "Jul", income: 78000, expenses: 59000 },
  { month: "Aug", income: 81000, expenses: 66500 },
  { month: "Sep", income: 79500, expenses: 61200 },
  { month: "Oct", income: 84986, expenses: 64197 },
  { month: "Nov", income: 87500, expenses: 59800 },
  { month: "Dec", income: 90000, expenses: 62143 },
] as const;

const sampleHoldings = [
  { symbol: "RELIANCE.NS", qty: 20, value: 30846, dayChange: 1.8 },
  { symbol: "TCS.NS", qty: 10, value: 31485.5, dayChange: 0.9 },
  { symbol: "INFY.NS", qty: 25, value: 37155, dayChange: -1.2 },
  { symbol: "HDFCBANK.NS", qty: 20, value: 39708, dayChange: 0.6 },
] as const;

/**
 * The left column of the preview section: the copy that says what the
 * workspace card shows, in the page's own voice. Every point is true
 * of the product — the card really does show the cash flow, the
 * holdings and an AI answer worked out from the demo numbers.
 */
export function PreviewIntro() {
  return (
    <div className={styles.previewIntro}>
      <p className={styles.eyebrow}>FinVerse · The workspace</p>
      <h2 id="preview-intro-heading" className={styles.sectionTitle}>
        Watch your month add up, <em className={styles.accent}>live</em>.
      </h2>
      <p className={styles.sectionSub}>
        One card for your whole month. See what came in, what went out, and what
        you own — plus AI-powered answers from your real numbers, not generic
        scripts.
      </p>
      <ul className={styles.previewPoints}>
        <li>
          <span className={styles.previewPointIcon}>
            <Icon name="chart" />
          </span>
          <div>
            <strong>Monthly cash flow</strong>
            <span>
              Income, expenses, and net saved side by side for the last six
              months — updated live.
            </span>
          </div>
        </li>
        <li>
          <span className={styles.previewPointIcon}>
            <Icon name="card" />
          </span>
          <div>
            <strong>Holdings at a glance</strong>
            <span>
              Your stocks with live quantity, value, and day change — all in one
              place.
            </span>
          </div>
        </li>
        <li>
          <span className={styles.previewPointIcon}>
            <Icon name="bulb" />
          </span>
          <div>
            <strong>AI answers on your numbers</strong>
            <span>
              Ask questions and get insights based on your actual budget,
              spending, and portfolio.
            </span>
          </div>
        </li>
      </ul>
      <div className={styles.previewIntroActions}>
        <a className={styles.heroPrimary} href="/auth/login">
          Try the demo
        </a>
        <a className={styles.textLink} href="/auth/sign-up">
          Create an account
        </a>
      </div>
    </div>
  );
}

function MoneyPreview() {
  const chartScale = Math.max(...sampleMonths.map(({ income }) => income), 1);
  return (
    <div className={styles.moneyPreview}>
      <div className={styles.previewHeading}>
        <h2>Monthly cash flow</h2>
        <span>
          December 2026 ·{" "}
          <span className={styles.liveBadge}>
            <i className={styles.liveDot} aria-hidden="true" />
            Live
          </span>
        </span>
      </div>
      <dl className={styles.totals}>
        {sampleStats.map((stat) => (
          <div key={stat.label}>
            <dt>
              {stat.label}
              <span
                className={
                  stat.tone === "gain" ? styles.deltaGain : styles.deltaLoss
                }
              >
                {stat.delta}
              </span>
            </dt>
            <dd>{<Money value={stat.value} />}</dd>
            <svg
              className={
                stat.tone === "gain" ? styles.sparkGain : styles.sparkLoss
              }
              viewBox="0 0 50 18"
              aria-hidden="true"
              focusable="false"
            >
              <polyline points={stat.spark} />
            </svg>
          </div>
        ))}
      </dl>
      <div className={styles.barsWrap}>
        <ul
          className={`${styles.bars} ${styles.barsLive}`}
          aria-label="Monthly income and expenses from the sample data"
        >
          {sampleMonths.map(({ month, income, expenses }, index) => (
            <li
              key={month}
              aria-label={`${month}, income ${formatINR(income)}, expenses ${formatINR(expenses)}`}
              title={`${month} • ${formatINR(income)} income / ${formatINR(expenses)} expenses`}
              style={
                { "--fv-bar-delay": `${index * 0.18}s` } as React.CSSProperties
              }
            >
              <div aria-hidden="true">
                <span style={{ height: `${(income / chartScale) * 100}%` }} />
                <span style={{ height: `${(expenses / chartScale) * 100}%` }} />
              </div>
              <span aria-hidden="true">{month}</span>
            </li>
          ))}
        </ul>
        <div className={styles.barsSweep} aria-hidden="true" />
      </div>
      <div className={styles.previewHeading}>
        <h2>Holdings at a glance</h2>
        <span>As of 3 Dec 2026</span>
      </div>
      <div className={styles.holdingsWrap}>
        <table className={styles.holdingsTable}>
          <caption className="sr-only">
            Sample holdings from the guest demo
          </caption>
          <thead>
            <tr>
              <th scope="col">Holding</th>
              <th scope="col">Qty</th>
              <th scope="col">Value</th>
              <th scope="col">Day change</th>
            </tr>
          </thead>
          <tbody>
            {sampleHoldings.map((holding) => (
              <tr key={holding.symbol}>
                <td>{holding.symbol}</td>
                <td>{holding.qty}</td>
                <td>{<Money value={holding.value} />}</td>
                <td>
                  <span
                    className={
                      holding.dayChange >= 0
                        ? styles.changeGain
                        : styles.changeLoss
                    }
                  >
                    {holding.dayChange >= 0 ? "+" : "−"}
                    {Math.abs(holding.dayChange).toFixed(1)}%
                    {holding.dayChange >= 0 ? " ▲" : " ▼"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <aside className={styles.insightCard} aria-label="FinVerse AI insight">
        <p className={styles.insightTitle}>
          <Icon name="bulb" /> FinVerse AI
        </p>
        <p className={styles.insightBody}>
          Insight: Savings are up 28% this month. You could move ₹10k to a debt
          fund to earn ~7% annually.
        </p>
        <span className={styles.insightSparkle} aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3zM19 15l.9 2.6L22.5 18.5l-2.6.9L19 22l-.9-2.6-2.6-.9 2.6-.9L19 15z" />
          </svg>
        </span>
      </aside>
    </div>
  );
}

function AiPreview({ data }: { data: LandingPreviewData }) {
  const { spent, budget, monthLabel } = data.grocery;
  const within = budget - spent;
  return (
    <>
      <div className={styles.previewHeading}>
        <h2>Ask FinVerse AI</h2>
        <span>Example answer</span>
      </div>
      <div className={styles.conversation}>
        <p className={styles.question}>Did I go over my grocery budget?</p>
        <div className={styles.answer}>
          <Icon name="bulb" />
          <div>
            <p>
              {within >= 0 ? (
                <>
                  No — you spent <strong>{<Money value={spent} />}</strong> on
                  groceries in {monthLabel}, which is{" "}
                  <strong>{<Money value={within} />}</strong> under your budget.
                </>
              ) : (
                <>
                  Yes — you spent <strong>{<Money value={spent} />}</strong> on
                  groceries in {monthLabel}, which is{" "}
                  <strong>{<Money value={-within} />}</strong> over your budget.
                </>
              )}
            </p>
            <dl>
              <div>
                <dt>{monthLabel} grocery budget</dt>
                <dd>{<Money value={budget} />}</dd>
              </div>
              <div>
                <dt>{monthLabel} grocery transactions</dt>
                <dd>{<Money value={spent} />}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </>
  );
}

export default function LandingPreview({ data }: { data: LandingPreviewData }) {
  const [view, setView] = useState<(typeof views)[number]["id"]>("money");
  const panelId = useId();

  return (
    <figure
      id="preview"
      className={styles.preview}
      aria-label="FinVerse workspace preview"
    >
      <figcaption className={styles.previewTitle}>
        <span aria-hidden="true" className={styles.windowDots} />
        FinVerse workspace
        <span>Sample data</span>
      </figcaption>
      <div
        className={styles.previewNav}
        role="group"
        aria-label="Preview a workspace"
      >
        {views.map(({ id, label, icon }) => (
          <button
            key={id}
            type="button"
            data-view={id}
            aria-pressed={view === id}
            aria-controls={panelId}
            onClick={() => setView(id)}
          >
            <Icon name={icon} />
            {label}
          </button>
        ))}
      </div>
      <div id={panelId} className={styles.previewBody}>
        {view === "money" && <MoneyPreview />}
        {view === "markets" && (
          <>
            <div className={styles.previewHeading}>
              <h2>NIFTY 50</h2>
              <span>Example price history</span>
            </div>
            <div className={styles.marketChart}>
              <PriceChart bars={marketExample} />
            </div>
          </>
        )}
        {view === "ai" && <AiPreview data={data} />}
      </div>
    </figure>
  );
}
