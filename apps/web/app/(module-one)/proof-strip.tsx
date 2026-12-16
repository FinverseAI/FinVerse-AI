import { Money } from "../../lib/money";
// Server component: the formatter comes from the pure `.ts` module —
// `lib/money` is a client component since Money reads the Settings
// "Money format" preference, and a server file cannot import a plain
// function out of a client module.
import { formatINR } from "../../lib/money-format";
import {
  guestAuthPreview,
  guestBills,
  guestMarketHistory,
  guestPortfolioSummary,
  guestTransactions,
} from "../../lib/guest";
import {
  billsOnTime,
  formatDateLong,
  formatMonthYear,
  formatPercent1,
  formatSignedPercent1,
  indexRangeReturn,
  monthSavings,
  portfolioXirr,
  todayIso,
  type BillRow,
} from "../../lib/proof-stats";
import styles from "./landing.module.css";

/**
 * Proof strip (Phase 2, plan v1.0 §5): Forest & Volt presentation —
 * large dated serif stats computed from the demo fixtures, each with
 * its date and source, plus a collapsible full report. The
 * derivations in lib/proof-stats.ts are untouched: only the
 * presentation changed. A stat with no data renders
 * "Not enough data yet", never a made-up number.
 */

const NOT_ENOUGH_DATA = "Not enough data yet";

function billStatusLabel(status: BillRow["status"]): string {
  switch (status) {
    case "paid-on-time":
      return "Paid on time";
    case "paid-late":
      return "Paid late";
    case "overdue":
      return "Overdue, unpaid";
    case "due":
      return "Due";
  }
}

/** Honest-stats row under the hero: net worth / invested / cash / XIRR. */
export function HeroStats() {
  const preview = guestAuthPreview();
  const summary = guestPortfolioSummary();
  const asOf = todayIso();
  const xirr = portfolioXirr(summary.holdings, asOf);
  const figures: { label: string; value: string }[] = [
    {
      label: "Net worth",
      value:
        preview.netWorth === null
          ? NOT_ENOUGH_DATA
          : formatINR(preview.netWorth),
    },
    { label: "Invested", value: formatINR(preview.invested) },
    { label: "Cash", value: formatINR(preview.cash) },
    {
      label: "XIRR",
      value: xirr === null ? NOT_ENOUGH_DATA : formatPercent1(xirr.rate),
    },
  ];
  return (
    <>
      <dl className={styles.heroStats} aria-label="Demo figures at a glance">
        {figures.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.heroStatsNote}>
        Sample demo figures — the same data the workspace preview shows.
      </p>
    </>
  );
}

export function ProofStrip() {
  const asOf = todayIso();
  // The month window comes from the same IST date as `asOf` — never
  // `new Date()`, whose local parts are UTC on the server and slip a
  // month behind the fixtures between 00:00–05:30 IST (§7 #9).
  const [asOfYear, asOfMonth] = asOf.split("-").map(Number);
  const summary = guestPortfolioSummary();
  const xirr = portfolioXirr(summary.holdings, asOf);
  const savings = monthSavings(guestTransactions(), asOfYear!, asOfMonth! - 1);
  const bills = billsOnTime(guestBills(), asOf);
  const nifty = xirr
    ? indexRangeReturn(
        guestMarketHistory("^NSEI", "5y").bars,
        xirr.firstBuyDate,
      )
    : null;
  const monthLabel = formatMonthYear(asOfYear!, asOfMonth! - 1);
  const asOfLabel = formatDateLong(asOf);

  return (
    <section
      id="proof"
      className={styles.proof}
      aria-labelledby="proof-heading"
    >
      <h2 id="proof-heading" className={styles.proofHeading}>
        Your money, <em className={styles.accent}>measured</em>
      </h2>
      <p className={styles.proofIntro}>
        Sample demo figures — the same data the workspace preview and the
        dashboard show. Every figure carries its date and its source; where the
        demo has no data, it says so instead of inventing a number.
      </p>
      <dl className={styles.proofGrid}>
        <div className="">
          <dt className={styles.proofLabel}>Portfolio XIRR</dt>
          <dd className={xirr === null ? styles.proofEmpty : styles.proofValue}>
            {xirr === null ? NOT_ENOUGH_DATA : formatPercent1(xirr.rate)}
          </dd>
          <dd className="fv-freshness mt-2">
            {xirr === null
              ? "No priced holdings yet, so no return can be measured."
              : `As of ${asOfLabel} · bought ${formatDateLong(xirr.firstBuyDate)} – ${asOfLabel} · Demo holdings`}
          </dd>
        </div>
        <div className="">
          <dt className={styles.proofLabel}>Savings rate</dt>
          <dd
            className={savings === null ? styles.proofEmpty : styles.proofValue}
          >
            {savings === null ? NOT_ENOUGH_DATA : formatPercent1(savings.rate)}
          </dd>
          <dd className="fv-freshness mt-2">
            {savings === null
              ? `${monthLabel} has no recorded income yet.`
              : `${monthLabel} · ${formatINR(savings.saved)} saved of ${formatINR(savings.income)} income · Demo transactions`}
          </dd>
        </div>
        <div className="">
          <dt className={styles.proofLabel}>Bills paid on time</dt>
          <dd
            className={bills.due === 0 ? styles.proofEmpty : styles.proofValue}
          >
            {bills.due === 0
              ? NOT_ENOUGH_DATA
              : `${bills.paidOnTime} of ${bills.due}`}
          </dd>
          <dd className="fv-freshness mt-2">
            {`As of ${asOfLabel} · bills due so far · Demo bills`}
          </dd>
        </div>
        <div className="">
          <dt className={styles.proofLabel}>Portfolio vs NIFTY 50</dt>
          <dd className={styles.proofValue}>
            {formatSignedPercent1(summary.totals.totalGainLossPercent / 100)}
          </dd>
          <dd className="fv-freshness mt-2">
            {xirr === null || nifty === null
              ? `Since the first purchase · NIFTY 50: ${NOT_ENOUGH_DATA.toLowerCase()} · Demo history`
              : `Since ${formatDateLong(xirr.firstBuyDate)} · NIFTY 50 ${formatSignedPercent1(nifty.returnPercent)} over the same dates · Demo history`}
          </dd>
        </div>
      </dl>

      <details className={styles.report}>
        <summary>Read the full report</summary>
        <h3>Holdings</h3>
        {/* Fix 4 — at 390px this five-column table is 401px wide in a
            350px container, so the Gain / loss column was cut off at the
            viewport edge with no way to reach it. Let it scroll
            sideways like the dashboard tables do. */}
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-fv-muted">
                <th scope="col" className="py-1 pr-2 font-medium">
                  Holding
                </th>
                <th scope="col" className="py-1 pr-2 font-medium">
                  Bought
                </th>
                <th scope="col" className="py-1 pr-2 text-right font-medium">
                  Invested
                </th>
                <th scope="col" className="py-1 pr-2 text-right font-medium">
                  Current value
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  Gain / loss
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.holdings.map((holding) => (
                <tr
                  key={holding.symbol}
                  className="border-t border-fv-hairline"
                >
                  <td className="py-1.5 pr-2 font-medium">{holding.symbol}</td>
                  <td className="py-1.5 pr-2 tabular-nums">
                    {formatDateLong(holding.buyDate)}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {<Money value={holding.investedValue} />}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {holding.currentValue === null ? (
                      "—"
                    ) : (
                      <Money value={holding.currentValue} />
                    )}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {holding.gainLoss === null
                      ? "—"
                      : formatINR(holding.gainLoss)}
                  </td>
                </tr>
              ))}
              <tr className="border-t border-fv-hairline font-medium">
                <td className="py-1.5 pr-2" colSpan={2}>
                  Total
                </td>
                <td className="py-1.5 pr-2 text-right tabular-nums">
                  {<Money value={summary.totals.totalInvested} />}
                </td>
                <td className="py-1.5 pr-2 text-right tabular-nums">
                  {<Money value={summary.totals.totalValue} />}
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {formatINR(summary.totals.totalGainLoss)} (
                  {formatSignedPercent1(
                    summary.totals.totalGainLossPercent / 100,
                  )}
                  )
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3>{monthLabel} cash flow</h3>
        {savings === null ? (
          <p className="mt-2 text-sm text-fv-muted">{NOT_ENOUGH_DATA}</p>
        ) : (
          <dl className="mt-2 grid gap-1 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-fv-muted">Income</dt>
              <dd className="tabular-nums">
                {<Money value={savings.income} />}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-fv-muted">Expenses</dt>
              <dd className="tabular-nums">
                {<Money value={savings.expenses} />}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-fv-muted">Saved</dt>
              <dd className="tabular-nums">
                {<Money value={savings.saved} />}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-fv-muted">Savings rate</dt>
              <dd className="tabular-nums">{formatPercent1(savings.rate)}</dd>
            </div>
          </dl>
        )}

        <h3>Bills</h3>
        <table className="mt-2 w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-fv-muted">
              <th scope="col" className="py-1 pr-2 font-medium">
                Bill
              </th>
              <th scope="col" className="py-1 pr-2 font-medium">
                Due
              </th>
              <th scope="col" className="py-1 pr-2 text-right font-medium">
                Amount
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {bills.rows.map((bill) => (
              <tr key={bill.name} className="border-t border-fv-hairline">
                <td className="py-1.5 pr-2 font-medium">{bill.name}</td>
                <td className="py-1.5 pr-2 tabular-nums">
                  {formatDateLong(bill.dueDate)}
                </td>
                <td className="py-1.5 pr-2 text-right tabular-nums">
                  {<Money value={bill.amount} />}
                </td>
                <td className="py-1.5 text-right">
                  {billStatusLabel(bill.status)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <h3>Benchmark</h3>
        {nifty === null ? (
          <p className="mt-2 text-sm text-fv-muted">{NOT_ENOUGH_DATA}</p>
        ) : (
          <dl className="mt-2 grid gap-1 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-fv-muted">
                NIFTY 50 · {formatDateLong(nifty.startDate)}
              </dt>
              <dd className="tabular-nums">{formatINR(nifty.startClose)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-fv-muted">
                NIFTY 50 · {formatDateLong(nifty.endDate)}
              </dt>
              <dd className="tabular-nums">{formatINR(nifty.endClose)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-fv-muted">NIFTY 50 change</dt>
              <dd className="tabular-nums">
                {formatSignedPercent1(nifty.returnPercent)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-fv-muted">Portfolio change</dt>
              <dd className="tabular-nums">
                {formatSignedPercent1(
                  summary.totals.totalGainLossPercent / 100,
                )}
              </dd>
            </div>
          </dl>
        )}
        <p className="fv-freshness mt-4">
          All figures come from the FinVerse demo data set — the same fixtures
          the workspace preview and dashboard render. Live prices elsewhere on
          this page come from Yahoo Finance, delayed 15 minutes.
        </p>
      </details>
    </section>
  );
}
