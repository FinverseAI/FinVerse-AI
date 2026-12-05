"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { HoldingsSection } from "./holdings";
import { HealthScoreSection } from "./portfolio-health";
import { SimulatorSection } from "./portfolio-simulator";
import type {
  CurrencyTotals,
  HistoryResponse,
  PortfolioSummary,
  ValuedHolding,
} from "../../../lib/market";
import {
  concentrationDeduction,
  earliestBuyDate,
  formatFetchedAt,
  formatMoney,
  formatPercent,
  portfolioCashFlows,
  todayIst,
  totalsByCurrency,
} from "../../../lib/market";
import { Money, formatINR } from "../../../lib/money";
import { CountUp } from "../../../components/fv-money";
import { cagrFromDates, xirr } from "../../../lib/portfolio";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";
import { PanelHeading, ProgressBar } from "../../(module-one)/dashboard/ui";

/** Allocation palette — Forest & Volt tokens only: volt, sage, ink
 * and gain, with two ink tints for the 5th/6th segments. No new
 * colours; the donut, constellation and benchmark line share it. */
const allocationColors = [
  "var(--color-fv-volt)",
  "var(--color-fv-sage)",
  "var(--color-fv-ink)",
  "var(--color-fv-gain)",
  "color-mix(in srgb, var(--color-fv-ink) 55%, transparent)",
  "color-mix(in srgb, var(--color-fv-ink) 30%, transparent)",
];

function GainText({
  value,
  percent,
  currency = "INR",
}: {
  value: number;
  percent: number;
  currency?: string;
}) {
  const up = value >= 0;
  return (
    <span className={up ? "market-positive" : "market-negative"}>
      {up ? "+" : "−"}
      {formatMoney(Math.abs(value), currency)} ({formatPercent(percent)})
    </span>
  );
}

function CurrencyAmounts({
  groups,
  pick,
}: {
  groups: CurrencyTotals[];
  pick: "totalValue" | "totalInvested";
}) {
  return (
    <>
      {groups.map((group) => (
        <span key={group.currency} className="block">
          <CountUp
            value={group[pick]}
            format={(current) => formatMoney(current, group.currency)}
            from={0}
          />
        </span>
      ))}
    </>
  );
}

type Timeframe = "1M" | "3M" | "1Y" | "All";
const TIMEFRAME_RANGE: Record<Timeframe, string> = {
  "1M": "1mo",
  "3M": "3mo",
  "1Y": "1y",
  All: "5y",
};

/**
 * Portfolio value vs NIFTY 50 on the same axis, both normalised to 100
 * at the start of the range. Portfolio value per day is the sum of
 * qty × close over the holdings that traded that day.
 */
function BenchmarkChart({
  holdings,
  timeframe,
}: {
  holdings: ValuedHolding[];
  timeframe: Timeframe;
}) {
  const [series, setSeries] = useState<{
    dates: string[];
    portfolio: (number | null)[];
    nifty: (number | null)[];
  } | null>(null);
  const [error, setError] = useState("");
  const priced = useMemo(
    () => holdings.filter((h) => h.priced && h.currentValue !== null),
    [holdings],
  );
  useEffect(() => {
    if (priced.length === 0) return;
    let active = true;
    const range = TIMEFRAME_RANGE[timeframe];
    Promise.allSettled([
      ...priced.map((h) =>
        activityRequest<HistoryResponse>(
          `/api/market/history/${encodeURIComponent(h.symbol)}?range=${range}`,
        ),
      ),
      activityRequest<HistoryResponse>(
        `/api/market/history/%5ENSEI?range=${range}`,
      ),
    ])
      .then((settled) => {
        if (!active) return;
        const holdingHistories = settled.slice(0, -1);
        const nifty = settled[settled.length - 1];
        if (
          !nifty ||
          nifty.status !== "fulfilled" ||
          nifty.value.bars.length < 2
        ) {
          setError("NIFTY history is unavailable for the benchmark line.");
          return;
        }
        const niftyByDate = new Map(
          nifty.value.bars.map((bar) => [bar.date, bar.close]),
        );
        const dates = nifty.value.bars.map((bar) => bar.date);
        const portfolio = dates.map((date) => {
          let total = 0;
          let any = false;
          holdingHistories.forEach((result, i) => {
            if (result.status !== "fulfilled") return;
            const bar = result.value.bars.find((b) => b.date === date);
            if (!bar) return;
            total += priced[i]!.quantity * bar.close;
            any = true;
          });
          return any ? total : null;
        });
        const niftySeries = dates.map((date) => niftyByDate.get(date) ?? null);
        const normalise = (values: (number | null)[]) => {
          const first = values.find((v) => v !== null && v > 0);
          if (first === undefined || first === null) return values;
          return values.map((v) => (v === null ? null : (v / first) * 100));
        };
        setSeries({
          dates,
          portfolio: normalise(portfolio),
          nifty: normalise(niftySeries),
        });
        setError("");
      })
      .catch((caught: unknown) => {
        if (active) setError(activityError(caught));
      });
    return () => {
      active = false;
    };
  }, [priced, timeframe]);
  if (priced.length === 0) {
    return (
      <p className="desk-muted">
        Add a holding with a live price to compare against NIFTY 50.
      </p>
    );
  }
  if (error)
    return (
      <p role="alert" className="desk-muted">
        {error}
      </p>
    );
  if (!series) {
    return (
      <p role="status" className="desk-muted">
        Loading benchmark comparison…
      </p>
    );
  }
  const width = 720;
  const height = 260;
  const all = [...series.portfolio, ...series.nifty].filter(
    (v): v is number => v !== null,
  );
  if (all.length < 2) {
    return <p className="desk-muted">Not enough history to compare yet.</p>;
  }
  const min = Math.min(...all);
  const max = Math.max(...all);
  const xFor = (i: number) =>
    48 + (i / (series.dates.length - 1)) * (width - 64);
  const yFor = (v: number) =>
    16 + (1 - (v - min) / (max - min || 1)) * (height - 48);
  const path = (values: (number | null)[]) => {
    let d = "";
    let pen = false;
    values.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      d += pen ? ` L${xFor(i)},${yFor(v)}` : ` M${xFor(i)},${yFor(v)}`;
      pen = true;
    });
    return d;
  };
  const lastPortfolio = [...series.portfolio].reverse().find((v) => v !== null);
  const lastNifty = [...series.nifty].reverse().find((v) => v !== null);
  // Fix 10 (1 Dec 2026): each line is coloured by its own outcome —
  // the standard finance-app convention. A line ending below its
  // start (100) is red; a line at/above 100 keeps its normal colour.
  // In the 1Y view NIFTY ends ~98 (red) while the portfolio ends
  // ~104 (volt). The legend dashes match the lines. The red is the
  // theme-aware loss token (--color-dash-red: #a13a45 on cream,
  // #f2a0a7 on dark), so it reads on the panel in both themes.
  const niftyLoss = lastNifty !== undefined && lastNifty < 100;
  const portfolioLoss = lastPortfolio !== undefined && lastPortfolio < 100;
  const niftyStroke = niftyLoss
    ? "var(--color-dash-red)"
    : "var(--color-fv-muted)";
  const portfolioStroke = portfolioLoss
    ? "var(--color-dash-red)"
    : "var(--color-fv-volt)";
  return (
    <figure>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label={`Portfolio vs NIFTY 50, normalised to 100. Portfolio ends at ${lastPortfolio?.toFixed(1) ?? "–"}, NIFTY at ${lastNifty?.toFixed(1) ?? "–"}.`}
      >
        {[0, 1, 2].map((step) => {
          const v = min + ((max - min) * step) / 2;
          return (
            <g key={step}>
              <line
                x1={48}
                x2={width - 16}
                y1={yFor(v)}
                y2={yFor(v)}
                stroke="var(--color-dash-border)"
              />
              <text
                x={44}
                y={yFor(v) + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--color-dash-muted)"
              >
                {v.toFixed(0)}
              </text>
            </g>
          );
        })}
        <path
          d={path(series.nifty)}
          fill="none"
          stroke={niftyStroke}
          strokeWidth="2"
        />
        <path
          d={path(series.portfolio)}
          fill="none"
          stroke={portfolioStroke}
          strokeWidth="2.5"
        />
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-dash-muted">
        <span className="flex items-center gap-1.5">
          <span
            className={`inline-block h-0.5 w-4 ${portfolioLoss ? "bg-dash-red" : "bg-dash-accent"}`}
          />{" "}
          Your portfolio
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className={`inline-block h-0.5 w-4 ${niftyLoss ? "bg-dash-red" : "bg-dash-muted"}`}
          />{" "}
          NIFTY 50
        </span>
        <span>Both start at 100. Past performance is not a prediction.</span>
      </figcaption>
    </figure>
  );
}

/**
 * Allocation donut: one segment per priced holding, plus a Cash segment
 * (Phase 1, #4) when cash & savings from the profile are part of the
 * allocation total — holdings + cash = 100% of the stated total. The
 * cash row has no stock page, so it renders as plain text, not a link.
 */
function Donut({
  holdings,
  totalValue,
  cash,
}: {
  holdings: ValuedHolding[];
  totalValue: number;
  cash: number | null;
}) {
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  // Segments with their dash offsets, precomputed without mutation.
  const segments = useMemo(() => {
    const priced = holdings.filter(
      (h) => h.priced && h.currentValue !== null && totalValue > 0,
    );
    const entries: {
      key: string;
      label: string;
      symbol: string | null;
      weight: number;
      color: string;
    }[] = priced.map((holding, i) => ({
      key: holding.id,
      label: holding.symbol,
      symbol: holding.symbol,
      weight: (holding.currentValue ?? 0) / totalValue,
      color:
        allocationColors[i % allocationColors.length] ??
        "var(--color-dash-accent)",
    }));
    if (cash !== null && cash > 0 && totalValue > 0) {
      entries.push({
        key: "cash",
        label: "Cash",
        symbol: null,
        weight: cash / totalValue,
        color:
          allocationColors[entries.length % allocationColors.length] ??
          "var(--color-dash-accent)",
      });
    }
    return entries.reduce<
      {
        key: string;
        label: string;
        symbol: string | null;
        weight: number;
        length: number;
        offset: number;
        color: string;
      }[]
    >((acc, entry) => {
      const length = entry.weight * circumference;
      const previous = acc[acc.length - 1];
      const offset = previous ? previous.offset + previous.length : 0;
      return [...acc, { ...entry, length, offset }];
    }, []);
  }, [holdings, totalValue, cash, circumference]);
  if (segments.length === 0) {
    return <p className="desk-muted">Allocation needs a priced holding.</p>;
  }
  return (
    <div className="allocation-donut">
      <svg
        width="180"
        height="180"
        viewBox="0 0 180 180"
        role="img"
        aria-label={
          cash !== null && cash > 0
            ? "Allocation by holding and cash"
            : "Allocation by holding"
        }
      >
        <circle
          cx="90"
          cy="90"
          r={radius}
          fill="none"
          stroke="var(--color-dash-border)"
          strokeWidth="22"
        />
        {segments.map((segment) => (
          <circle
            key={segment.key}
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke={segment.color}
            strokeWidth="22"
            strokeDasharray={`${segment.length} ${circumference - segment.length}`}
            strokeDashoffset={-segment.offset}
            transform="rotate(-90 90 90)"
          >
            <title>
              {segment.label}: {(segment.weight * 100).toFixed(1)}%
            </title>
          </circle>
        ))}
      </svg>
      {/* Fix 4 — the legend must lay itself out: market.css (which owns
          .allocation-list) is imported only by the market shell, so on
          the dashboard this list rendered with no flex, no swatch and
          the label running straight into the percentage
          ("RELIANCE.NS10.67%"). These utilities give it the same
          layout everywhere; on the market page the market.css rules
          (higher specificity) still win, so that rendering is unchanged. */}
      <ul className="allocation-list m-0 flex min-w-[180px] flex-1 list-none flex-col gap-1 p-0 text-[0.9rem]">
        {segments.map((segment) => (
          <li
            key={segment.key}
            className="flex items-center justify-between gap-2"
          >
            <span className="flex min-w-0 items-center gap-2">
              <i
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-[2px]"
                style={{
                  backgroundColor: segment.color,
                }}
              />
              {segment.symbol !== null ? (
                <Link
                  href={`/market/stock/${encodeURIComponent(segment.symbol)}`}
                >
                  {segment.label}
                </Link>
              ) : (
                <span title="Cash & savings from your profile">
                  {segment.label}
                </span>
              )}
            </span>
            <strong className="shrink-0 font-medium tabular-nums">
              {formatPercent(segment.weight * 100, false)}
            </strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Constellation allocation (Phase 3): the same priced holdings as the
 * donut, as nodes joined by arcs and grouped by sector — the "am I
 * diversified?" view. Node size is the holding's share of priced
 * holdings value; nodes in one sector are joined by a hairline arc.
 * Selection is a state change only (no entrance animation); the
 * selected holding is teal, gain/loss text uses the semantic colours.
 * With no priced holdings this renders nothing — the donut above
 * already says "Allocation needs a priced holding."
 */
function ConstellationAllocation({
  holdings,
  totalValue,
  hideTitle = false,
}: {
  holdings: ValuedHolding[];
  totalValue: number;
  /** The card carries its own PanelHeading — skip the inner h4. */
  hideTitle?: boolean;
}) {
  const layout = useMemo(() => {
    const priced = holdings.filter(
      (h) => h.priced && h.currentValue !== null && totalValue > 0,
    );
    if (priced.length === 0) return null;
    const bySector = new Map<string, ValuedHolding[]>();
    for (const holding of priced) {
      const sector = holding.sector ?? "Unknown";
      const group = bySector.get(sector) ?? [];
      group.push(holding);
      bySector.set(sector, group);
    }
    const width = 720;
    const height = 300;
    const top = 56;
    const maxValue = Math.max(...priced.map((h) => h.currentValue ?? 0));
    // Deterministic layout: one column per sector, nodes stacked in
    // the column by value. Radii scale with the square root of value
    // so a 4x holding reads as 2x the diameter, not 4x.
    const groups = [...bySector.entries()].map(([sector, members], i) => {
      const sorted = [...members].sort(
        (a, b) => (b.currentValue ?? 0) - (a.currentValue ?? 0),
      );
      const x =
        bySector.size === 1
          ? width / 2
          : 90 + (i * (width - 180)) / (bySector.size - 1);
      const radii = sorted.map(
        (h) => 12 + 28 * Math.sqrt((h.currentValue ?? 0) / (maxValue || 1)),
      );
      const total =
        radii.reduce((sum, r) => sum + r * 2, 0) + (radii.length - 1) * 30;
      let y = top + (height - top - 16 - total) / 2;
      const nodes = sorted.map((holding, j) => {
        const r = radii[j] ?? 12;
        y += r;
        const node = {
          holding,
          x,
          y,
          r,
          weight: ((holding.currentValue ?? 0) / totalValue) * 100,
        };
        y += r + 30;
        return node;
      });
      return {
        sector,
        color:
          allocationColors[i % allocationColors.length] ??
          "var(--color-dash-accent)",
        x,
        nodes,
      };
    });
    const largest = priced.reduce((a, b) =>
      (b.currentValue ?? 0) > (a.currentValue ?? 0) ? b : a,
    );
    return { groups, largest };
  }, [holdings, totalValue]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (!layout) return null;
  const allNodes = layout.groups.flatMap((group) =>
    group.nodes.map((node) => ({ ...node, color: group.color })),
  );
  const selected =
    allNodes.find((node) => node.holding.id === selectedId) ??
    allNodes.find((node) => node.holding.id === layout.largest.id) ??
    null;
  return (
    <div className={hideTitle ? "mt-1" : "mt-6"}>
      {!hideTitle && (
        <h4 className="text-xs font-semibold tracking-wide text-dash-muted uppercase">
          Diversification at a glance
        </h4>
      )}
      <svg
        viewBox="0 0 720 300"
        className="mt-2 w-full"
        role="img"
        aria-label="Allocation constellation: holdings grouped by sector, node size is share of priced holdings value"
      >
        {layout.groups.map((group) => (
          <g key={group.sector}>
            <text
              x={group.x}
              y={28}
              textAnchor="middle"
              fontSize="12"
              fill="var(--color-dash-muted)"
            >
              {group.sector}
            </text>
            {group.nodes.length > 1 && (
              <polyline
                points={group.nodes
                  .map((node) => `${node.x},${node.y}`)
                  .join(" ")}
                fill="none"
                stroke="var(--color-dash-border)"
                strokeWidth="1"
              />
            )}
            {group.nodes.map((node) => {
              const isSelected = selected?.holding.id === node.holding.id;
              const label = `${node.holding.name ?? node.holding.symbol}: ${node.weight.toFixed(1)}% · ${formatMoney(node.holding.currentValue ?? 0, node.holding.currency ?? "INR")}`;
              return (
                <g
                  key={node.holding.id}
                  tabIndex={0}
                  role="button"
                  aria-label={label}
                  style={{ cursor: "pointer" }}
                  onClick={() => setSelectedId(node.holding.id)}
                  onFocus={() => setSelectedId(node.holding.id)}
                  onMouseEnter={() => setSelectedId(node.holding.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedId(node.holding.id);
                    }
                  }}
                >
                  <title>{label}</title>
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={node.r}
                    fill={group.color}
                    fillOpacity={isSelected ? 1 : 0.8}
                    stroke={
                      isSelected
                        ? "var(--color-fv-volt)"
                        : "var(--color-fv-hairline)"
                    }
                    strokeWidth={isSelected ? 2.5 : 1}
                  />
                  <text
                    x={node.x}
                    y={node.y + node.r + 15}
                    textAnchor="middle"
                    fontSize="11"
                    fill="var(--color-dash-text)"
                  >
                    {node.holding.symbol}
                  </text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      {selected && (
        <p className="mt-2 text-sm leading-6">
          <strong>{selected.holding.name ?? selected.holding.symbol}</strong> ·{" "}
          {selected.weight.toFixed(1)}% ·{" "}
          {formatMoney(
            selected.holding.currentValue ?? 0,
            selected.holding.currency ?? "INR",
          )}{" "}
          ·{" "}
          <GainText
            value={selected.holding.gainLoss ?? 0}
            percent={selected.holding.gainLossPercent ?? 0}
            currency={selected.holding.currency ?? "INR"}
          />
        </p>
      )}
      <p className="mt-1 text-xs leading-5 text-dash-muted">
        Node size is the holding&apos;s share of priced holdings value. Holdings
        in the same sector are joined — a spread across sectors is
        diversification. Select a node to see its share.
      </p>
    </div>
  );
}

type BillLite = {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
  paidTotal?: number;
};

/**
 * Cash and idle money. The cash figure and monthly expenses come from
 * the parent (PortfolioSection fetches the profile once and shares the
 * same values with the allocation donut), so the card and the donut
 * can never disagree about cash. `cash` is undefined while the
 * profile is still loading — the card then reads as "not set" until
 * the fetch lands, exactly as its initial state did.
 */
function CashCard({
  cash,
  monthlyExpenses,
}: {
  cash: number | null | undefined;
  monthlyExpenses: number | null;
}) {
  const [bills, setBills] = useState<BillLite[]>([]);
  useEffect(() => {
    let active = true;
    activityRequest<BillLite[]>("/api/bills")
      .then((data) => {
        if (active) setBills(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        // Cash cover degrades to "unknown" — the card says so.
      });
    return () => {
      active = false;
    };
  }, []);
  const today = todayIst();
  const todayCount = Math.floor(
    new Date(`${today}T00:00:00Z`).getTime() / 86400000,
  );
  const due7 = bills
    .filter((bill) => {
      const days =
        Math.floor(new Date(`${bill.dueDate}T00:00:00Z`).getTime() / 86400000) -
        todayCount;
      const due = bill.amount - (bill.paidTotal ?? 0);
      return due > 0 && days >= 0 && days <= 7;
    })
    .reduce((sum, bill) => sum + (bill.amount - (bill.paidTotal ?? 0)), 0);
  const covers = cash != null && cash >= due7;
  const threeMonths = monthlyExpenses !== null ? monthlyExpenses * 3 : null;
  const idle =
    cash != null && threeMonths !== null && cash > threeMonths
      ? cash - threeMonths
      : null;
  return (
    <article className="dash-panel">
      <PanelHeading icon="wallet" title="Cash and idle money" />
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between gap-2">
          <dt className="text-dash-muted">Cash &amp; savings (your profile)</dt>
          <dd className="font-mono">
            {cash == null ? (
              "Not set — add it in your profile"
            ) : (
              <Money value={cash} />
            )}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-dash-muted">Bills due in the next 7 days</dt>
          <dd className="font-mono">
            <Money value={due7} />
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-dash-muted">Cash covers those bills</dt>
          <dd>
            {cash == null
              ? "Unknown"
              : covers
                ? "Yes"
                : `No — short by ${formatINR(due7 - cash)}`}
          </dd>
        </div>
      </dl>
      {idle !== null && idle > 0 && (
        <p className="mt-4 text-sm leading-6">
          {<Money value={idle} />} sits above 3 months of expenses. Topping up
          your emergency fund improves your readiness score —{" "}
          <Link className="desk-link" href="/readiness">
            see what moves the score →
          </Link>
        </p>
      )}
    </article>
  );
}

function AnalyticsBlock({ summary }: { summary: PortfolioSummary }) {
  const a = summary.analytics;
  if (!a) {
    return (
      <article className="dash-panel">
        <PanelHeading icon="chart" title="Performance analytics" />
        <p className="mt-4 text-sm text-dash-muted">
          Analytics need at least one priced holding with a year of price
          history.
        </p>
      </article>
    );
  }
  const rows: { label: string; value: string; definition: string }[] = [
    {
      label: "1-month return",
      value: a.return1mo === null ? "–" : formatPercent(a.return1mo),
      definition: "Change in portfolio value over the last 30 days.",
    },
    {
      label: "3-month return",
      value: a.return3mo === null ? "–" : formatPercent(a.return3mo),
      definition: "Change in portfolio value over the last 90 days.",
    },
    {
      label: "1-year return",
      value: a.return1y === null ? "–" : formatPercent(a.return1y),
      definition: "Change in portfolio value over the last year.",
    },
    {
      label: "Volatility (annualised)",
      value:
        a.volatilityPercent === null
          ? "–"
          : formatPercent(a.volatilityPercent, false),
      definition:
        "How much daily returns moved around their average, scaled to a year. Higher means bumpier.",
    },
    {
      label: "Max drawdown",
      value:
        a.maxDrawdownPercent === null
          ? "–"
          : formatPercent(a.maxDrawdownPercent, false),
      definition:
        "The largest fall from a peak to the next trough in the last year.",
    },
    {
      label: "Best holding",
      value:
        a.bestHolding === null
          ? "–"
          : `${a.bestHolding} (${formatPercent(a.bestHoldingReturnPercent ?? 0)})`,
      definition: "The holding with the highest total gain.",
    },
    {
      label: "Worst holding",
      value:
        a.worstHolding === null
          ? "–"
          : `${a.worstHolding} (${formatPercent(a.worstHoldingReturnPercent ?? 0)})`,
      definition: "The holding with the lowest total gain.",
    },
    {
      label: "Win rate",
      value:
        a.winRatePercent === null
          ? "–"
          : formatPercent(a.winRatePercent, false),
      definition: "Share of priced holdings currently in profit.",
    },
  ];
  return (
    <article className="dash-panel">
      <PanelHeading icon="chart" title="Performance analytics" />
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-xs text-dash-muted">{row.label}</dt>
            <dd className="mt-1 font-mono text-lg">{row.value}</dd>
            <dd className="mt-0.5 text-xs leading-5 text-dash-muted">
              {row.definition}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs leading-5 text-dash-muted">
        Computed from the last year of daily closes ({a.pricedHoldings} priced
        holdings). Returns are time-weighted over the portfolio value series;
        they describe the past year, not the next one.
      </p>
    </article>
  );
}

export function PortfolioSection({
  summary,
  loading,
  error,
  onRetry,
  /**
   * Cash & savings in ₹ from the profile. When omitted, the section
   * fetches it from /api/profile itself and shares the one value with
   * both the allocation donut and the cash card. Tests pass it
   * directly — renderToString never runs the fetch effect.
   */
  cash,
  /** Item 6 (command palette deep-link): open the add-holding form on load. */
  initialShowAdd = false,
  /**
   * Phase 6: server-known guest session — the health score is a
   * signed-in feature; guests see its honest empty state, never a
   * demo grade. The simulator is client-side, so it still runs from
   * the guest fixture value.
   */
  isGuest = false,
}: {
  summary: PortfolioSummary | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
  cash?: number | null;
  initialShowAdd?: boolean;
  isGuest?: boolean;
}) {
  const [timeframe, setTimeframe] = useState<Timeframe>("1Y");
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  // Cash & savings from the profile (single fetch, shared by the
  // donut and the cash card). `undefined` = still loading, `null` =
  // the profile has no cash recorded.
  const [profileCash, setProfileCash] = useState<number | null | undefined>(
    undefined,
  );
  const [monthlyExpenses, setMonthlyExpenses] = useState<number | null>(null);
  useEffect(() => {
    if (cash !== undefined) return;
    let active = true;
    activityRequest<unknown>("/api/profile")
      .then((data) => {
        if (!active) return;
        const profile = (
          data as {
            profile?: {
              current_savings?: unknown;
              fixed_expenses?: unknown;
              variable_expenses?: unknown;
            };
          }
        )?.profile;
        const savings = Number(profile?.current_savings);
        setProfileCash(Number.isFinite(savings) ? savings : null);
        const fixed = Number(profile?.fixed_expenses);
        const variable = Number(profile?.variable_expenses);
        if (Number.isFinite(fixed) && Number.isFinite(variable))
          setMonthlyExpenses(fixed + variable);
      })
      .catch(() => {
        // Cash cover degrades to "unknown" — the card says so.
        if (active) setProfileCash(null);
      });
    return () => {
      active = false;
    };
  }, [cash]);
  const resolvedCash = cash !== undefined ? cash : profileCash;
  const returns = useMemo(() => {
    if (!summary || summary.holdings.length === 0) {
      return {
        xirrValue: null,
        cagrValue: null,
        priced: 0,
        total: 0,
        mixedCurrency: false,
      };
    }
    const priced = summary.holdings.filter((holding) => holding.priced);
    const mixedCurrency =
      new Set(priced.map((holding) => holding.currency ?? "INR")).size > 1;
    const today = todayIst();
    const flows = mixedCurrency
      ? []
      : portfolioCashFlows(summary.holdings, today);
    const start = earliestBuyDate(summary.holdings);
    return {
      xirrValue: !mixedCurrency && start && start < today ? xirr(flows) : null,
      cagrValue:
        !mixedCurrency && start !== null
          ? cagrFromDates(
              summary.totals.totalInvested,
              summary.totals.totalValue,
              start,
              today,
            )
          : null,
      priced: priced.length,
      total: summary.holdings.length,
      mixedCurrency,
    };
  }, [summary]);

  const currencyGroups = useMemo(
    () => (summary ? totalsByCurrency(summary.holdings) : []),
    [summary],
  );
  const mixedCurrency = currencyGroups.length > 1;
  const singleCurrency =
    currencyGroups.length === 1 ? currencyGroups[0]! : null;
  // Cash as an allocation row (Phase 1, #4): cash joins the donut
  // only when it can be added honestly — holdings in a single INR
  // currency, or no priced holdings at all (cash-only allocation).
  // INR cash is not a share of a mixed-currency sum, so mixed
  // holdings stay holdings-only and the existing warning stands.
  const pricedHoldingsCount = (summary?.holdings ?? []).filter(
    (h) => h.priced && h.currentValue !== null,
  ).length;
  const cashInAllocation =
    resolvedCash !== null &&
    resolvedCash !== undefined &&
    resolvedCash > 0 &&
    (singleCurrency?.currency === "INR" || pricedHoldingsCount === 0)
      ? resolvedCash
      : null;
  const allocationTotal =
    cashInAllocation !== null
      ? (singleCurrency?.totalValue ?? 0) + cashInAllocation
      : (summary?.totals.totalValue ?? 0);
  // Day P&L per currency, from the same per-currency groups as the
  // hero value: summing across currencies would mix USD and INR into
  // one meaningless figure. One entry per currency with priced
  // holdings; empty when nothing is priced.
  const dayGainByCurrency = useMemo(
    () =>
      currencyGroups.map((group) => ({
        currency: group.currency,
        value: (summary?.holdings ?? [])
          .filter((h) => (h.currency ?? "INR") === group.currency)
          .reduce((sum, h) => sum + (h.dayGainLoss ?? 0), 0),
        totalValue: group.totalValue,
        // True when at least one holding in this currency has a known
        // day move. Without it the sum is 0 by default and the hero
        // would claim "+₹0 (0.00%)" while every row honestly says "–"
        // (backend returns dayGainLoss null when the quote has no
        // previous close).
        known: (summary?.holdings ?? []).some(
          (h) =>
            (h.currency ?? "INR") === group.currency &&
            h.dayGainLoss !== null &&
            h.dayGainLoss !== undefined,
        ),
      })),
    [currencyGroups, summary],
  );
  const largest = useMemo(() => {
    if (!summary) return null;
    const priced = summary.holdings.filter(
      (h) => h.priced && h.currentValue !== null,
    );
    if (priced.length === 0) return null;
    const top = priced.reduce((a, b) =>
      (b.currentValue ?? 0) > (a.currentValue ?? 0) ? b : a,
    );
    // Weight against the same-currency total, never the cross-currency
    // `totals.totalValue` — a USD holding is not a share of an INR sum.
    const sameCurrencyTotal =
      currencyGroups.find((group) => group.currency === (top.currency ?? "INR"))
        ?.totalValue ?? 0;
    if (sameCurrencyTotal <= 0) return null;
    const weight = ((top.currentValue ?? 0) / sameCurrencyTotal) * 100;
    return { holding: top, weight };
  }, [summary, currencyGroups]);

  function exportStatement() {
    if (!summary) return;
    setExportBusy(true);
    setExportError("");
    try {
      const asOf = summary.asOf ? formatFetchedAt(summary.asOf) : todayIst();
      const lines = [
        `FinVerse portfolio statement — as of ${asOf}`,
        "Delayed quotes, not a contract note. Prices from Yahoo Finance.",
        "",
        "Stock,Qty,Avg price,LTP,Invested,Current value,Day P&L,Total P&L,Dividend yield",
        ...summary.holdings.map((h) =>
          [
            h.symbol,
            h.quantity,
            h.buyPrice,
            h.currentPrice ?? "",
            h.investedValue,
            h.currentValue ?? "",
            h.dayGainLoss ?? "",
            h.gainLoss ?? "",
            h.dividendYield === null || h.dividendYield === undefined
              ? ""
              : `${(h.dividendYield * 100).toFixed(2)}%`,
          ].join(","),
        ),
        "",
        // One totals row per currency, labelled with it — the summed
        // `totals` mix currencies and must never be exported as one
        // figure. An empty portfolio has no currency groups, so it
        // keeps the plain (zero) rows.
        ...(currencyGroups.length > 0
          ? currencyGroups.flatMap((group) => [
              `Total invested (${group.currency}),${group.totalInvested}`,
              `Total value (${group.currency}),${group.totalValue}`,
              `Total gain/loss (${group.currency}),${group.totalGainLoss}`,
            ])
          : [
              `Total invested,${summary.totals.totalInvested}`,
              `Total value,${summary.totals.totalValue}`,
              `Total gain/loss,${summary.totals.totalGainLoss}`,
            ]),
        // Groww Phase 3 (G13): the estimated annual dividend row —
        // only when the backend reports a figure, never a fabricated
        // zero. Labelled estimated; trailing yields, payouts not
        // guaranteed.
        ...(summary.totals.estimatedAnnualDividends != null
          ? [
              `Estimated annual dividends (est.),${summary.totals.estimatedAnnualDividends}`,
              ...(summary.totals.estimatedDividendYield != null
                ? [
                    `Estimated dividend yield (est.),${(summary.totals.estimatedDividendYield * 100).toFixed(2)}%`,
                  ]
                : []),
            ]
          : []),
      ];
      const blob = new Blob([lines.join("\n")], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `finverse-portfolio-${todayIst()}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError("Could not build the statement. Please try again.");
    } finally {
      setExportBusy(false);
    }
  }

  return (
    <section id="portfolio" aria-label="Portfolio" className="scroll-mt-24">
      <div className="desk-heading">
        <h3>Portfolio valuation</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="dash-small-button"
            onClick={exportStatement}
            disabled={!summary || exportBusy}
          >
            {exportBusy ? "Building…" : "Export statement (CSV)"}
          </button>
          <a className="dash-small-button" href="/market/optimizer">
            Open Optimizer →
          </a>
        </div>
      </div>
      {exportError && (
        <p role="alert" className="mt-2 text-sm text-dash-red">
          {exportError}
        </p>
      )}
      {loading ? (
        <div className="mt-4 space-y-4" aria-label="Loading portfolio">
          <p role="status" className="dash-panel">
            Loading portfolio…
          </p>
          <div className="skeleton-block h-64" />
        </div>
      ) : error ? (
        <div className="dash-panel mt-4">
          <p role="alert" className="text-sm text-dash-red">
            {error}
          </p>
          <button className="dash-small-button mt-4" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : !summary ? null : (
        <div className="mt-4 space-y-4">
          {(() => {
            const isEmpty = summary.holdings.length === 0;
            return (
              <>
                {mixedCurrency && (
                  <p role="note" className="dash-panel text-sm text-dash-muted">
                    Your holdings are in more than one currency, so totals are
                    shown per currency below. They are not combined into a
                    single figure, and XIRR needs holdings in one currency.{" "}
                    {summary.fxConversion?.available &&
                    summary.fxConversion.totalsInr !== null
                      ? `Converted total: ${formatMoney(summary.fxConversion.totalsInr.totalValue, "INR")} at ${Object.entries(
                          summary.fxConversion.rates,
                        )
                          .map(([code, rate]) => `${code} ₹${rate.toFixed(2)}`)
                          .join(", ")}.`
                      : summary.fxConversion && !summary.fxConversion.available
                        ? "FX rates unavailable — totals shown per currency."
                        : ""}
                  </p>
                )}
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <article className="dash-panel value-feature">
                    <h3 className="dash-eyebrow">
                      {summary.unavailable.length
                        ? "Priced holdings value"
                        : "Current value"}
                    </h3>
                    <p className="mt-4 font-fv-serif text-3xl leading-9 tabular-nums break-words">
                      {isEmpty ? (
                        <Money value={0} />
                      ) : returns.priced ? (
                        singleCurrency ? (
                          formatMoney(
                            singleCurrency.totalValue,
                            singleCurrency.currency,
                          )
                        ) : (
                          <CurrencyAmounts
                            groups={currencyGroups}
                            pick="totalValue"
                          />
                        )
                      ) : (
                        "–"
                      )}
                    </p>
                    <p className="mt-3 text-xs leading-5 text-dash-muted">
                      {isEmpty
                        ? "No holdings yet. Add a holding to track its value."
                        : `${singleCurrency ? `Invested ${formatMoney(singleCurrency.totalInvested, singleCurrency.currency)} · ` : ""}${returns.priced} of ${returns.total} holdings priced${summary.asOf ? ` · as of ${formatFetchedAt(summary.asOf)}` : ""}`}
                    </p>
                  </article>
                  <article className="dash-panel">
                    <h3 className="dash-eyebrow">Day P&amp;L</h3>
                    <p className="mt-4 font-fv-serif text-3xl leading-9 tabular-nums break-words">
                      {isEmpty || !returns.priced ? (
                        "–"
                      ) : singleCurrency ? (
                        dayGainByCurrency[0]?.known ? (
                          <GainText
                            value={dayGainByCurrency[0]?.value ?? 0}
                            percent={
                              singleCurrency.totalValue > 0
                                ? ((dayGainByCurrency[0]?.value ?? 0) /
                                    singleCurrency.totalValue) *
                                  100
                                : 0
                            }
                            currency={singleCurrency.currency}
                          />
                        ) : (
                          "–"
                        )
                      ) : (
                        <>
                          {dayGainByCurrency.map((entry) => (
                            <span key={entry.currency} className="block">
                              {entry.known ? (
                                <GainText
                                  value={entry.value}
                                  percent={
                                    entry.totalValue > 0
                                      ? (entry.value / entry.totalValue) * 100
                                      : 0
                                  }
                                  currency={entry.currency}
                                />
                              ) : (
                                "–"
                              )}
                            </span>
                          ))}
                        </>
                      )}
                    </p>
                    <p className="mt-3 text-xs leading-5 text-dash-muted">
                      {isEmpty
                        ? "No holdings yet."
                        : "Today's move on priced holdings, from previous closes."}
                    </p>
                  </article>
                  <article className="dash-panel">
                    <h3 className="dash-eyebrow">Gain / loss</h3>
                    <p className="mt-4 font-fv-serif text-3xl leading-9 tabular-nums break-words">
                      {isEmpty ? (
                        <Money value={0} />
                      ) : returns.priced ? (
                        singleCurrency ? (
                          <GainText
                            value={singleCurrency.totalGainLoss}
                            percent={singleCurrency.totalGainLossPercent}
                            currency={singleCurrency.currency}
                          />
                        ) : (
                          <>
                            {currencyGroups.map((group) => (
                              <span key={group.currency} className="block">
                                <GainText
                                  value={group.totalGainLoss}
                                  percent={group.totalGainLossPercent}
                                  currency={group.currency}
                                />
                              </span>
                            ))}
                          </>
                        )
                      ) : (
                        "–"
                      )}
                    </p>
                    <p className="mt-3 text-xs leading-5 text-dash-muted">
                      {isEmpty
                        ? "No holdings yet. Gains appear once you add one."
                        : "Unrealised return on priced holdings."}
                    </p>
                  </article>
                  <article className="dash-panel">
                    <h3 className="dash-eyebrow">XIRR</h3>
                    <p className="mt-4 font-fv-serif text-3xl leading-9 tabular-nums break-words">
                      {returns.xirrValue !== null
                        ? formatPercent(returns.xirrValue * 100)
                        : "–"}
                    </p>
                    <p className="mt-3 text-xs leading-5 text-dash-muted">
                      {isEmpty
                        ? "Add a holding with a buy date to see your annualised return."
                        : returns.mixedCurrency
                          ? "XIRR needs holdings in a single currency."
                          : returns.xirrValue !== null
                            ? "Annualised from dated purchases."
                            : "Needs at least one dated buy and a current value."}
                    </p>
                    <p
                      className="desk-muted mt-2"
                      title="Simple annualised growth from the earliest priced purchase, treating the invested cost as one sum."
                    >
                      Simple CAGR ·{" "}
                      {returns.mixedCurrency || returns.cagrValue === null
                        ? "–"
                        : formatPercent(returns.cagrValue * 100)}
                    </p>
                  </article>
                  {/* Groww Phase 3 (G13): estimated annual dividend
                      income from trailing yields on priced holdings.
                      Rendered only when the backend reports a figure
                      (null = no priced holding reports a yield) —
                      never a fabricated ₹0. In a mixed-currency
                      portfolio the total mixes currencies, like the
                      other `totals` figures, and says so. */}
                  {summary.totals.estimatedAnnualDividends != null && (
                    <article className="dash-panel">
                      <h3 className="dash-eyebrow">
                        Estimated annual dividends
                      </h3>
                      <p className="mt-4 font-fv-serif text-3xl leading-9 tabular-nums break-words">
                        {singleCurrency
                          ? formatMoney(
                              summary.totals.estimatedAnnualDividends,
                              singleCurrency.currency,
                            )
                          : formatMoney(
                              summary.totals.estimatedAnnualDividends,
                              null,
                            )}
                      </p>
                      <p className="mt-3 text-xs leading-5 text-dash-muted">
                        {summary.totals.estimatedDividendYield != null
                          ? `Yield ${formatPercent(summary.totals.estimatedDividendYield * 100, false)} on current value. `
                          : ""}
                        Estimated from trailing dividend yields on priced
                        holdings — payouts are not guaranteed.
                        {mixedCurrency
                          ? " Holdings span more than one currency, so this total mixes currencies."
                          : ""}
                      </p>
                    </article>
                  )}
                </div>
                {isEmpty && (
                  <p className="text-sm text-dash-muted">
                    <a className="desk-link" href="#holdings">
                      Add your first holding →
                    </a>
                  </p>
                )}
                {!isEmpty && (
                  <article className="dash-panel">
                    <div className="desk-heading">
                      <div>
                        <h3>You vs NIFTY 50</h3>
                        <p className="desk-muted">
                          Portfolio value against the index, same axis.
                        </p>
                      </div>
                      <div
                        className="flex gap-1 rounded-full border border-fv-hairline bg-fv-paper p-1"
                        role="group"
                        aria-label="Benchmark timeframe"
                      >
                        {(["1M", "3M", "1Y", "All"] as Timeframe[]).map(
                          (option) => (
                            <button
                              key={option}
                              type="button"
                              className={`rounded-full px-3 py-1 text-xs font-medium ${
                                timeframe === option
                                  ? "bg-fv-volt fv-on-volt"
                                  : "text-fv-muted"
                              }`}
                              aria-pressed={timeframe === option}
                              onClick={() => setTimeframe(option)}
                            >
                              {option}
                            </button>
                          ),
                        )}
                      </div>
                    </div>
                    <div className="mt-4">
                      <BenchmarkChart
                        holdings={summary.holdings}
                        timeframe={timeframe}
                      />
                    </div>
                  </article>
                )}
              </>
            );
          })()}

          <HoldingsSection
            summary={summary}
            loading={false}
            error=""
            onChanged={onRetry}
            initialShowAdd={initialShowAdd}
          />
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <div className="grid gap-4">
              <article className="dash-panel">
                <PanelHeading icon="pie" title="Allocation by holding" />
                <div className="mt-4">
                  <Donut
                    holdings={summary.holdings}
                    totalValue={allocationTotal}
                    cash={cashInAllocation}
                  />
                  {/* §7 #4, labelled in ₹ as well as %: the cash row is a
                    named row of the allocation, so holdings + cash = 100%.
                    The amount is the profile's cash & savings — never a
                    plan figure. */}
                  {cashInAllocation !== null && allocationTotal > 0 && (
                    <p className="mt-3 text-sm leading-6">
                      Cash{" "}
                      <strong className="font-fv-serif text-base tabular-nums">
                        <Money value={cashInAllocation} />
                      </strong>{" "}
                      ·{" "}
                      {((cashInAllocation / allocationTotal) * 100).toFixed(1)}%
                      of the allocation — holdings + cash = 100%.
                    </p>
                  )}
                </div>
                {largest && largest.weight > 20 && (
                  <p role="note" className="mt-4 text-sm leading-6">
                    ⚠ {largest.holding.symbol} is {largest.weight.toFixed(1)}%
                    of your holdings — readiness deducts{" "}
                    {concentrationDeduction(largest.weight).deduction} points
                    for concentration.{" "}
                    <Link className="desk-link" href="/readiness">
                      See the readiness factor →
                    </Link>
                  </p>
                )}
                <p className="mt-4 text-xs leading-5 text-dash-muted">
                  {cashInAllocation !== null
                    ? "Weights use the current value of priced holdings plus cash & savings from your profile — holdings and cash together are 100%."
                    : "Weights use the current value of priced holdings."}
                  {mixedCurrency
                    ? " Holdings span more than one currency, so these weights mix currencies. Use the per-currency totals above for comparable figures."
                    : ""}
                  {cashInAllocation === null &&
                  !mixedCurrency &&
                  resolvedCash === null
                    ? " Cash isn't included — it isn't set in your profile."
                    : ""}
                </p>
              </article>
              <AnalyticsBlock summary={summary} />
              <CashCard cash={resolvedCash} monthlyExpenses={monthlyExpenses} />
            </div>
            <div className="grid gap-4">
              <article className="dash-panel">
                <PanelHeading icon="pie" title="Sector concentration" />
                {summary.sectors.length === 0 ? (
                  <p className="mt-4 text-sm text-dash-muted">
                    No priced holdings to break down by sector yet.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-4">
                    {summary.sectors.map((sector) => (
                      <li key={sector.sector}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-medium">
                            {sector.sector}
                          </span>
                          <span className="font-mono text-xs text-dash-muted">
                            {singleCurrency
                              ? `${formatMoney(sector.value, singleCurrency.currency)} · `
                              : ""}
                            {sector.weight.toFixed(1)}%
                          </span>
                        </div>
                        <div className="mt-2">
                          <ProgressBar
                            value={sector.weight}
                            label={`${sector.sector} share of priced holdings`}
                            tone="accent"
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-4 text-xs leading-5 text-dash-muted">
                  Weights use the current value of priced holdings.
                  {mixedCurrency
                    ? " Holdings span more than one currency, so these weights mix currencies. Use the per-currency totals above for comparable figures."
                    : ""}
                </p>
                {summary.stale && (
                  <p className="mt-3 text-xs text-dash-warning">
                    Some prices are last-known values. The live market was
                    unreachable when they were fetched.
                  </p>
                )}
                {summary.unavailable.length > 0 && (
                  <p className="mt-3 text-xs text-dash-muted">
                    Excluded from current value and returns:{" "}
                    {summary.unavailable.join(", ")}.
                  </p>
                )}
              </article>
              {summary.totals.totalValue > 0 &&
                summary.holdings.some(
                  (h) => h.priced && h.currentValue !== null,
                ) && (
                  <article
                    className="dash-panel"
                    data-fv-card="Diversification at a glance"
                    aria-label="Diversification at a glance"
                  >
                    <PanelHeading
                      icon="pie"
                      title="Diversification at a glance"
                    />
                    <ConstellationAllocation
                      holdings={summary.holdings}
                      totalValue={summary.totals.totalValue}
                      hideTitle
                    />
                  </article>
                )}
              {/* Item 15: the deterministic health score, fetched from
                  the backend. Item 16: the client-side what-if
                  simulator, starting from the real current value —
                  the FX-converted ₹ total when one exists, else the
                  single-currency total, else the honest "no single
                  total" state. */}
              <HealthScoreSection isGuest={isGuest} />
              <SimulatorSection
                startingValue={
                  summary.fxConversion?.totalsInr?.totalValue ??
                  (singleCurrency ? singleCurrency.totalValue : null)
                }
                currency={
                  summary.fxConversion?.totalsInr
                    ? "INR"
                    : (singleCurrency?.currency ?? "INR")
                }
              />
            </div>
          </div>
          <p className="text-xs leading-5 text-on-canvas-muted">
            Statement export: delayed quotes, not a contract note. Prices from
            Yahoo Finance; holdings are your own records.
          </p>
        </div>
      )}
    </section>
  );
}
