"use client";

/**
 * Phase 3 — live dashboard widgets (Poulo "Selected Work"): three
 * working micro-widgets, each placed in the numbered section it
 * belongs to (dashboard reorganisation, 1 Dec 2026) — the UPI receipt
 * with §02 Bills due, the budget gauge with §03 Goals, the net-flow
 * candles with §06 Cash flow history. Each has its own Replay control
 * that re-runs its entrance. Every figure derives from the month's
 * real transactions and budgets — nothing invented. Each widget hides
 * while its data is loading (the old strip hid as a whole; the gate
 * is now per widget, same behaviour).
 */
import { useMemo, useState } from "react";
import { money, type Budget, type Transaction } from "./data";
import { monthlyBalanceHistory } from "./spending-data";
import { LiquidGauge } from "../../../components/fv-money";
import { ChartTable } from "../../../components/chart-table";

function WidgetShell({
  title,
  replayKey,
  onReplay,
  children,
}: {
  title: string;
  replayKey: number;
  onReplay: () => void;
  children: React.ReactNode;
}) {
  return (
    <article
      key={replayKey}
      className="fv-motion-reveal p-5 text-fv-ink"
      aria-label={title}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
          {title}
        </h3>
        <button
          type="button"
          onClick={onReplay}
          className="rounded-full border border-fv-hairline px-2.5 py-1 text-sm font-semibold text-fv-muted transition-colors hover:text-fv-ink"
        >
          ↻ Replay
        </button>
      </div>
      <div className="mt-2">{children}</div>
    </article>
  );
}

function UpiReceipt({ transaction }: { transaction: Transaction | null }) {
  const [torn, setTorn] = useState(false);
  if (!transaction) {
    return (
      <p className="text-sm text-fv-muted">
        No transactions yet — the latest one prints here as a receipt.
      </p>
    );
  }
  if (torn) {
    return (
      <div>
        <p className="border-t-2 border-dashed border-fv-hairline pt-3 text-sm text-fv-muted">
          Receipt torn off — the transaction stays in your records.
        </p>
        <button
          type="button"
          onClick={() => setTorn(false)}
          className="mt-3 rounded-full border border-fv-hairline px-3 py-1.5 text-sm font-semibold"
        >
          Put it back
        </button>
      </div>
    );
  }
  return (
    <div>
      {/* Editorial bands (2 Dec 2026): the receipt slip flattens
          onto the band like every other card — its mono rows and
          dashed amount rule carry the receipt look, not the box. */}
      <div className="p-4 font-mono text-sm leading-6">
        <p className="text-center font-bold tracking-[0.2em]">FINVERSE · UPI</p>
        <p className="mt-2 flex justify-between gap-2">
          <span className="text-fv-muted">Merchant</span>
          <span className="truncate font-semibold">{transaction.name}</span>
        </p>
        <p className="flex justify-between gap-2">
          <span className="text-fv-muted">Category</span>
          <span>{transaction.category}</span>
        </p>
        <p className="flex justify-between gap-2">
          <span className="text-fv-muted">Date</span>
          <span>{transaction.date}</span>
        </p>
        <p className="flex justify-between gap-2 border-t border-dashed border-fv-hairline pt-2 text-sm font-bold">
          <span>Amount</span>
          <span>
            {transaction.amount < 0 ? "−" : "+"}
            {money(Math.abs(transaction.amount))}
          </span>
        </p>
        <p className="mt-1 truncate text-fv-muted">
          Ref {transaction.id} ·{" "}
          {transaction.amount < 0 ? "Money out" : "Money in"}
        </p>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-full border border-fv-hairline px-3 py-1.5 text-sm font-semibold"
        >
          Print receipt
        </button>
        <button
          type="button"
          onClick={() => setTorn(true)}
          className="rounded-full border border-fv-hairline px-3 py-1.5 text-sm font-semibold"
        >
          Tear off
        </button>
      </div>
    </div>
  );
}

function BudgetGauge({ budgets }: { budgets: Budget[] }) {
  const limit = budgets.reduce((sum, budget) => sum + budget.limit, 0);
  const spent = budgets.reduce((sum, budget) => sum + budget.spent, 0);
  const percent = limit > 0 ? (spent / limit) * 100 : 0;
  return (
    <div className="flex items-center gap-4">
      <LiquidGauge percent={percent} label="Monthly budget used" />
      <div>
        <p className="font-fv-serif text-2xl leading-none tabular-nums">
          {money(spent)}
        </p>
        <p className="mt-1.5 text-sm leading-5 text-fv-muted">
          of {money(limit)} budgeted this month
          <br />
          {limit > 0
            ? percent > 100
              ? "Over budget — see which category tipped over."
              : `${Math.floor(percent)}% of the month's budget used.`
            : "No budgets set yet."}
        </p>
      </div>
    </div>
  );
}

function Candlestick({ transactions }: { transactions: Transaction[] }) {
  const history = useMemo(
    () => monthlyBalanceHistory(transactions),
    [transactions],
  );
  const recent = history.slice(-6);
  if (recent.length < 2) {
    return (
      <p className="text-sm text-fv-muted">
        Not enough data yet — the portfolio candles appear once two months of
        net flow are recorded.
      </p>
    );
  }
  const candles = recent.slice(1).map((point, index) => {
    const open = recent[index]!.net;
    const close = point.net;
    return {
      month: point.month,
      open,
      close,
      high: Math.max(open, close),
      low: Math.min(open, close),
    };
  });
  const forecast =
    candles.reduce((sum, candle) => sum + candle.close, 0) / candles.length;
  const all = [
    ...candles.flatMap((candle) => [candle.high, candle.low]),
    forecast,
  ];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const range = max - min || 1;
  const width = 320;
  const height = 140;
  const y = (value: number) => 12 + ((max - value) / range) * (height - 24);
  const slot = width / (candles.length + 1);
  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label={`Monthly net flow candles for the last ${candles.length} months, with a dashed forecast line at ${money(forecast)}`}
      >
        <path
          d={`M${slot / 2} ${y(forecast)} H${width - slot / 2}`}
          stroke="var(--color-fv-loss)"
          strokeWidth="1.5"
          strokeDasharray="5 4"
          fill="none"
        />
        {candles.map((candle, index) => {
          const cx = slot * (index + 0.5) + slot / 2;
          const up = candle.close >= candle.open;
          const top = y(Math.max(candle.open, candle.close));
          const bottom = y(Math.min(candle.open, candle.close));
          return (
            <g key={candle.month}>
              <line
                x1={cx}
                x2={cx}
                y1={y(candle.high)}
                y2={y(candle.low)}
                stroke="var(--color-fv-ink)"
                strokeWidth="1.5"
              />
              <rect
                x={cx - 9}
                y={top}
                width={18}
                height={Math.max(3, bottom - top)}
                fill={up ? "var(--color-fv-ink)" : "var(--color-fv-loss)"}
              />
              <text
                x={cx}
                y={height - 2}
                textAnchor="middle"
                fontSize="11"
                fill="var(--color-fv-muted)"
              >
                {candle.month.slice(5)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-sm leading-5 text-fv-muted">
        Black candles: recorded monthly net flow. Red dashed: forecast — the
        recent monthly average ({money(forecast)}), not a prediction.
      </p>
      <ChartTable
        label="Monthly net flow"
        columns={["Month", "Previous month", "This month"]}
        rows={candles.map((candle) => [
          candle.month,
          money(candle.open),
          money(candle.close),
        ])}
      />
    </div>
  );
}

/** The latest transaction, printable, tearable — lives in §02 Bills due. */
export function UpiReceiptWidget({
  transactions,
  month,
  loading,
}: {
  transactions: Transaction[];
  month: string;
  loading: boolean;
}) {
  const [replay, setReplay] = useState(0);
  const latest = useMemo(() => {
    const inMonth = transactions.filter((item) =>
      item.date.startsWith(`${month}-`),
    );
    const pool = inMonth.length > 0 ? inMonth : transactions;
    return [...pool].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
  }, [transactions, month]);
  if (loading) return null;
  return (
    <WidgetShell
      title="Latest transaction · UPI receipt"
      replayKey={replay}
      onReplay={() => setReplay((value) => value + 1)}
    >
      <UpiReceipt transaction={latest} />
    </WidgetShell>
  );
}

/** A liquid gauge of the month's budget used — lives in §03 Goals. */
export function BudgetGaugeWidget({
  budgets,
  loading,
}: {
  budgets: Budget[];
  loading: boolean;
}) {
  const [replay, setReplay] = useState(0);
  if (loading) return null;
  return (
    <WidgetShell
      title="Monthly budget"
      replayKey={replay}
      onReplay={() => setReplay((value) => value + 1)}
    >
      <BudgetGauge budgets={budgets} />
    </WidgetShell>
  );
}

/**
 * One candle per recent month (open = the previous month's net flow,
 * close = this month's), with a red dashed forecast line at the
 * recent average — lives in §06 Cash flow history.
 */
export function NetFlowWidget({
  transactions,
  loading,
}: {
  transactions: Transaction[];
  loading: boolean;
}) {
  const [replay, setReplay] = useState(0);
  if (loading) return null;
  return (
    <WidgetShell
      title="Portfolio · net flow"
      replayKey={replay}
      onReplay={() => setReplay((value) => value + 1)}
    >
      <Candlestick transactions={transactions} />
    </WidgetShell>
  );
}
