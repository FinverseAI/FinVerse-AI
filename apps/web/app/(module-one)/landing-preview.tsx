"use client";

/**
 * Phase 2 — workspace preview. Every figure comes from the guest
 * fixtures via props from the server landing page — the same
 * transactions, holdings and budget split the dashboard renders.
 * The old preview hardcoded its own Jan–Jun income series and a
 * grocery example (₹7,450 spent vs a ₹6,500 budget) that disagreed
 * with both; the AI example now uses the real current-month grocery
 * total against the real grocery budget (15% of ₹85,000).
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
        Watch your month add up, live.
      </h2>
      <p className={styles.sectionSub}>
        One card, your whole month: what came in, what went out, what you own —
        and an AI that answers from your own numbers, not a generic script.
      </p>
      <ul className={styles.previewPoints}>
        <li>
          <Icon name="wallet" />
          <div>
            <strong>Monthly cash flow</strong>
            <span>
              Income, expenses and net saved, side by side for the last two
              months — the bars keep the month in motion.
            </span>
          </div>
        </li>
        <li>
          <Icon name="chart" />
          <div>
            <strong>Holdings at a glance</strong>
            <span>
              The stocks you own, with quantities and values, right under the
              cash flow.
            </span>
          </div>
        </li>
        <li>
          <Icon name="bulb" />
          <div>
            <strong>AI answers on your numbers</strong>
            <span>
              Ask about your own budget and get an answer worked out from your
              spending.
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

function MoneyPreview({ data }: { data: LandingPreviewData }) {
  const chartScale = Math.max(...data.months.map(({ income }) => income), 1);
  return (
    <>
      <div className={styles.previewHeading}>
        <h2>Monthly cash flow</h2>
        <span>
          {data.monthLabel} ·{" "}
          <span className={styles.liveBadge}>
            <i className={styles.liveDot} aria-hidden="true" />
            Live
          </span>
        </span>
      </div>
      <dl className={styles.totals}>
        <div>
          <dt>Income</dt>
          <dd>{<Money value={data.income} />}</dd>
        </div>
        <div>
          <dt>Expenses</dt>
          <dd>{<Money value={data.expenses} />}</dd>
        </div>
        <div>
          <dt>Net saved</dt>
          <dd>{<Money value={data.income - data.expenses} />}</dd>
        </div>
      </dl>
      <div className={styles.barsWrap}>
        <ul
          className={`${styles.bars} ${styles.barsLive}`}
          aria-label="Monthly income and expenses from the demo data"
        >
          {data.months.map(({ month, income, expenses }) => (
            <li
              key={month}
              aria-label={`${month}, income ${formatINR(income)}, expenses ${formatINR(expenses)}`}
              title={`${month} • ${formatINR(income)} income / ${formatINR(expenses)} expenses`}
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
      <table className="mt-4 w-full text-left text-sm">
        <caption className="sr-only">
          Sample holdings from the guest demo
        </caption>
        <thead>
          <tr className="text-xs text-dash-muted">
            <th scope="col" className="py-1 pr-2 font-medium">
              Holding
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-medium">
              Qty
            </th>
            <th scope="col" className="py-1 text-right font-medium">
              Value
            </th>
          </tr>
        </thead>
        <tbody>
          {data.holdings.map((holding) => (
            <tr key={holding.symbol} className="border-t border-dash-border">
              <td className="py-1.5 pr-2 font-medium">{holding.symbol}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">
                {holding.qty}
              </td>
              <td className="py-1.5 text-right tabular-nums">
                {<Money value={holding.value} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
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
        {view === "money" && <MoneyPreview data={data} />}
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
