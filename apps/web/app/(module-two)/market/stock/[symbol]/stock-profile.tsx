"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type {
  FinancialPeriod,
  FinancialsResponse,
  HistoryRange,
  HistoryResponse,
  MarketProfile,
  PortfolioSummary,
  ValuationResponse,
  ValuedHolding,
  WatchlistItem,
} from "../../../../../lib/market";
import {
  countSurpriseBeats,
  formatCompact,
  formatFetchedAt,
  formatMoney,
  formatPercent,
  formatPrice,
  historyRanges,
} from "../../../../../lib/market";
import { formatFilingDate } from "../../../../../lib/filings";
import { stockAskContext } from "../../../../../lib/ai";
import {
  activityError,
  activityRequest,
} from "../../../../(module-one)/dashboard/use-activity";
import { MiniStat, PanelHeading } from "../../../../(module-one)/dashboard/ui";
import { Modal } from "../../../../(module-one)/dashboard/modal";
import {
  holdingReviewFacts,
  ReviewReceipt,
  ReviewStep,
  savedId,
} from "../../../../(module-one)/dashboard/review-step";
import type { WorkspaceTheme } from "../../../../../lib/workspace-theme";
import { MarketShell } from "../../market-shell";
import {
  MacdChart,
  PriceChart,
  RsiChart,
  StochasticChart,
} from "../../price-chart";
import { RangeBar } from "../../overview-panels";
import { HoldingForm, type HoldingFormData } from "../../holding-form";
import {
  notifyChanged,
  useSyncedRefresh,
} from "../../../../../lib/activity-sync";
import { StockFilingsSection } from "./stock-filings";
import { StockNewsSection } from "./stock-news";
import { StockSnapshot } from "./stock-snapshot";

const volumeFormat = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function lastDefined(values: (number | null)[]): number | null {
  for (let i = values.length - 1; i >= 0; i--) {
    const value = values[i];
    if (value !== null && value !== undefined) return value;
  }
  return null;
}

function rsiReading(value: number | null) {
  if (value === null) return "Not enough history";
  if (value >= 70) return "Overbought (above 70)";
  if (value <= 30) return "Oversold (below 30)";
  return "Neutral (30–70)";
}

/** Stochastic reading against the standard 20/80 bands. */
function stochasticReading(value: number | null) {
  if (value === null) return "Not enough history";
  if (value >= 80) return "Overbought (above 80)";
  if (value <= 20) return "Oversold (below 20)";
  return "Neutral (20–80)";
}

/**
 * %B reading: where the close sits inside the Bollinger Bands — 1 is
 * the upper band, 0 the lower band. Outside 0–1 the price is beyond a
 * band, which is a volatility note, not a direction call.
 */
function bollingerReading(value: number | null) {
  if (value === null) return "Not enough history";
  if (value > 1) return "Above the upper band";
  if (value < 0) return "Below the lower band";
  return "Inside the bands";
}

/**
 * Classic Pivot support/resistance (Groww G7), computed locally from the
 * previous trading day's high/low/close — no new data. Pivot P is the
 * mean of H/L/C; R1 = 2P − L, S1 = 2P − H, R2 = P + (H − L),
 * S2 = P − (H − L), R3 = H + 2(P − L), S3 = L − 2(H − P).
 */
function classicPivotLevels(high: number, low: number, close: number) {
  const pivot = (high + low + close) / 3;
  const range = high - low;
  return {
    pivot,
    r1: 2 * pivot - low,
    r2: pivot + range,
    r3: high + 2 * (pivot - low),
    s1: 2 * pivot - high,
    s2: pivot - range,
    s3: low - 2 * (high - pivot),
  };
}

/** Standard median of the non-null values; null when none are defined. */
function medianOf(values: (number | null | undefined)[]): number | null {
  const defined = values
    .filter((value): value is number => value !== null && value !== undefined)
    .sort((a, b) => a - b);
  if (defined.length === 0) return null;
  const mid = Math.floor(defined.length / 2);
  return defined.length % 2 === 1
    ? defined[mid]!
    : (defined[mid - 1]! + defined[mid]!) / 2;
}

/**
 * Volume comparison (Groww G7): today's volume vs the average volume of
 * the previous trading days in the fetched history. Hand-rolled SVG in
 * the same style as the other charts — two bars, no dependency. The
 * average covers up to 20 prior days; fewer are labelled honestly by
 * the caller.
 */
function VolumeComparisonChart({
  today,
  average,
  days,
}: {
  today: number;
  average: number;
  days: number;
}) {
  const width = 720;
  const height = 170;
  const padTop = 30;
  const padBottom = 26;
  const max = Math.max(today, average, 1) * 1.1;
  const yFor = (value: number) =>
    padTop + (1 - value / max) * (height - padTop - padBottom);
  const slot = width / 2;
  const barWidth = Math.min(120, slot * 0.4);
  const bars = [
    { label: "Today", value: today, fill: "var(--color-dash-accent)" },
    {
      label: `${days}-day average`,
      value: average,
      fill: "var(--color-dash-muted)",
    },
  ];
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      role="img"
      aria-label={`Volume comparison: today ${volumeFormat.format(today)}, ${days}-day average ${volumeFormat.format(Math.round(average))}.`}
    >
      {bars.map((bar, i) => {
        const x = slot * i + slot / 2;
        return (
          <g key={bar.label}>
            <rect
              x={x - barWidth / 2}
              y={yFor(bar.value)}
              width={barWidth}
              height={Math.max(1, height - padBottom - yFor(bar.value))}
              fill={bar.fill}
              opacity="0.85"
            >
              <title>
                {bar.label}: {volumeFormat.format(Math.round(bar.value))} shares
              </title>
            </rect>
            <text
              x={x}
              y={yFor(bar.value) - 6}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill="var(--color-dash-text)"
            >
              {volumeFormat.format(Math.round(bar.value))}
            </text>
            <text
              x={x}
              y={height - 8}
              textAnchor="middle"
              fontSize="11"
              fill="var(--color-dash-muted)"
            >
              {bar.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Revenue bars + net-profit line (Groww G2), hand-rolled SVG in the same
 * style as the RSI/MACD charts — no charting dependency. Bars are
 * revenue, the line is net profit, both on one money axis starting at
 * zero (extended below zero only when a quarter lost money). YoY %
 * labels sit above each period. Periods with a null revenue simply
 * have no bar; the profit line breaks across nulls instead of
 * interpolating through them. Renders nothing chart-like when no
 * period reports either figure — the caller shows the empty state.
 */
function FinancialsChart({
  periods,
  currency,
}: {
  periods: FinancialPeriod[];
  currency: string;
}) {
  const height = 220;
  const width = 720;
  const padLeft = 64;
  const padRight = 12;
  const padTop = 30;
  const padBottom = 28;
  const defined = (value: number | null): value is number =>
    value !== null && Number.isFinite(value);
  const revenues = periods.map((period) => period.revenue);
  const profits = periods.map((period) => period.netIncome);
  const hasRevenue = revenues.some(defined);
  const hasProfit = profits.some(defined);
  if (!hasRevenue && !hasProfit) {
    return (
      <p className="py-10 text-center text-sm text-dash-muted">
        Not enough reported periods to chart — revenue and net profit are both
        missing for these periods.
      </p>
    );
  }
  const allValues = [...revenues, ...profits].filter(defined);
  const top = Math.max(...allValues, 0) * 1.08;
  const bottom = Math.min(0, ...profits.filter(defined)) * 1.1;
  const max = top > bottom ? top : 1;
  const min = bottom;
  const yFor = (value: number) =>
    padTop + (1 - (value - min) / (max - min)) * (height - padTop - padBottom);
  const slot = (width - padLeft - padRight) / periods.length;
  const xFor = (index: number) => padLeft + slot * (index + 0.5);
  const barWidth = Math.max(8, slot * 0.55);
  const zeroY = yFor(0);
  // Profit line through contiguous non-null runs only.
  let profitPath = "";
  let penDown = false;
  profits.forEach((value, i) => {
    if (!defined(value)) {
      penDown = false;
      return;
    }
    const x = xFor(i);
    const y = yFor(value);
    profitPath += penDown
      ? ` L${x.toFixed(1)},${y.toFixed(1)}`
      : ` M${x.toFixed(1)},${y.toFixed(1)}`;
    penDown = true;
  });
  const latest = periods[periods.length - 1]!;
  const latestRevenue =
    latest.revenue !== null ? formatCompact(latest.revenue, currency) : null;
  const latestProfit =
    latest.netIncome !== null
      ? formatCompact(latest.netIncome, currency)
      : null;
  const ticks = [min, (min + max) / 2, max];
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label={`Revenue bars and net profit line for the last ${periods.length} periods. Latest period ${latest.label}: revenue ${latestRevenue ?? "not reported"}, net profit ${latestProfit ?? "not reported"}.`}
      >
        {ticks.map((tick, i) => (
          <g key={i}>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={yFor(tick)}
              y2={yFor(tick)}
              stroke="var(--color-dash-border)"
              strokeWidth="1"
            />
            <text
              x={padLeft - 8}
              y={yFor(tick) + 4}
              textAnchor="end"
              fontSize="11"
              fill="var(--color-dash-muted)"
            >
              {formatCompact(tick, currency)}
            </text>
          </g>
        ))}
        {min < 0 && (
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={zeroY}
            y2={zeroY}
            stroke="var(--color-dash-muted)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}
        {periods.map((period, i) => {
          if (!defined(period.revenue)) return null;
          const y = yFor(period.revenue);
          return (
            <rect
              key={`rev-${period.label}`}
              x={xFor(i) - barWidth / 2}
              y={Math.min(y, zeroY)}
              width={barWidth}
              height={Math.max(1, Math.abs(zeroY - y))}
              fill="var(--color-dash-accent)"
              opacity="0.85"
            >
              <title>
                {period.label}: revenue{" "}
                {formatCompact(period.revenue, currency)}
              </title>
            </rect>
          );
        })}
        {profitPath && (
          <path
            d={profitPath}
            fill="none"
            stroke="var(--color-dash-text)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {profits.map((value, i) =>
          defined(value) ? (
            <circle
              key={`profit-${periods[i]!.label}`}
              cx={xFor(i)}
              cy={yFor(value)}
              r="3.5"
              fill="var(--color-dash-text)"
            >
              <title>
                {periods[i]!.label}: net profit {formatCompact(value, currency)}
              </title>
            </circle>
          ) : null,
        )}
        {periods.map((period, i) => {
          const yoy = period.revenueYoY ?? period.profitYoY;
          if (yoy === null || yoy === undefined) return null;
          const topValue = Math.max(
            period.revenue ?? Number.NEGATIVE_INFINITY,
            period.netIncome ?? Number.NEGATIVE_INFINITY,
          );
          if (!Number.isFinite(topValue)) return null;
          return (
            <text
              key={`yoy-${period.label}`}
              x={xFor(i)}
              y={yFor(topValue) - 6}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill={
                yoy >= 0 ? "var(--color-dash-green)" : "var(--color-dash-red)"
              }
            >
              {formatPercent(yoy)}
            </text>
          );
        })}
        {periods.map((period, i) => (
          <text
            key={`label-${period.label}`}
            x={xFor(i)}
            y={height - 8}
            textAnchor="middle"
            fontSize="11"
            fill="var(--color-dash-muted)"
          >
            {period.label}
          </text>
        ))}
      </svg>
      <div className="fin-chart-legend" aria-hidden="true">
        <span>
          <i className="fin-legend-swatch fin-legend-bar" /> Revenue
        </span>
        <span>
          <i className="fin-legend-swatch fin-legend-line" /> Net profit
        </span>
        <span className="text-dash-muted">YoY % above each period</span>
      </div>
    </div>
  );
}

/**
 * Valuation history (Groww Phase 4 G22): P/E line over the last 5
 * years (quarterly points), with the 5-year median as a dashed line
 * and the latest point marked as the current P/E. Hand-rolled SVG in
 * the same style as FinancialsChart — no charting dependency. The
 * points are DERIVED (price ÷ TTM EPS), never reported, and the
 * caller labels them as such.
 */
function ValuationChart({
  points,
  medianPe,
  currentPe,
}: {
  points: { date: string; pe: number }[];
  medianPe: number | null;
  currentPe: number | null;
}) {
  const height = 220;
  const width = 720;
  const padLeft = 64;
  const padRight = 12;
  const padTop = 30;
  const padBottom = 28;
  const labelFormat = new Intl.DateTimeFormat("en-IN", {
    month: "short",
    year: "2-digit",
  });
  const formatPointDate = (iso: string) =>
    labelFormat.format(new Date(`${iso}T12:00:00`));
  if (points.length < 2) {
    return (
      <p className="py-10 text-center text-sm text-dash-muted">
        At least two quarterly P/E points are needed to draw the history.
      </p>
    );
  }
  const values = points.map((point) => point.pe);
  const all = [...values, ...(medianPe !== null ? [medianPe] : [])];
  const rawMin = Math.min(...all);
  const rawMax = Math.max(...all);
  const pad = (rawMax - rawMin || 1) * 0.1;
  const min = Math.max(0, rawMin - pad);
  const max = rawMax + pad;
  const yFor = (value: number) =>
    padTop +
    (1 - (value - min) / (max - min || 1)) * (height - padTop - padBottom);
  const slot = (width - padLeft - padRight) / points.length;
  const xFor = (index: number) => padLeft + slot * (index + 0.5);
  let path = "";
  points.forEach((point, i) => {
    path +=
      i === 0
        ? ` M${xFor(i).toFixed(1)},${yFor(point.pe).toFixed(1)}`
        : ` L${xFor(i).toFixed(1)},${yFor(point.pe).toFixed(1)}`;
  });
  const latest = points[points.length - 1]!;
  const ticks = [min, (min + max) / 2, max];
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label={`P/E history, ${points.length} quarterly points from ${formatPointDate(points[0]!.date)} to ${formatPointDate(latest.date)}. Latest P/E ${latest.pe.toFixed(2)}${medianPe !== null ? `, 5-year median ${medianPe.toFixed(2)}` : ""}${currentPe !== null ? `, current P/E ${currentPe.toFixed(2)}` : ""}.`}
      >
        {ticks.map((tick, i) => (
          <g key={i}>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={yFor(tick)}
              y2={yFor(tick)}
              stroke="var(--color-dash-border)"
              strokeWidth="1"
            />
            <text
              x={padLeft - 8}
              y={yFor(tick) + 4}
              textAnchor="end"
              fontSize="11"
              fill="var(--color-dash-muted)"
            >
              {tick.toFixed(1)}
            </text>
          </g>
        ))}
        {medianPe !== null && (
          <g>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={yFor(medianPe)}
              y2={yFor(medianPe)}
              stroke="var(--color-dash-warning)"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <text
              x={width - padRight}
              y={yFor(medianPe) - 6}
              textAnchor="end"
              fontSize="11"
              fill="var(--color-dash-warning)"
            >
              Median {medianPe.toFixed(2)}
            </text>
          </g>
        )}
        <path
          d={path}
          fill="none"
          stroke="var(--color-dash-accent)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        {points.map((point, i) => (
          <circle
            key={`pe-${point.date}`}
            cx={xFor(i)}
            cy={yFor(point.pe)}
            r={i === points.length - 1 ? 5 : 3.5}
            fill="var(--color-dash-accent)"
            stroke={
              i === points.length - 1
                ? "var(--color-dash-text)"
                : "var(--color-dash-accent)"
            }
            strokeWidth={i === points.length - 1 ? 1.5 : 0}
          >
            <title>
              {formatPointDate(point.date)}: P/E {point.pe.toFixed(2)}
            </title>
          </circle>
        ))}
        {points.map((point, i) => (
          <text
            key={`label-${point.date}`}
            x={xFor(i)}
            y={height - 8}
            textAnchor="middle"
            fontSize="11"
            fill="var(--color-dash-muted)"
          >
            {formatPointDate(point.date)}
          </text>
        ))}
      </svg>
      <div className="fin-chart-legend" aria-hidden="true">
        <span>
          <i className="fin-legend-swatch fin-legend-line" /> P/E (derived)
        </span>
        {medianPe !== null && (
          <span>
            <i
              className="fin-legend-swatch fin-legend-line"
              style={{ borderColor: "var(--color-dash-warning)" }}
            />{" "}
            5-year median
          </span>
        )}
        <span className="text-dash-muted">Latest point = current P/E</span>
      </div>
    </div>
  );
}

/**
 * Shareholding donut (Groww Phase 4 G16): Yahoo aggregates only —
 * Insiders / Institutions / Public. A null slice is omitted from the
 * ring and shown as "–" in the legend, never as zero. The ring is a
 * partial arc when a slice is unknown; that gap is honest, not a
 * missing public float.
 */
function ShareholdingDonut({
  insidersPct,
  institutionsPct,
  publicPct,
}: {
  insidersPct: number | null;
  institutionsPct: number | null;
  publicPct: number | null;
}) {
  const slices = [
    {
      label: "Insiders",
      value: insidersPct,
      color: "var(--color-dash-accent)",
    },
    {
      label: "Institutions",
      value: institutionsPct,
      color: "var(--color-dash-blue)",
    },
    {
      label: "Public",
      value: publicPct,
      color: "var(--color-dash-muted)",
    },
  ];
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const size = 168;
  const center = size / 2;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="h-40 w-40 shrink-0"
        role="img"
        aria-label={`Shareholding: ${slices
          .map(
            (slice) =>
              `${slice.label} ${slice.value !== null ? `${(slice.value * 100).toFixed(1)}%` : "not reported"}`,
          )
          .join(", ")}`}
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--color-dash-border)"
          strokeWidth="26"
        />
        {slices.map((slice) => {
          if (slice.value === null || slice.value <= 0) return null;
          const length = Math.max(0, Math.min(1, slice.value)) * circumference;
          const dashOffset = -offset;
          offset += length;
          return (
            <circle
              key={slice.label}
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={slice.color}
              strokeWidth="26"
              strokeDasharray={`${length.toFixed(1)} ${(circumference - length).toFixed(1)}`}
              strokeDashoffset={dashOffset.toFixed(1)}
              transform={`rotate(-90 ${center} ${center})`}
            >
              <title>
                {slice.label}: {(slice.value * 100).toFixed(1)}%
              </title>
            </circle>
          );
        })}
      </svg>
      <ul className="space-y-2 text-sm">
        {slices.map((slice) => (
          <li key={slice.label} className="flex items-center gap-2">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-sm"
              style={{ background: slice.color }}
              aria-hidden="true"
            />
            <span className="w-24 text-dash-muted">{slice.label}</span>
            <strong>
              {slice.value !== null
                ? `${(slice.value * 100).toFixed(1)}%`
                : "–"}
            </strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * One statement table (balance sheet / cash flow), same transposed
 * layout as the results table: line items down the side, periods
 * across. Renders only when the series has periods; every value is
 * `number | null` and a missing figure is a dash, never a zero.
 * Value cells carry their period as data-label for the ≤640px card
 * view, like the results table.
 */
function StatementTable({
  title,
  periods,
  rows,
  currency,
  viewNote,
}: {
  title: string;
  periods: { label: string }[];
  rows: { label: string; values: (number | null)[] }[];
  currency: string;
  viewNote?: string;
}) {
  return (
    <div className="mt-6">
      <h3 className="text-sm font-medium">
        {title}
        {viewNote ? (
          <span className="ml-2 text-xs font-normal text-dash-muted">
            {viewNote}
          </span>
        ) : null}
      </h3>
      <div
        className="stock-table-scroll mt-3"
        tabIndex={0}
        role="region"
        aria-label={`${title} table, scrollable`}
      >
        <table className="stock-table">
          <thead>
            <tr>
              <th scope="col">{title}</th>
              {periods.map((period) => (
                <th key={period.label} scope="col">
                  {period.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td>
                  <strong>{row.label}</strong>
                </td>
                {row.values.map((value, i) => (
                  <td key={periods[i]!.label} data-label={periods[i]!.label}>
                    {value !== null ? formatCompact(value, currency) : "–"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Key-stat with a plain-language tooltip (item 60). */
function TippedStat({
  label,
  value,
  tip,
}: {
  label: string;
  value: string;
  tip: string;
}) {
  return (
    <div title={tip}>
      <MiniStat label={label} value={value} />
      <p className="mt-1 text-xs leading-4 text-dash-muted">{tip}</p>
    </div>
  );
}

type PeerRow = {
  symbol: string;
  name: string | null;
  price: number | null;
  changePercent: number | null;
  marketCap: number | null;
  trailingPE: number | null;
  returnOnEquity: number | null;
  dividendYield: number | null;
  change1yPercent: number | null;
  // Groww Phase 3 (G9): P/B and the 52-week range per peer. Optional +
  // nullable — the peers endpoint does not emit them yet (it holds the
  // profile fields but does not include them in the peer rows), so they
  // render as "–" until the backend adds them; the columns and the
  // sector-median footer are already wired to consume them.
  priceToBook?: number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
};

type PeersResponse = {
  symbol: string;
  sector: string | null;
  sectorSource: string;
  asOf: string;
  current: PeerRow;
  peers: PeerRow[];
};

type ResearchTab = "overview" | "news" | "filings";

export default function StockProfile({
  symbol,
  initialTheme,
  isGuest,
}: {
  symbol: string;
  initialTheme?: WorkspaceTheme;
  /**
   * Phase 6: server-known guest session (the cookie is httpOnly, so
   * the client cannot detect it) — the Ask FinVerse dock shows its
   * guest banner from this flag, the way Phase 5 did for the
   * dashboard Ask panel.
   */
  isGuest?: boolean;
}) {
  const [profile, setProfile] = useState<MarketProfile | null>(null);
  // Stock page state lives in the URL (item 66): ?range=1Y&type=candle&
  // tab=news&action=add-holding. No hash tabs.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [range, setRange] = useState<HistoryRange>(() => {
    const raw = searchParams.get("range");
    return historyRanges.some((option) => option.value === raw)
      ? (raw as HistoryRange)
      : "1y";
  });
  const [chartType, setChartType] = useState<"line" | "candle">(() =>
    searchParams.get("type") === "candle" ? "candle" : "line",
  );
  const [tab, setTab] = useState<ResearchTab>(() => {
    const raw = searchParams.get("tab");
    return raw === "news" || raw === "filings" ? raw : "overview";
  });
  const [overlays, setOverlays] = useState({
    sma20: true,
    sma50: true,
    ema12: false,
    ema26: false,
    // Groww Phase 4 G21 — Bollinger Bands (20, 2) overlay on the
    // price chart, off by default so the chart stays readable.
    bollinger: false,
  });
  const [showVolume, setShowVolume] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [peers, setPeers] = useState<PeersResponse | null>(null);
  const [peersError, setPeersError] = useState("");
  // Groww Phase 2 G2/G14 — quarterly/annual results + earnings surprise.
  const [financials, setFinancials] = useState<FinancialsResponse | null>(null);
  const [financialsError, setFinancialsError] = useState("");
  const [loadingFinancials, setLoadingFinancials] = useState(true);
  // Groww Phase 4 G22 — valuation history (P/E over time, derived).
  const [valuation, setValuation] = useState<ValuationResponse | null>(null);
  const [valuationError, setValuationError] = useState("");
  const [loadingValuation, setLoadingValuation] = useState(true);
  const [financialsPeriod, setFinancialsPeriod] = useState<
    "quarterly" | "annual"
  >("quarterly");
  const [pendingHolding, setPendingHolding] = useState<HoldingFormData | null>(
    null,
  );
  const [existingHolding, setExistingHolding] = useState<ValuedHolding | null>(
    null,
  );
  const [portfolioTotal, setPortfolioTotal] = useState<number | null>(null);
  const [holdingBusy, setHoldingBusy] = useState(false);
  const [holdingError, setHoldingError] = useState("");
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [profileError, setProfileError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [watchItem, setWatchItem] = useState<WatchlistItem | null>(null);
  const [watchBusy, setWatchBusy] = useState(false);
  const [watchError, setWatchError] = useState("");
  const [showHoldingForm, setShowHoldingForm] = useState(
    () => searchParams.get("action") === "add-holding",
  );
  const [holdingSaved, setHoldingSaved] = useState("");
  // Phase 4: the stock-page review's receipt, shown after Confirm.
  const [holdingReceipt, setHoldingReceipt] = useState<{
    reference?: string;
  } | null>(null);

  const encodedSymbol = encodeURIComponent(symbol);

  // Keep the URL in step with the page state (item 66).
  useEffect(() => {
    const params = new URLSearchParams();
    if (range !== "1y") params.set("range", range);
    if (chartType !== "line") params.set("type", chartType);
    if (tab !== "overview") params.set("tab", tab);
    if (showHoldingForm) params.set("action", "add-holding");
    const next = params.toString();
    if (next === searchParams.toString()) return;
    router.replace(next ? `${pathname}?${next}` : pathname, {
      scroll: false,
    });
  }, [range, chartType, tab, showHoldingForm, pathname, router, searchParams]);

  // Contextual questions for the Ask FinVerse dock (items 69/70).
  // Phase 5: the dispatch also carries the stock's own facts — the
  // dock opens pre-filled with the symbol, the live price, today's
  // move and the delay label, so the question goes through the AI
  // route with the page's context attached.
  useEffect(() => {
    const context = stockAskContext({
      symbol,
      name: profile?.name ?? null,
      price: profile?.price ?? null,
      currency: profile?.currency ?? "INR",
      changePercent: profile?.changePercent ?? null,
    });
    window.dispatchEvent(
      new CustomEvent("finverse:ask-context", {
        detail: {
          questions: context.questions,
          prefill: context.prefill,
          contextLine: context.contextLine,
        },
      }),
    );
  }, [
    symbol,
    profile?.name,
    profile?.price,
    profile?.currency,
    profile?.changePercent,
  ]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  // Follows the useActivity pattern: each effect fetches with promise
  // callbacks (state only changes when the fetch settles), and revision
  // counters drive refetches. Loading flags start true and are re-armed
  // by event handlers (retry buttons and the range selector).
  const [profileRevision, setProfileRevision] = useState(0);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [financialsRevision, setFinancialsRevision] = useState(0);
  const [valuationRevision, setValuationRevision] = useState(0);

  // Realtime sync (no SSE on Netlify functions): refetch profile and
  // history every 30s while the tab is visible, and once when a hidden
  // tab becomes visible again. Silent revision bumps only: the loading
  // flags stay down, so the page does not flash "Loading…" on each poll.
  useSyncedRefresh(["market"], () => {
    setProfileRevision((current) => current + 1);
    setHistoryRevision((current) => current + 1);
    setFinancialsRevision((current) => current + 1);
    setValuationRevision((current) => current + 1);
  });

  function retryFinancials() {
    setLoadingFinancials(true);
    setFinancialsError("");
    setFinancialsRevision((current) => current + 1);
  }

  function retryValuation() {
    setLoadingValuation(true);
    setValuationError("");
    setValuationRevision((current) => current + 1);
  }

  function retryProfile() {
    setLoadingProfile(true);
    setProfileError("");
    setProfileRevision((current) => current + 1);
  }

  function retryHistory() {
    setLoadingHistory(true);
    setHistoryError("");
    setHistoryRevision((current) => current + 1);
  }

  function selectRange(selected: HistoryRange) {
    if (selected === range) return;
    setRange(selected);
    setLoadingHistory(true);
    setHistoryError("");
  }

  /** Download the drawn history as CSV (the bars behind the chart). */
  function downloadHistoryCsv() {
    if (!history || history.bars.length === 0) return;
    const lines = [
      "Date,Open,High,Low,Close,Volume",
      ...history.bars.map((bar) =>
        [
          bar.date,
          bar.open,
          bar.high,
          bar.low,
          bar.close,
          bar.volume ?? "",
        ].join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${symbol}-history-${range}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  /** Download the rendered chart as SVG (the chart on screen, as drawn). */
  function downloadChartSvg() {
    const svg = document.querySelector("#price-history svg");
    if (!(svg instanceof SVGSVGElement)) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${symbol}-chart-${range}.svg`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    let active = true;
    activityRequest<MarketProfile>(`/api/market/profile/${encodedSymbol}`)
      .then((data) => {
        if (active) {
          setProfile(data);
          setProfileError("");
        }
      })
      .catch((caught: unknown) => {
        if (active) setProfileError(activityError(caught));
      })
      .finally(() => {
        if (active) setLoadingProfile(false);
      });
    activityRequest<WatchlistItem[]>("/api/watchlist")
      .then((items) => {
        if (active) {
          setWatchItem(
            Array.isArray(items)
              ? (items.find((item) => item.symbol === symbol) ?? null)
              : null,
          );
        }
      })
      .catch(() => {
        // The watchlist button degrades to "add" if this check fails; the
        // add itself reports the real error.
        if (active) setWatchItem(null);
      });
    return () => {
      active = false;
    };
  }, [encodedSymbol, symbol, profileRevision]);

  useEffect(() => {
    let active = true;
    activityRequest<HistoryResponse>(
      `/api/market/history/${encodedSymbol}?range=${range}`,
    )
      .then((data) => {
        if (active) {
          setHistory(data);
          setHistoryError("");
        }
      })
      .catch((caught: unknown) => {
        if (active) setHistoryError(activityError(caught));
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [encodedSymbol, range, historyRevision]);

  // Sector peers (item 61) and the user's existing position, for the
  // add-holding review screen (item 64).
  useEffect(() => {
    let active = true;
    activityRequest<PeersResponse>(`/api/market/peers/${encodedSymbol}`)
      .then((data) => {
        if (active) {
          setPeers(data);
          setPeersError("");
        }
      })
      .catch((caught: unknown) => {
        if (active) setPeersError(activityError(caught));
      });
    activityRequest<PortfolioSummary>("/api/market/portfolio/summary")
      .then((data) => {
        if (!active) return;
        const existing =
          data.holdings.find((holding) => holding.symbol === symbol) ?? null;
        setExistingHolding(existing);
        setPortfolioTotal(data.totals.totalValue);
      })
      .catch(() => {
        // No existing position is knowable — the review screen says so.
        if (active) {
          setExistingHolding(null);
          setPortfolioTotal(null);
        }
      });
    return () => {
      active = false;
    };
  }, [encodedSymbol, symbol]);

  // Groww Phase 2 G2/G14 — financials ride the same revision pattern as
  // profile/history (initial load + 30s synced refresh + manual retry).
  // A failed fetch leaves `financials` null and the section shows its
  // honest error state; it never falls back to invented figures.
  useEffect(() => {
    let active = true;
    activityRequest<FinancialsResponse>(
      `/api/market/financials/${encodedSymbol}`,
    )
      .then((data) => {
        if (active) {
          setFinancials(data);
          setFinancialsError("");
        }
      })
      .catch((caught: unknown) => {
        if (active) setFinancialsError(activityError(caught));
      })
      .finally(() => {
        if (active) setLoadingFinancials(false);
      });
    return () => {
      active = false;
    };
  }, [encodedSymbol, financialsRevision]);

  // Groww Phase 4 G22 — valuation history rides the same revision
  // pattern as financials. An `unavailable: true` response still
  // resolves (HTTP 200, empty points) and the section shows its honest
  // empty state; only a failed fetch sets the error state.
  useEffect(() => {
    let active = true;
    activityRequest<ValuationResponse>(`/api/market/valuation/${encodedSymbol}`)
      .then((data) => {
        if (active) {
          setValuation(data);
          setValuationError("");
        }
      })
      .catch((caught: unknown) => {
        if (active) setValuationError(activityError(caught));
      })
      .finally(() => {
        if (active) setLoadingValuation(false);
      });
    return () => {
      active = false;
    };
  }, [encodedSymbol, valuationRevision]);

  const dates = useMemo(
    () => (history?.bars ?? []).map((bar) => bar.date),
    [history],
  );
  // Indicators arrive with the history response, computed server-side by
  // the backend indicators module (the single home for SMA/EMA/RSI/MACD
  // plus Bollinger and Stochastic). Nothing is computed here: when there
  // is no history yet the series are empty, and the stats row reads
  // "Not enough history".
  const emptyIndicators = useMemo(
    () => ({
      sma20: [] as (number | null)[],
      sma50: [] as (number | null)[],
      ema12: [] as (number | null)[],
      ema26: [] as (number | null)[],
      rsi14: [] as (number | null)[],
      macd: [] as ({
        macd: number;
        signal: number;
        histogram: number;
      } | null)[],
      bollinger20: {
        upper: [] as (number | null)[],
        middle: [] as (number | null)[],
        lower: [] as (number | null)[],
        percentB: [] as (number | null)[],
      },
      stochastic1433: {
        k: [] as (number | null)[],
        d: [] as (number | null)[],
      },
    }),
    [],
  );
  const indicators = history?.indicators ?? emptyIndicators;
  const ema12 = indicators.ema12;
  const ema26 = indicators.ema26;

  const latestRsi = lastDefined(indicators.rsi14);
  const latestMacd = useMemo(() => {
    for (let i = indicators.macd.length - 1; i >= 0; i--) {
      if (indicators.macd[i] !== null) return indicators.macd[i];
    }
    return null;
  }, [indicators.macd]);
  const latestSma20 = lastDefined(indicators.sma20);
  const latestSma50 = lastDefined(indicators.sma50);
  const latestEma12 = lastDefined(ema12);
  const latestEma26 = lastDefined(ema26);
  // Groww Phase 4 G21 — Bollinger %B and Stochastic %K/%D ride the
  // same history response; the guest fixture omits them, so fall back
  // to the empty series and the stats read "Not enough history".
  const bollinger = indicators.bollinger20 ?? emptyIndicators.bollinger20;
  const stochastic =
    indicators.stochastic1433 ?? emptyIndicators.stochastic1433;
  const latestPercentB = lastDefined(bollinger.percentB);
  const latestStochK = lastDefined(stochastic.k);
  const latestStochD = lastDefined(stochastic.d);
  // Groww Phase 4 G21 — the Bollinger overlay is three lines (upper /
  // middle / lower) drawn by the same PriceChart overlay path as the
  // moving averages; the middle band is the 20-day average, so it
  // shares the text colour while the outer bands stay muted.
  const bollingerOverlays = overlays.bollinger
    ? [
        {
          label: "Bollinger upper",
          values: bollinger.upper,
          color: "var(--color-dash-muted)",
        },
        {
          label: "Bollinger middle",
          values: bollinger.middle,
          color: "var(--color-dash-text)",
        },
        {
          label: "Bollinger lower",
          values: bollinger.lower,
          color: "var(--color-dash-muted)",
        },
      ]
    : [];
  // Groww Phase 4 G16/G23 — Indian-listed stocks carry no Yahoo
  // insider data and no Indian shareholding detail, so the honest
  // empty states are keyed on the .NS suffix.
  const isIndianListed = symbol.toUpperCase().endsWith(".NS");
  const latestBar = history?.bars[history.bars.length - 1] ?? null;
  const currency = profile?.currency ?? "INR";

  // Groww Phase 3 G7 — Classic Pivot from the previous trading day's
  // H/L/C. The last bar is today's (possibly still trading) bar, so the
  // basis is the bar before it; with a single bar the basis is that bar
  // and the panel names its date, so the basis is never hidden.
  const pivotBasis = useMemo(() => {
    const bars = history?.bars ?? [];
    if (bars.length === 0) return null;
    const basis =
      bars.length >= 2 ? bars[bars.length - 2]! : bars[bars.length - 1]!;
    return {
      date: basis.date,
      high: basis.high,
      low: basis.low,
      close: basis.close,
    };
  }, [history]);
  const pivotLevels = pivotBasis
    ? classicPivotLevels(pivotBasis.high, pivotBasis.low, pivotBasis.close)
    : null;
  const pivotRows = useMemo(
    () =>
      pivotLevels
        ? ([
            { level: "R3", value: pivotLevels.r3 },
            { level: "R2", value: pivotLevels.r2 },
            { level: "R1", value: pivotLevels.r1 },
            { level: "Pivot", value: pivotLevels.pivot },
            { level: "S1", value: pivotLevels.s1 },
            { level: "S2", value: pivotLevels.s2 },
            { level: "S3", value: pivotLevels.s3 },
          ] as const)
        : [],
    [pivotLevels],
  );
  // The level the current price sits closest to, so the table marks
  // where the price is relative to the pivot ladder.
  const nearestPivotLevel =
    profile?.price != null && pivotRows.length > 0
      ? pivotRows.reduce((best, row) =>
          Math.abs(row.value - profile.price!) <
          Math.abs(best.value - profile.price!)
            ? row
            : best,
        )
      : null;

  // Groww Phase 3 G7 — today's volume vs the average of the previous
  // trading days in the fetched history (up to 20). Null when there is
  // no prior day to average over or no volume on either side.
  const volumeComparison = useMemo(() => {
    const bars = history?.bars ?? [];
    if (bars.length < 2) return null;
    const todayBar = bars[bars.length - 1]!;
    if (todayBar.volume == null) return null;
    const priorVolumes = bars
      .slice(Math.max(0, bars.length - 21), bars.length - 1)
      .map((bar) => bar.volume)
      .filter(
        (value): value is number => value !== null && value !== undefined,
      );
    if (priorVolumes.length === 0) return null;
    const average =
      priorVolumes.reduce((sum, value) => sum + value, 0) / priorVolumes.length;
    return { today: todayBar.volume, average, days: priorVolumes.length };
  }, [history]);

  async function toggleWatchlist() {
    setWatchError("");
    setWatchBusy(true);
    try {
      if (watchItem) {
        await activityRequest(
          `/api/watchlist/${encodeURIComponent(watchItem.id)}`,
          { method: "DELETE" },
        );
        setWatchItem(null);
        notifyChanged(["watchlist", "market"]);
      } else {
        const created = await activityRequest<WatchlistItem>("/api/watchlist", {
          method: "POST",
          body: JSON.stringify({
            symbol,
            name: profile?.name ?? undefined,
          }),
        });
        setWatchItem(created);
        notifyChanged(["watchlist", "market"]);
      }
    } catch (caught) {
      setWatchError(activityError(caught));
    } finally {
      setWatchBusy(false);
    }
  }

  async function addHolding(data: HoldingFormData) {
    const saved = await activityRequest<{ id?: string }>("/api/holdings", {
      method: "POST",
      body: JSON.stringify(data),
    });
    notifyChanged(["holdings", "portfolio", "market"]);
    setHoldingSaved(
      `${data.symbol} added to your holdings. See it on the Market page.`,
    );
    // Phase 4: the saved holding carries the receipt reference.
    return saved;
  }

  async function confirmPendingHolding() {
    if (!pendingHolding || holdingBusy) return;
    setHoldingBusy(true);
    setHoldingError("");
    try {
      const saved = await addHolding(pendingHolding);
      setHoldingReceipt({ reference: savedId(saved) });
    } catch (caught) {
      setHoldingError(activityError(caught));
    } finally {
      setHoldingBusy(false);
    }
  }

  const fundamentals = profile?.fundamentals ?? null;

  // Groww Phase 1 G1 — analyst view, derived from the fundamentals the
  // backend maps from Yahoo (financialData + recommendationTrend).
  // Every field is nullable: Yahoo coverage for .NS names is thin, so
  // each part renders only when its own data exists.
  const analystTrend = fundamentals?.recommendationTrend?.[0] ?? null;
  const analystTrendTotal =
    analystTrend === null
      ? 0
      : analystTrend.strongBuy +
        analystTrend.buy +
        analystTrend.hold +
        analystTrend.sell +
        analystTrend.strongSell;
  const hasAnalystTargets =
    fundamentals?.targetLowPrice != null ||
    fundamentals?.targetMedianPrice != null ||
    fundamentals?.targetHighPrice != null;
  const hasAnalystData =
    hasAnalystTargets ||
    fundamentals?.targetMeanPrice != null ||
    fundamentals?.recommendationMean != null ||
    fundamentals?.recommendationKey != null ||
    fundamentals?.numberOfAnalystOpinions != null ||
    (analystTrend !== null && analystTrendTotal > 0);
  // Implied upside to the median target, signed; only when both the
  // current price and a positive median target exist.
  const analystUpsidePercent =
    profile?.price != null &&
    profile.price > 0 &&
    fundamentals?.targetMedianPrice != null &&
    fundamentals.targetMedianPrice > 0
      ? ((fundamentals.targetMedianPrice - profile.price) / profile.price) * 100
      : null;
  // Price vs a moving average, in percent; null when either is missing.
  const priceVsAverage = (average: number | null | undefined) =>
    profile?.price != null &&
    profile.price > 0 &&
    average != null &&
    average > 0
      ? ((profile.price - average) / average) * 100
      : null;
  const priceVs50Day = priceVsAverage(fundamentals?.fiftyDayAverage);
  const priceVs200Day = priceVsAverage(fundamentals?.twoHundredDayAverage);

  // Groww Phase 2 G2/G14 — the periods on screen follow the Quarterly /
  // Annual toggle; the backend serves quarterly oldest → newest (last 4
  // quarters — Yahoo caps the series at 4 — and last 4 fiscal years).
  // `latestQuarter` and `beatMiss` come from the endpoint; both fall
  // back to the local derivation when an older cached document lacks
  // them. `hasFinancials` gates the whole section: an empty quarterly
  // AND annual list is the honest empty state, never a chart of zeros.
  const financialsCurrency = financials?.currency ?? currency;
  const displayPeriods =
    financialsPeriod === "quarterly"
      ? (financials?.quarterly ?? [])
      : (financials?.annual ?? []);
  const latestPeriod = displayPeriods[displayPeriods.length - 1] ?? null;
  const latestQuarter =
    financials?.latestQuarter ??
    financials?.quarterly[financials.quarterly.length - 1] ??
    null;
  const hasFinancials =
    (financials?.quarterly.length ?? 0) > 0 ||
    (financials?.annual.length ?? 0) > 0;
  const surpriseBeats = useMemo(() => {
    // The endpoint reports the count; count it locally only when an
    // older cached document has no beatMiss field.
    const reported = financials?.beatMiss;
    if (
      reported &&
      typeof reported.beats === "number" &&
      typeof reported.last4 === "number" &&
      reported.last4 > 0
    ) {
      return { beats: reported.beats, defined: reported.last4 };
    }
    return countSurpriseBeats(financials?.surprise ?? []);
  }, [financials]);

  // A statement's series for the active view, falling back to the other
  // view when the active one is empty (cash-flow quarterly is empty for
  // some .NS names while annual is present). Null when the statement has
  // no periods in either series — it then does not render at all.
  const statementView = <T extends { label: string }>(
    statement: { quarterly: T[]; annual: T[] } | null | undefined,
  ): { periods: T[]; view: "quarterly" | "annual" } | null => {
    if (!statement) return null;
    const primary =
      financialsPeriod === "quarterly" ? statement.quarterly : statement.annual;
    if (primary.length > 0) return { periods: primary, view: financialsPeriod };
    const fallback =
      financialsPeriod === "quarterly" ? statement.annual : statement.quarterly;
    if (fallback.length > 0)
      return {
        periods: fallback,
        view: financialsPeriod === "quarterly" ? "annual" : "quarterly",
      };
    return null;
  };
  const balanceSheetView = statementView(financials?.balanceSheet);
  const cashFlowView = statementView(financials?.cashFlow);

  // Signals summary (item 65): four plain-language verdicts from the
  // same numbers on this page. Signals, not advice.
  const signals = useMemo(() => {
    if (!profile || !fundamentals) return null;
    const trend =
      latestSma20 !== null && latestSma50 !== null
        ? latestSma20 > latestSma50
          ? {
              label: "Uptrend",
              detail:
                "The 20-day average sits above the 50-day average — the recent trend is stronger than the longer-term one.",
            }
          : latestSma20 < latestSma50
            ? {
                label: "Downtrend",
                detail:
                  "The 20-day average sits below the 50-day average — the recent trend is weaker than the longer-term one.",
              }
            : {
                label: "Flat",
                detail: "The 20-day and 50-day averages are equal.",
              }
        : null;
    const momentum =
      latestRsi !== null
        ? latestRsi >= 70
          ? {
              label: "Overbought",
              detail: `RSI 14 is ${latestRsi.toFixed(1)} — above 70, where momentum has historically cooled.`,
            }
          : latestRsi <= 30
            ? {
                label: "Oversold",
                detail: `RSI 14 is ${latestRsi.toFixed(1)} — below 30, where momentum has historically recovered.`,
              }
            : {
                label: "Neutral",
                detail: `RSI 14 is ${latestRsi.toFixed(1)} — inside the 30–70 band.`,
              }
        : null;
    const peerPes = (peers?.peers ?? [])
      .map((peer) => peer.trailingPE)
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b);
    const peMedian =
      peerPes.length > 0 ? peerPes[Math.floor(peerPes.length / 2)]! : null;
    const value =
      fundamentals.trailingPE !== null && peMedian !== null
        ? fundamentals.trailingPE < peMedian
          ? {
              label: "Cheaper than peers",
              detail: `Trailing P/E ${fundamentals.trailingPE.toFixed(2)} vs a same-sector peer median of ${peMedian.toFixed(2)}.`,
            }
          : fundamentals.trailingPE > peMedian
            ? {
                label: "Pricier than peers",
                detail: `Trailing P/E ${fundamentals.trailingPE.toFixed(2)} vs a same-sector peer median of ${peMedian.toFixed(2)}.`,
              }
            : {
                label: "In line with peers",
                detail: `Trailing P/E ${fundamentals.trailingPE.toFixed(2)} matches the same-sector peer median.`,
              }
        : null;
    const volatility =
      profile.price !== null &&
      fundamentals.fiftyTwoWeekLow !== null &&
      fundamentals.fiftyTwoWeekHigh !== null &&
      fundamentals.fiftyTwoWeekHigh > fundamentals.fiftyTwoWeekLow
        ? (() => {
            const position =
              ((profile.price - fundamentals.fiftyTwoWeekLow) /
                (fundamentals.fiftyTwoWeekHigh -
                  fundamentals.fiftyTwoWeekLow)) *
              100;
            return position >= 80
              ? {
                  label: "Near its 52-week high",
                  detail: `${position.toFixed(0)}% up its 52-week range — little room left to the year's top.`,
                }
              : position <= 20
                ? {
                    label: "Near its 52-week low",
                    detail: `${position.toFixed(0)}% up its 52-week range — close to the year's bottom.`,
                  }
                : {
                    label: "Mid-range",
                    detail: `${position.toFixed(0)}% up its 52-week range.`,
                  };
          })()
        : null;
    return { trend, momentum, value, volatility };
  }, [profile, fundamentals, latestSma20, latestSma50, latestRsi, peers]);

  // Groww Phase 3 G9 — sector median across the peer rows only (the
  // "This stock" row is the thing being compared, not part of the
  // median). Each column medians over the peers that report it; a column
  // nobody reports stays null and renders as "–".
  const peerMedian = useMemo(() => {
    if (!peers || peers.peers.length === 0) return null;
    const rows = peers.peers;
    return {
      price: medianOf(rows.map((row) => row.price)),
      change1yPercent: medianOf(rows.map((row) => row.change1yPercent)),
      trailingPE: medianOf(rows.map((row) => row.trailingPE)),
      priceToBook: medianOf(rows.map((row) => row.priceToBook ?? null)),
      returnOnEquity: medianOf(rows.map((row) => row.returnOnEquity)),
      dividendYield: medianOf(rows.map((row) => row.dividendYield)),
      marketCap: medianOf(rows.map((row) => row.marketCap)),
      fiftyTwoWeekLow: medianOf(rows.map((row) => row.fiftyTwoWeekLow ?? null)),
      fiftyTwoWeekHigh: medianOf(
        rows.map((row) => row.fiftyTwoWeekHigh ?? null),
      ),
    };
  }, [peers]);

  // Case-study eyebrow (Phase 4): exchange · symbol · sector · cap
  // band. The band is a FinVerse display band from market cap
  // (≥ ₹1 lakh crore large, ≥ ₹20,000 crore mid, otherwise small) —
  // not a SEBI classification, which needs the market-cap rank.
  const exchangeLabel = symbol.endsWith(".NS")
    ? "NSE"
    : symbol.endsWith(".BO")
      ? "BSE"
      : symbol.startsWith("^")
        ? "INDEX"
        : "MARKET";
  const capBand =
    fundamentals?.marketCap == null
      ? null
      : fundamentals.marketCap >= 1e12
        ? "LARGE CAP"
        : fundamentals.marketCap >= 2e11
          ? "MID CAP"
          : "SMALL CAP";
  const caseEyebrow = profile
    ? `${exchangeLabel} · ${symbol.replace(/\.(NS|BO)$/, "")}${profile.sector ? ` · ${profile.sector.toUpperCase()}` : ""}${capBand ? ` · ${capBand}` : ""}`
    : "Investments / Stock analysis";

  return (
    <MarketShell
      initialTheme={initialTheme}
      isGuest={isGuest}
      eyebrow={caseEyebrow}
      title={profile?.name ?? symbol}
      description={`Explore ${symbol}: price performance, technical signals, and the stories behind the stock.`}
    >
      <nav className="market-section-nav" aria-label="Stock research">
        <a href="/market">All markets</a>
        <div role="tablist" aria-label="Research sections">
          {(
            [
              ["overview", "Overview"],
              ["news", "News"],
              ["filings", "Filings & events"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={
                tab === value
                  ? "rounded-full bg-fv-volt px-3 py-1.5 text-xs font-medium fv-on-volt"
                  : "rounded-full px-3 py-1.5 text-xs text-fv-muted hover:bg-fv-paper hover:text-fv-ink"
              }
            >
              {label}
            </button>
          ))}
        </div>
      </nav>
      <section aria-label="Current price" className="dash-panel stock-quote">
        {loadingProfile ? (
          <p role="status" className="text-sm text-dash-muted">
            Loading {symbol}…
          </p>
        ) : profileError || !profile ? (
          <div>
            <p role="alert" className="text-sm text-dash-red">
              {profileError ||
                "This symbol could not be loaded. It may not exist, or market data may be unavailable."}
            </p>
            <button className="dash-small-button mt-4" onClick={retryProfile}>
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold">
                  {profile.name ?? profile.symbol}
                </h2>
                <p className="mt-1 font-mono text-xs text-dash-muted">
                  {profile.symbol}
                  {profile.sector ? ` · ${profile.sector}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  className="dash-small-button"
                  href={`/market/alerts?symbol=${encodedSymbol}`}
                >
                  Set alert
                </a>
                <button
                  type="button"
                  className="dash-small-button"
                  disabled={watchBusy}
                  onClick={toggleWatchlist}
                >
                  {watchBusy
                    ? "Saving…"
                    : watchItem
                      ? "Remove from watchlist"
                      : "Add to watchlist"}
                </button>
                {existingHolding ? (
                  <a className="dash-primary" href="/market/portfolio#holdings">
                    View holding
                  </a>
                ) : (
                  <button
                    type="button"
                    className="dash-primary"
                    onClick={() => setShowHoldingForm(true)}
                  >
                    Add holding
                  </button>
                )}
              </div>
            </div>
            {profile.price === null ? (
              <p className="mt-4 text-sm text-dash-muted">
                Price unavailable right now. Market data could not be reached
                and no previous price is stored.
              </p>
            ) : (
              <div className="mt-4 flex flex-wrap items-baseline gap-3">
                <p className="fv4-case-price">
                  {formatPrice(profile.price, profile.currency)}
                </p>
                {profile.changePercent !== null && (
                  <span
                    className={`font-mono text-sm font-medium ${profile.changePercent >= 0 ? "market-positive" : "market-negative"}`}
                  >
                    {formatPercent(profile.changePercent)}{" "}
                    <span className="text-xs text-dash-muted">
                      vs. previous close
                    </span>
                    {profile.change !== null &&
                      ` (${profile.change >= 0 ? "+" : ""}${formatPrice(profile.change, profile.currency)})`}
                  </span>
                )}
              </div>
            )}
            {/* Groww Phase 3 G6 — next results date from calendarEvents.
                Only when Yahoo reports a date; never invented, and the
                "(estimated)" label only when Yahoo flags it as one. */}
            {fundamentals?.earningsDate?.[0] && (
              <p className="mt-3">
                <span className="rounded-full bg-dash-raised px-3 py-1 text-xs font-medium">
                  Next results: {formatFilingDate(fundamentals.earningsDate[0])}
                  {fundamentals.earningsDateIsEstimate ? " (estimated)" : ""}
                </span>
              </p>
            )}
            <p className="fv4-mono-label mt-3">
              Live price / 15-min delay · Yahoo Finance
            </p>
            <p className="mt-2 text-xs text-dash-muted">
              {profile.stale
                ? `Last known price from ${formatFetchedAt(profile.fetchedAt)}. Live data unavailable`
                : `Updated ${formatFetchedAt(profile.fetchedAt)}`}
            </p>
            {latestBar && profile.price !== null && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-dash-muted">
                    Today&apos;s range
                  </p>
                  <div className="mt-1.5">
                    <RangeBar
                      low={latestBar.low}
                      high={latestBar.high}
                      value={profile.price}
                      label={`${symbol} position in today's range`}
                      format={(v) => formatPrice(v, currency)}
                    />
                  </div>
                  <p className="mt-1 font-mono text-xs text-dash-muted">
                    Open {formatPrice(latestBar.open, currency)} · Prev close{" "}
                    {profile.previousClose !== null
                      ? formatPrice(profile.previousClose, currency)
                      : "–"}{" "}
                    · Volume{" "}
                    {latestBar.volume !== null && latestBar.volume !== undefined
                      ? volumeFormat.format(latestBar.volume)
                      : "–"}
                  </p>
                </div>
                {fundamentals !== null &&
                  fundamentals.fiftyTwoWeekLow !== null &&
                  fundamentals.fiftyTwoWeekHigh !== null && (
                    <div>
                      <p className="text-xs font-medium text-dash-muted">
                        52-week range
                      </p>
                      <div className="mt-1.5">
                        <RangeBar
                          low={fundamentals.fiftyTwoWeekLow}
                          high={fundamentals.fiftyTwoWeekHigh}
                          value={profile.price}
                          label={`${symbol} position in its 52-week range`}
                          format={(v) => formatPrice(v, currency)}
                        />
                      </div>
                      <p className="mt-1 font-mono text-xs text-dash-muted">
                        {fundamentals.fiftyTwoWeekLow !== null &&
                        fundamentals.fiftyTwoWeekHigh !== null &&
                        fundamentals.fiftyTwoWeekHigh >
                          fundamentals.fiftyTwoWeekLow
                          ? `${(((profile.price - fundamentals.fiftyTwoWeekLow) / (fundamentals.fiftyTwoWeekHigh - fundamentals.fiftyTwoWeekLow)) * 100).toFixed(0)}% up the 52-week range`
                          : ""}
                      </p>
                    </div>
                  )}
              </div>
            )}
            {watchError && (
              <p role="alert" className="mt-3 text-sm text-dash-red">
                {watchError}
              </p>
            )}
            {holdingSaved && (
              <p role="status" className="mt-3 text-sm text-dash-accent">
                {holdingSaved}
              </p>
            )}
            {!loadingProfile && !profileError && profile && fundamentals && (
              <>
                <p className="fv4-section-num mt-8">
                  <strong>01</strong>
                  <span>The business</span>
                </p>
                <dl className="fv4-fact-grid mt-4">
                  <div>
                    <dt>Market cap</dt>
                    <dd>
                      {fundamentals.marketCap !== null
                        ? formatCompact(fundamentals.marketCap, currency)
                        : "–"}
                    </dd>
                  </div>
                  <div>
                    <dt>P/E ratio</dt>
                    <dd>
                      {fundamentals.trailingPE !== null
                        ? fundamentals.trailingPE.toFixed(2)
                        : "–"}
                    </dd>
                  </div>
                  {fundamentals.trailingEps != null ? (
                    <div title="Reported earnings per share over the last twelve months.">
                      <dt>EPS (TTM)</dt>
                      <dd>{formatPrice(fundamentals.trailingEps, currency)}</dd>
                    </div>
                  ) : (
                    <div title="Price ÷ trailing P/E — derived, not reported">
                      <dt>EPS (TTM)</dt>
                      <dd>
                        {profile.price !== null &&
                        fundamentals.trailingPE !== null &&
                        fundamentals.trailingPE !== 0
                          ? formatPrice(
                              profile.price / fundamentals.trailingPE,
                              currency,
                            )
                          : "–"}
                      </dd>
                    </div>
                  )}
                  <div title="Price-to-earnings-to-growth — the P/E divided by expected earnings growth. Below 1 can mean the price is low for its growth; above 1 can mean the opposite.">
                    <dt>PEG</dt>
                    <dd>
                      {fundamentals.pegRatio != null
                        ? fundamentals.pegRatio.toFixed(2)
                        : "–"}
                    </dd>
                  </div>
                  <div title="The average closing price over the last 50 trading days. A current price above it points to a recent uptrend, below it to a downtrend.">
                    <dt>50-day average</dt>
                    <dd>
                      {fundamentals.fiftyDayAverage != null
                        ? `${formatPrice(fundamentals.fiftyDayAverage, currency)}${priceVs50Day !== null ? ` · ${formatPercent(priceVs50Day)} vs 50D` : ""}`
                        : "–"}
                    </dd>
                  </div>
                  <div title="The average closing price over the last 200 trading days. A current price above it points to a longer-term uptrend, below it to a downtrend.">
                    <dt>200-day average</dt>
                    <dd>
                      {fundamentals.twoHundredDayAverage != null
                        ? `${formatPrice(fundamentals.twoHundredDayAverage, currency)}${priceVs200Day !== null ? ` · ${formatPercent(priceVs200Day)} vs 200D` : ""}`
                        : "–"}
                    </dd>
                  </div>
                  <div title="Price divided by sales per share over the last twelve months. Lower means the market pays less for each rupee of sales.">
                    <dt>Price / sales</dt>
                    <dd>
                      {fundamentals.priceToSalesTrailing12Months != null
                        ? fundamentals.priceToSalesTrailing12Months.toFixed(2)
                        : "–"}
                    </dd>
                  </div>
                  <div title="Chief executive officer, as reported by Yahoo Finance.">
                    <dt>CEO</dt>
                    <dd>{fundamentals.ceoName ?? "–"}</dd>
                  </div>
                  <div title="Full-time employees, as reported by Yahoo Finance.">
                    <dt>Employees</dt>
                    <dd>
                      {fundamentals.fullTimeEmployees != null
                        ? volumeFormat.format(fundamentals.fullTimeEmployees)
                        : "–"}
                    </dd>
                  </div>
                  <div>
                    <dt>Dividend yield</dt>
                    <dd>
                      {fundamentals.dividendYield !== null
                        ? formatPercent(fundamentals.dividendYield * 100, false)
                        : "–"}
                    </dd>
                  </div>
                  {/* Groww Phase 3 G5 — last dividend from
                      defaultKeyStatistics (lastDividendDate /
                      lastDividendValue). "No dividend data" when Yahoo
                      reports neither; never a zero. */}
                  <div title="The most recent dividend Yahoo reports for this stock — amount per share and the date it was paid.">
                    <dt>Last dividend</dt>
                    <dd>
                      {fundamentals.lastDividendValue != null ? (
                        <>
                          {formatPrice(
                            fundamentals.lastDividendValue,
                            currency,
                          )}
                          {fundamentals.lastDividendDate
                            ? ` · ${formatFilingDate(fundamentals.lastDividendDate)}`
                            : ""}
                        </>
                      ) : fundamentals.lastDividendDate ? (
                        `${formatFilingDate(fundamentals.lastDividendDate)} · amount not reported`
                      ) : (
                        "No dividend data"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Beta</dt>
                    <dd>
                      {fundamentals.beta !== null
                        ? fundamentals.beta.toFixed(2)
                        : "–"}
                    </dd>
                  </div>
                  <div>
                    <dt>52-week range</dt>
                    <dd>
                      {fundamentals.fiftyTwoWeekLow !== null &&
                      fundamentals.fiftyTwoWeekHigh !== null
                        ? `${formatPrice(fundamentals.fiftyTwoWeekLow, currency)} – ${formatPrice(fundamentals.fiftyTwoWeekHigh, currency)}`
                        : "–"}
                    </dd>
                  </div>
                </dl>
                {/* Groww Phase 3 G7 — day stats from the mapped
                    summaryDetail/price fields (dayOpen/dayHigh/dayLow/
                    prevClose/bid/ask/averageVolume3Month); today's volume
                    from the latest history bar. A field Yahoo does not
                    report shows "–", never a zero. Circuits and delivery
                    % have no Yahoo source and are not shown. */}
                <h3 className="mt-6 text-xs font-medium text-dash-muted">
                  Day stats
                </h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <MiniStat
                    label="Open"
                    value={
                      fundamentals.dayOpen != null
                        ? formatPrice(fundamentals.dayOpen, currency)
                        : "–"
                    }
                  />
                  <MiniStat
                    label="High"
                    value={
                      fundamentals.dayHigh != null
                        ? formatPrice(fundamentals.dayHigh, currency)
                        : "–"
                    }
                  />
                  <MiniStat
                    label="Low"
                    value={
                      fundamentals.dayLow != null
                        ? formatPrice(fundamentals.dayLow, currency)
                        : "–"
                    }
                  />
                  <MiniStat
                    label="Prev close"
                    value={
                      (fundamentals.prevClose ?? profile.previousClose) != null
                        ? formatPrice(
                            (fundamentals.prevClose ?? profile.previousClose)!,
                            currency,
                          )
                        : "–"
                    }
                  />
                  <MiniStat
                    label="Volume"
                    value={
                      latestBar?.volume !== null &&
                      latestBar?.volume !== undefined
                        ? volumeFormat.format(latestBar.volume)
                        : "–"
                    }
                  />
                  <MiniStat
                    label="Avg volume (3M)"
                    value={
                      (fundamentals.averageVolume3Month ??
                        fundamentals.averageVolume) != null
                        ? volumeFormat.format(
                            (fundamentals.averageVolume3Month ??
                              fundamentals.averageVolume)!,
                          )
                        : "–"
                    }
                  />
                  <MiniStat
                    label="Bid"
                    value={
                      fundamentals.bid != null
                        ? formatPrice(fundamentals.bid, currency)
                        : "–"
                    }
                  />
                  <MiniStat
                    label="Ask"
                    value={
                      fundamentals.ask != null
                        ? formatPrice(fundamentals.ask, currency)
                        : "–"
                    }
                  />
                </div>
                {fundamentals.description && (
                  <p className="mt-4 max-w-3xl text-base leading-7 text-dash-muted">
                    {fundamentals.description}
                  </p>
                )}
              </>
            )}
          </>
        )}
      </section>

      <p className="fv4-section-num mt-10">
        <strong>02</strong>
        <span>The numbers</span>
      </p>
      <div className="stock-analysis-grid mt-4">
        <section
          id="price-history"
          aria-label="Price history"
          className="dash-panel"
        >
          <PanelHeading icon="chart" title="Price performance">
            <div
              className="flex flex-wrap gap-1"
              role="group"
              aria-label="History range"
            >
              {historyRanges.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={range === option.value}
                  onClick={() => selectRange(option.value)}
                  className={`rounded-full px-3 py-1.5 text-xs transition-colors ${
                    range === option.value
                      ? "bg-fv-volt fv-on-volt font-medium"
                      : "text-fv-muted hover:bg-fv-paper hover:text-fv-ink"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </PanelHeading>
          {loadingHistory ? (
            <p role="status" className="mt-4 text-sm text-dash-muted">
              Loading price history…
            </p>
          ) : historyError ? (
            <div className="mt-4">
              <p role="alert" className="text-sm text-dash-red">
                {historyError}
              </p>
              <button className="dash-small-button mt-4" onClick={retryHistory}>
                Try again
              </button>
            </div>
          ) : history && history.bars.length > 0 ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="surface-inset flex gap-1 rounded-lg border p-1"
                  role="group"
                  aria-label="Chart type"
                >
                  {(["line", "candle"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`rounded-md px-3 py-1 text-xs font-medium ${
                        chartType === option
                          ? "bg-dash-raised text-dash-text"
                          : "text-dash-muted"
                      }`}
                      aria-pressed={chartType === option}
                      onClick={() => setChartType(option)}
                    >
                      {option === "line" ? "Line" : "Candles"}
                    </button>
                  ))}
                </div>
                {(
                  [
                    ["sma20", "SMA 20"],
                    ["sma50", "SMA 50"],
                    ["ema12", "EMA 12"],
                    ["ema26", "EMA 26"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center gap-1.5 text-xs text-dash-muted"
                  >
                    <input
                      type="checkbox"
                      checked={overlays[key]}
                      onChange={() =>
                        setOverlays((current) => ({
                          ...current,
                          [key]: !current[key],
                        }))
                      }
                    />
                    {label}
                  </label>
                ))}
                {/* Groww Phase 4 G21 — Bollinger Bands (20, 2) overlay
                    on the price chart, with a %B reading below. */}
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-dash-muted">
                  <input
                    type="checkbox"
                    checked={overlays.bollinger}
                    onChange={() =>
                      setOverlays((current) => ({
                        ...current,
                        bollinger: !current.bollinger,
                      }))
                    }
                  />
                  Bollinger (20, 2)
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-dash-muted">
                  <input
                    type="checkbox"
                    checked={showVolume}
                    onChange={() => setShowVolume((current) => !current)}
                  />
                  Volume
                </label>
                <button
                  type="button"
                  className="dash-small-button"
                  onClick={downloadHistoryCsv}
                  disabled={!history || history.bars.length === 0}
                >
                  Download CSV
                </button>
                <button
                  type="button"
                  className="dash-small-button"
                  onClick={downloadChartSvg}
                  disabled={!history || history.bars.length === 0}
                >
                  Download chart
                </button>
                <button
                  type="button"
                  className="dash-small-button ml-auto"
                  onClick={() => setFullscreen(true)}
                >
                  Fullscreen
                </button>
              </div>
              <div className="mt-3">
                <PriceChart
                  bars={history.bars}
                  currency={currency}
                  type={chartType}
                  showVolume={showVolume}
                  overlays={[
                    ...(overlays.sma20
                      ? [
                          {
                            label: "SMA 20",
                            values: indicators.sma20,
                            color: "var(--color-dash-warning)",
                          },
                        ]
                      : []),
                    ...(overlays.sma50
                      ? [
                          {
                            label: "SMA 50",
                            values: indicators.sma50,
                            color: "var(--color-dash-muted)",
                          },
                        ]
                      : []),
                    ...(overlays.ema12
                      ? [
                          {
                            label: "EMA 12",
                            values: indicators.ema12,
                            color: "var(--color-dash-accent)",
                          },
                        ]
                      : []),
                    ...(overlays.ema26
                      ? [
                          {
                            label: "EMA 26",
                            values: indicators.ema26,
                            color: "var(--color-dash-blue)",
                          },
                        ]
                      : []),
                    ...bollingerOverlays,
                  ]}
                />
              </div>
              {fullscreen && (
                <div
                  className="chart-fullscreen"
                  role="dialog"
                  aria-label={`${symbol} chart, fullscreen`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">
                      {profile?.name ?? symbol} · {range.toUpperCase()} ·{" "}
                      {chartType === "candle" ? "Candles" : "Line"}
                    </h3>
                    <button
                      type="button"
                      className="dash-small-button"
                      onClick={() => setFullscreen(false)}
                      autoFocus
                    >
                      Close (Esc)
                    </button>
                  </div>
                  <div className="mt-3">
                    <PriceChart
                      bars={history.bars}
                      currency={currency}
                      type={chartType}
                      showVolume={showVolume}
                      overlays={[
                        ...(overlays.sma20
                          ? [
                              {
                                label: "SMA 20",
                                values: indicators.sma20,
                                color: "var(--color-dash-warning)",
                              },
                            ]
                          : []),
                        ...(overlays.sma50
                          ? [
                              {
                                label: "SMA 50",
                                values: indicators.sma50,
                                color: "var(--color-dash-muted)",
                              },
                            ]
                          : []),
                        ...(overlays.ema12
                          ? [
                              {
                                label: "EMA 12",
                                values: indicators.ema12,
                                color: "var(--color-dash-accent)",
                              },
                            ]
                          : []),
                        ...(overlays.ema26
                          ? [
                              {
                                label: "EMA 26",
                                values: indicators.ema26,
                                color: "var(--color-dash-blue)",
                              },
                            ]
                          : []),
                        ...bollingerOverlays,
                      ]}
                    />
                  </div>
                  <p className="mt-2 text-xs text-dash-muted">
                    Hover or use the arrow keys to inspect a day — open, high,
                    low, close and volume.
                  </p>
                </div>
              )}
              {history.stale && (
                <p className="mt-3 text-xs text-dash-warning">
                  Showing the last cached history from{" "}
                  {formatFetchedAt(history.fetchedAt)}. The latest bars may be
                  missing.
                </p>
              )}
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <MiniStat
                  label="Latest close"
                  value={
                    latestBar ? formatPrice(latestBar.close, currency) : "–"
                  }
                />
                <MiniStat
                  label="Latest volume"
                  value={
                    latestBar?.volume !== null &&
                    latestBar?.volume !== undefined
                      ? volumeFormat.format(latestBar.volume)
                      : "–"
                  }
                />
                <MiniStat
                  label="SMA 20"
                  value={
                    latestSma20 !== null
                      ? formatPrice(latestSma20, currency)
                      : "Needs 20 days"
                  }
                />
                <MiniStat
                  label="SMA 50"
                  value={
                    latestSma50 !== null
                      ? formatPrice(latestSma50, currency)
                      : "Needs 50 days"
                  }
                />
                <MiniStat
                  label="EMA 12"
                  value={
                    latestEma12 !== null
                      ? formatPrice(latestEma12, currency)
                      : "Needs 12 days"
                  }
                />
                <MiniStat
                  label="EMA 26"
                  value={
                    latestEma26 !== null
                      ? formatPrice(latestEma26, currency)
                      : "Needs 26 days"
                  }
                />
                <MiniStat
                  label="%B (Bollinger)"
                  value={
                    latestPercentB !== null
                      ? latestPercentB.toFixed(2)
                      : "Needs 20 days"
                  }
                />
                <MiniStat
                  label="Bollinger reading"
                  value={bollingerReading(latestPercentB)}
                />
              </div>
              <p className="mt-4 text-xs leading-5 text-dash-muted">
                SMA 20 and SMA 50 are the average closes of the last 20 and 50
                trading days. A price above its average is in an uptrend against
                that window, below it in a downtrend. When the shorter average
                (20) sits above the longer one (50), the recent trend is
                stronger than the longer-term one. EMA 12 and EMA 26 are the
                same idea but weight recent days more heavily, so they react
                faster; the 12-day EMA above the 26-day EMA points the same way
                as a rising MACD. The EMAs are not drawn on the chart. They are
                the two lines whose difference is the MACD below. Bollinger
                Bands (20, 2) draw the 20-day average with two lines two
                standard deviations either side of it; the bands widen when the
                price moves more and narrow when it calms down. %B says where
                the latest close sits inside them — 1 is the upper band, 0 the
                lower band, 0.5 the middle. A %B outside 0–1 means the price is
                beyond a band, which describes volatility, not a direction.
              </p>
              {/* Groww Phase 3 G7 — today's volume vs the 20-day average
                  from the history bars on screen. */}
              <div className="mt-6">
                <h3 className="text-sm font-medium">Volume comparison</h3>
                {volumeComparison ? (
                  <>
                    <div className="mt-3">
                      <VolumeComparisonChart
                        today={volumeComparison.today}
                        average={volumeComparison.average}
                        days={volumeComparison.days}
                      />
                    </div>
                    <p className="mt-2 text-xs leading-5 text-dash-muted">
                      Today&apos;s volume{" "}
                      {volumeFormat.format(volumeComparison.today)} vs the{" "}
                      {volumeComparison.days}-day average{" "}
                      {volumeFormat.format(
                        Math.round(volumeComparison.average),
                      )}{" "}
                      —{" "}
                      {formatPercent(
                        ((volumeComparison.today - volumeComparison.average) /
                          volumeComparison.average) *
                          100,
                      )}{" "}
                      {volumeComparison.today >= volumeComparison.average
                        ? "above"
                        : "below"}{" "}
                      average. The average covers the {volumeComparison.days}{" "}
                      trading day
                      {volumeComparison.days === 1 ? "" : "s"} before today in
                      this range.
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-dash-muted">
                    Volume comparison needs at least two days of history with
                    volume — not available for this range.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-dash-muted">
              No price history is available for this symbol in this range. It
              may be newly listed.
            </p>
          )}
        </section>

        <StockSnapshot
          profile={profile}
          bars={history?.bars ?? []}
          loading={loadingHistory}
          unavailable={Boolean(historyError)}
        />
      </div>

      {/* Groww Phase 2 G2 — compact latest-quarter strip under 02 · The
          numbers: revenue, net profit and EPS with their YoY moves, or
          an honest "unavailable" line when Yahoo reports no results. */}
      <section
        aria-label="Latest quarter results"
        className="dash-panel fin-latest-quarter mt-4"
      >
        {loadingFinancials ? (
          <p role="status" className="text-sm text-dash-muted">
            Loading latest results…
          </p>
        ) : financialsError ? (
          <p role="alert" className="text-sm text-dash-red">
            {financialsError}
          </p>
        ) : latestQuarter ? (
          <dl className="fin-latest-quarter-stats">
            <div className="fin-latest-quarter-label">
              <dt>Latest quarter</dt>
              <dd>{latestQuarter.label}</dd>
            </div>
            <div>
              <dt>Revenue</dt>
              <dd>
                {latestQuarter.revenue !== null
                  ? formatCompact(latestQuarter.revenue, financialsCurrency)
                  : "–"}
                {latestQuarter.revenueYoY !== null && (
                  <span
                    className={`ml-2 font-mono text-xs font-medium ${latestQuarter.revenueYoY >= 0 ? "market-positive" : "market-negative"}`}
                  >
                    {formatPercent(latestQuarter.revenueYoY)} YoY
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Net profit</dt>
              <dd>
                {latestQuarter.netIncome !== null
                  ? formatCompact(latestQuarter.netIncome, financialsCurrency)
                  : "–"}
                {latestQuarter.profitYoY !== null && (
                  <span
                    className={`ml-2 font-mono text-xs font-medium ${latestQuarter.profitYoY >= 0 ? "market-positive" : "market-negative"}`}
                  >
                    {formatPercent(latestQuarter.profitYoY)} YoY
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>EPS</dt>
              <dd>
                {latestQuarter.eps !== null
                  ? formatPrice(latestQuarter.eps, financialsCurrency)
                  : "–"}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-dash-muted">
            Latest results unavailable — no quarterly financials from Yahoo for
            this stock.
          </p>
        )}
      </section>

      <p className="fv4-section-num mt-10">
        <strong>03</strong>
        <span>Technicals</span>
      </p>
      <div id="technicals" className="mt-4">
        {!loadingHistory &&
        !historyError &&
        history &&
        history.bars.length > 0 ? (
          <>
            <section
              aria-label="Technical indicators"
              className="grid gap-4 xl:grid-cols-2"
            >
              <article className="dash-panel">
                <PanelHeading icon="target" title="RSI (14)" />
                <div className="mt-4">
                  <RsiChart values={indicators.rsi14} dates={dates} />
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <MiniStat
                    label="Latest RSI"
                    value={latestRsi !== null ? latestRsi.toFixed(1) : "–"}
                  />
                  <MiniStat label="Reading" value={rsiReading(latestRsi)} />
                </div>
                <p className="mt-4 text-xs leading-5 text-dash-muted">
                  RSI compares recent gains to recent losses over 14 trading
                  days. The 30/70 bands are the standard textbook levels. They
                  describe momentum, not a buy or sell instruction.
                </p>
              </article>
              <article className="dash-panel">
                <PanelHeading icon="chart" title="MACD (12, 26, 9)" />
                <div className="mt-4">
                  <MacdChart values={indicators.macd} dates={dates} />
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                  <MiniStat
                    label="MACD"
                    value={latestMacd ? latestMacd.macd.toFixed(2) : "–"}
                  />
                  <MiniStat
                    label="Signal"
                    value={latestMacd ? latestMacd.signal.toFixed(2) : "–"}
                  />
                  <MiniStat
                    label="Histogram"
                    value={latestMacd ? latestMacd.histogram.toFixed(2) : "–"}
                  />
                </div>
                <p className="mt-4 text-xs leading-5 text-dash-muted">
                  MACD is the 12-day EMA minus the 26-day EMA; the signal line
                  is its 9-day EMA. The histogram shows MACD minus signal. EMAs
                  are seeded with the SMA of their first period.
                </p>
              </article>
              {/* Groww Phase 4 G21 — Stochastic (14, 3, 3), same SVG
                  style as the RSI chart: 0–100 scale, 20/80 bands, %K
                  over its %D average. */}
              <article className="dash-panel">
                <PanelHeading icon="chart" title="Stochastic (14, 3, 3)" />
                <div className="mt-4">
                  <StochasticChart
                    k={stochastic.k}
                    d={stochastic.d}
                    dates={dates}
                  />
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                  <MiniStat
                    label="Latest %K"
                    value={
                      latestStochK !== null ? latestStochK.toFixed(1) : "–"
                    }
                  />
                  <MiniStat
                    label="Latest %D"
                    value={
                      latestStochD !== null ? latestStochD.toFixed(1) : "–"
                    }
                  />
                  <MiniStat
                    label="Reading"
                    value={stochasticReading(latestStochK)}
                  />
                </div>
                <p className="mt-4 text-xs leading-5 text-dash-muted">
                  Stochastic compares the latest close to the high–low range of
                  the last 14 trading days: %K is near 100 when the close sits
                  at the top of that range, near 0 at the bottom. %K is smoothed
                  over 3 days and %D is the 3-day average of %K. The 20/80 bands
                  are the standard textbook levels. They describe momentum, not
                  a buy or sell instruction.
                </p>
              </article>
            </section>
            {/* Groww Phase 3 G7 — Classic Pivot support/resistance,
              computed locally from the previous trading day's H/L/C
              (see classicPivotLevels above). The current price is marked
              against the pivot and the level nearest to it is tagged. */}
            {pivotLevels && pivotBasis && (
              <section
                aria-label="Support and resistance"
                className="dash-panel mt-4"
              >
                <PanelHeading
                  icon="target"
                  title="Support & resistance (Classic Pivot)"
                />
                <p className="mt-2 text-xs leading-5 text-dash-muted">
                  Based on {formatFilingDate(pivotBasis.date)}&apos;s high{" "}
                  {formatPrice(pivotBasis.high, currency)}, low{" "}
                  {formatPrice(pivotBasis.low, currency)} and close{" "}
                  {formatPrice(pivotBasis.close, currency)}. Pivot = (high + low
                  + close) ÷ 3; resistance sits above it, support below it.
                  {profile?.price != null &&
                    ` Current price ${formatPrice(profile.price, currency)} sits ${
                      profile.price >= pivotLevels.pivot ? "above" : "below"
                    } the pivot by ${formatPercent(
                      (Math.abs(profile.price - pivotLevels.pivot) /
                        pivotLevels.pivot) *
                        100,
                    )}.`}
                </p>
                <div
                  className="stock-table-scroll mt-3"
                  tabIndex={0}
                  role="region"
                  aria-label="Pivot support and resistance table, scrollable"
                >
                  <table className="stock-table">
                    <thead>
                      <tr>
                        <th scope="col">Level</th>
                        <th scope="col">Price</th>
                        <th scope="col">vs current price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pivotRows.map((row) => (
                        <tr
                          key={row.level}
                          className={
                            row.level === "Pivot" ? "peer-current" : undefined
                          }
                        >
                          <td>
                            <strong>{row.level}</strong>
                            {nearestPivotLevel?.level === row.level && (
                              <span className="ml-2 rounded-md bg-dash-raised px-2 py-0.5 text-[11px] text-dash-muted">
                                Nearest to price
                              </span>
                            )}
                          </td>
                          <td>{formatPrice(row.value, currency)}</td>
                          <td>
                            {profile?.price != null && profile.price > 0
                              ? formatPercent(
                                  ((row.value - profile.price) /
                                    profile.price) *
                                    100,
                                )
                              : "–"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs leading-5 text-dash-muted">
                  Pivots are a textbook reference from yesterday&apos;s range,
                  not a prediction — the price crosses them freely. Levels are
                  computed from the history already on this page.
                </p>
              </section>
            )}
          </>
        ) : (
          <p className="dash-panel text-sm text-dash-muted">
            {loadingHistory
              ? "Updating technical indicators..."
              : "Technical indicators need price history for the selected range."}
          </p>
        )}
      </div>

      <section aria-label="Analyst view" className="dash-panel mt-10">
        <p className="fv4-section-num">
          <strong>04</strong>
          <span>Analyst view</span>
        </p>
        {!hasAnalystData ? (
          <p className="mt-4 text-sm leading-6 text-dash-muted">
            No analyst data from Yahoo for this stock. Yahoo&apos;s analyst
            coverage for this symbol is thin or absent, so no price target,
            upside, or Buy / Hold / Sell counts are shown here — none are
            invented. The peer comparison and the signals summary in the
            Overview tab below are computed from prices and fundamentals.
          </p>
        ) : (
          <>
            {hasAnalystTargets && (
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <MiniStat
                  label="Low target"
                  value={
                    fundamentals?.targetLowPrice != null
                      ? formatPrice(fundamentals.targetLowPrice, currency)
                      : "–"
                  }
                />
                <MiniStat
                  label="Median target"
                  value={
                    fundamentals?.targetMedianPrice != null
                      ? formatPrice(fundamentals.targetMedianPrice, currency)
                      : "–"
                  }
                />
                <MiniStat
                  label="High target"
                  value={
                    fundamentals?.targetHighPrice != null
                      ? formatPrice(fundamentals.targetHighPrice, currency)
                      : "–"
                  }
                />
              </div>
            )}
            {analystUpsidePercent !== null &&
              profile !== null &&
              profile.price !== null && (
                <p className="mt-3 text-sm leading-6">
                  <span className="text-dash-muted">
                    Current price {formatPrice(profile.price, currency)} vs the
                    median target{" "}
                    {fundamentals?.targetMedianPrice != null
                      ? formatPrice(fundamentals.targetMedianPrice, currency)
                      : "–"}
                    :{" "}
                  </span>
                  <span
                    className={
                      analystUpsidePercent >= 0
                        ? "font-medium market-positive"
                        : "font-medium market-negative"
                    }
                  >
                    {formatPercent(analystUpsidePercent)} implied upside to the
                    median target
                  </span>
                </p>
              )}
            {fundamentals?.targetMeanPrice != null && (
              <p className="mt-2 text-xs text-dash-muted">
                Mean target{" "}
                {formatPrice(fundamentals.targetMeanPrice, currency)}.
              </p>
            )}
            {analystTrend !== null && analystTrendTotal > 0 && (
              <div className="mt-6">
                <h3 className="text-sm font-medium">Consensus</h3>
                <div
                  role="img"
                  aria-label={`Analyst recommendations: ${analystTrend.strongBuy} strong buy, ${analystTrend.buy} buy, ${analystTrend.hold} hold, ${analystTrend.sell} sell, ${analystTrend.strongSell} strong sell`}
                  className="mt-3 flex w-full overflow-hidden rounded-md"
                >
                  {(
                    [
                      [
                        "Strong Buy",
                        analystTrend.strongBuy,
                        "var(--color-dash-accent)",
                      ],
                      [
                        "Buy",
                        analystTrend.buy,
                        "color-mix(in srgb, var(--color-dash-accent) 55%, transparent)",
                      ],
                      ["Hold", analystTrend.hold, "var(--color-dash-muted)"],
                      [
                        "Sell",
                        analystTrend.sell,
                        "color-mix(in srgb, var(--color-dash-red) 55%, transparent)",
                      ],
                      [
                        "Strong Sell",
                        analystTrend.strongSell,
                        "var(--color-dash-red)",
                      ],
                    ] as const
                  ).map(
                    ([label, count, background]) =>
                      count > 0 && (
                        <div
                          key={label}
                          title={`${label}: ${count}`}
                          aria-hidden="true"
                          className="h-3 min-w-1 shrink-0"
                          style={{ flexGrow: count, background }}
                        />
                      ),
                  )}
                </div>
                <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-dash-muted">
                  {(
                    [
                      ["Strong Buy", analystTrend.strongBuy],
                      ["Buy", analystTrend.buy],
                      ["Hold", analystTrend.hold],
                      ["Sell", analystTrend.sell],
                      ["Strong Sell", analystTrend.strongSell],
                    ] as const
                  ).map(([label, count]) => (
                    <li key={label}>
                      {label}: <strong>{count}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(fundamentals?.recommendationKey != null ||
              fundamentals?.recommendationMean != null ||
              fundamentals?.numberOfAnalystOpinions != null) && (
              <p className="mt-4 text-sm leading-6 text-dash-muted">
                {fundamentals.recommendationKey != null && (
                  <>
                    Consensus: <strong>{fundamentals.recommendationKey}</strong>
                    {". "}
                  </>
                )}
                {fundamentals.recommendationMean != null &&
                  `${fundamentals.recommendationMean.toFixed(1)} on a 1–5 scale. `}
                {fundamentals.numberOfAnalystOpinions != null &&
                  `Based on ${fundamentals.numberOfAnalystOpinions} analyst${fundamentals.numberOfAnalystOpinions === 1 ? "" : "s"}. `}
                {analystTrend !== null &&
                  `Latest recommendation period: ${analystTrend.period}.`}
              </p>
            )}
            <p className="mt-3 text-xs text-dash-muted">
              Targets and recommendations come from Yahoo Finance and reflect
              analyst estimates, not FinVerse advice.
            </p>
          </>
        )}
      </section>

      <div className="stock-research-grid mt-4">
        {/* Groww Phase 2 G2 + G14 — "05 · Financials": quarterly/annual
            results (revenue bars + net-profit line, results table) and
            the earnings-surprise sub-table. Always visible, like
            sections 01–04; the tabbed News / Filings & events panels
            below are renumbered 06 / 07. */}
        <section
          aria-label="Financials"
          className="dash-panel stock-research-wide"
        >
          <p className="fv4-section-num">
            <strong>05</strong>
            <span>Financials</span>
          </p>
          {loadingFinancials ? (
            <p role="status" className="mt-4 text-sm text-dash-muted">
              Loading financials…
            </p>
          ) : financialsError ? (
            <div className="mt-4">
              <p role="alert" className="text-sm text-dash-red">
                {financialsError}
              </p>
              <button
                className="dash-small-button mt-4"
                onClick={retryFinancials}
              >
                Try again
              </button>
            </div>
          ) : !financials || !hasFinancials ? (
            <div className="fv4-empty mt-4">
              <p className="text-sm">
                Financial results are unavailable for this stock.
              </p>
              <p className="mt-2 text-xs leading-5">
                Yahoo Finance reports no quarterly or annual results for this
                symbol, so no revenue, profit, margin, or earnings-surprise
                figures are shown here — none are invented.
              </p>
            </div>
          ) : (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <div
                  className="surface-inset flex gap-1 rounded-lg border p-1"
                  role="group"
                  aria-label="Results period"
                >
                  {(["quarterly", "annual"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`rounded-md px-3 py-1 text-xs font-medium ${
                        financialsPeriod === option
                          ? "bg-dash-raised text-dash-text"
                          : "text-dash-muted"
                      }`}
                      aria-pressed={financialsPeriod === option}
                      onClick={() => setFinancialsPeriod(option)}
                    >
                      {option === "quarterly" ? "Quarterly" : "Annual"}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-dash-muted">
                  {financialsPeriod === "quarterly"
                    ? "Last 4 quarters"
                    : "Last 4 fiscal years"}
                  {financials.asOf
                    ? ` · as of ${formatFetchedAt(financials.asOf)}`
                    : ""}
                  {financials.stale &&
                    " · Showing cached results — the latest figures may be missing."}
                </p>
              </div>
              {latestPeriod &&
                (latestPeriod.revenue !== null ||
                  latestPeriod.netIncome !== null) && (
                  <p className="fin-callouts mt-4">
                    {latestPeriod.revenue !== null && (
                      <>
                        <span className="text-dash-muted">Revenue </span>
                        <strong>
                          {formatCompact(
                            latestPeriod.revenue,
                            financialsCurrency,
                          )}
                        </strong>
                        {latestPeriod.revenueYoY !== null && (
                          <span
                            className={`font-medium ${latestPeriod.revenueYoY >= 0 ? "market-positive" : "market-negative"}`}
                          >
                            , {formatPercent(latestPeriod.revenueYoY)} YoY
                          </span>
                        )}
                        {latestPeriod.netIncome !== null && "; "}
                      </>
                    )}
                    {latestPeriod.netIncome !== null && (
                      <>
                        <span className="text-dash-muted">Profit </span>
                        <strong>
                          {formatCompact(
                            latestPeriod.netIncome,
                            financialsCurrency,
                          )}
                        </strong>
                        {latestPeriod.profitYoY !== null && (
                          <span
                            className={`font-medium ${latestPeriod.profitYoY >= 0 ? "market-positive" : "market-negative"}`}
                          >
                            , {formatPercent(latestPeriod.profitYoY)} YoY
                          </span>
                        )}
                      </>
                    )}
                    <span className="text-dash-muted">
                      {" "}
                      · {latestPeriod.label}
                    </span>
                  </p>
                )}
              <div className="mt-4">
                <FinancialsChart
                  periods={displayPeriods}
                  currency={financialsCurrency}
                />
              </div>
              <div
                className="stock-table-scroll mt-4"
                tabIndex={0}
                role="region"
                aria-label="Results table, scrollable"
              >
                <table className="stock-table">
                  <thead>
                    <tr>
                      <th scope="col">Results</th>
                      {displayPeriods.map((period) => (
                        <th key={period.label} scope="col">
                          {period.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <strong>Revenue</strong>
                      </td>
                      {displayPeriods.map((period) => (
                        <td key={period.label} data-label={period.label}>
                          {period.revenue !== null
                            ? formatCompact(period.revenue, financialsCurrency)
                            : "–"}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>
                        <strong>Net profit</strong>
                      </td>
                      {displayPeriods.map((period) => (
                        <td key={period.label} data-label={period.label}>
                          {period.netIncome !== null
                            ? formatCompact(
                                period.netIncome,
                                financialsCurrency,
                              )
                            : "–"}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>
                        <strong>Operating margin</strong>
                      </td>
                      {displayPeriods.map((period) => (
                        <td key={period.label} data-label={period.label}>
                          {period.operatingMargin !== null
                            ? formatPercent(period.operatingMargin * 100, false)
                            : "–"}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>
                        <strong>Net margin</strong>
                      </td>
                      {displayPeriods.map((period) => (
                        <td key={period.label} data-label={period.label}>
                          {period.netMargin !== null
                            ? formatPercent(period.netMargin * 100, false)
                            : "–"}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td>
                        <strong>EPS</strong>
                      </td>
                      {displayPeriods.map((period) => (
                        <td key={period.label} data-label={period.label}>
                          {period.eps !== null
                            ? formatPrice(period.eps, financialsCurrency)
                            : "–"}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
              {balanceSheetView && (
                <StatementTable
                  title="Balance sheet"
                  periods={balanceSheetView.periods}
                  rows={[
                    {
                      label: "Total assets",
                      values: balanceSheetView.periods.map(
                        (period) => period.totalAssets,
                      ),
                    },
                    {
                      label: "Total liabilities",
                      values: balanceSheetView.periods.map(
                        (period) => period.totalLiabilities,
                      ),
                    },
                    {
                      label: "Total debt",
                      values: balanceSheetView.periods.map(
                        (period) => period.totalDebt,
                      ),
                    },
                    {
                      label: "Cash & equivalents",
                      values: balanceSheetView.periods.map(
                        (period) => period.cashAndEquivalents,
                      ),
                    },
                    {
                      label: "Stockholders' equity",
                      values: balanceSheetView.periods.map(
                        (period) => period.stockholdersEquity,
                      ),
                    },
                  ]}
                  currency={financialsCurrency}
                  viewNote={
                    balanceSheetView.view !== financialsPeriod
                      ? `(${balanceSheetView.view} figures — no ${financialsPeriod} data reported)`
                      : undefined
                  }
                />
              )}
              {cashFlowView && (
                <StatementTable
                  title="Cash flow"
                  periods={cashFlowView.periods}
                  rows={[
                    {
                      label: "Operating cash flow",
                      values: cashFlowView.periods.map(
                        (period) => period.operatingCashFlow,
                      ),
                    },
                    {
                      label: "Free cash flow",
                      values: cashFlowView.periods.map(
                        (period) => period.freeCashFlow,
                      ),
                    },
                    {
                      label: "Capital expenditure",
                      values: cashFlowView.periods.map(
                        (period) => period.capitalExpenditure,
                      ),
                    },
                  ]}
                  currency={financialsCurrency}
                  viewNote={
                    cashFlowView.view !== financialsPeriod
                      ? `(${cashFlowView.view} figures — no ${financialsPeriod} data reported)`
                      : undefined
                  }
                />
              )}
              {!balanceSheetView && !cashFlowView && (
                <p className="mt-4 text-xs leading-5 text-dash-muted">
                  Statements unavailable for this stock — balance-sheet and
                  cash-flow tables need statement data Yahoo does not report for
                  this symbol.
                </p>
              )}
              <h3 className="mt-6 text-sm font-medium">Earnings surprise</h3>
              {financials.surprise.length === 0 ? (
                <p className="mt-2 text-sm text-dash-muted">
                  No earnings-surprise data from Yahoo for this stock — no EPS
                  actuals or estimates to compare.
                </p>
              ) : (
                <>
                  {surpriseBeats.defined > 0 && (
                    <p className="mt-2 text-sm leading-6">
                      Beat{" "}
                      <strong>
                        {surpriseBeats.beats} of last {surpriseBeats.defined}{" "}
                        quarters
                      </strong>
                    </p>
                  )}
                  <div
                    className="stock-table-scroll mt-3"
                    tabIndex={0}
                    role="region"
                    aria-label="Earnings surprise table, scrollable"
                  >
                    <table className="stock-table">
                      <thead>
                        <tr>
                          <th scope="col">Quarter</th>
                          <th scope="col">EPS actual</th>
                          <th scope="col">EPS estimate</th>
                          <th scope="col">Surprise</th>
                        </tr>
                      </thead>
                      <tbody>
                        {financials.surprise.map((entry) => (
                          <tr key={entry.label}>
                            <td>
                              <strong>{entry.label}</strong>
                            </td>
                            <td data-label="EPS actual">
                              {entry.epsActual !== null
                                ? formatPrice(
                                    entry.epsActual,
                                    financialsCurrency,
                                  )
                                : "–"}
                            </td>
                            <td data-label="EPS estimate">
                              {entry.epsEstimate !== null
                                ? formatPrice(
                                    entry.epsEstimate,
                                    financialsCurrency,
                                  )
                                : "–"}
                            </td>
                            <td data-label="Surprise">
                              {entry.surprisePct === null ? (
                                "–"
                              ) : (
                                <>
                                  <span
                                    className={`font-medium ${entry.surprisePct >= 0 ? "market-positive" : "market-negative"}`}
                                  >
                                    {formatPercent(entry.surprisePct)}
                                  </span>{" "}
                                  <span
                                    className={`fin-surprise-chip ${entry.surprisePct > 0 ? "fin-surprise-chip--beat" : entry.surprisePct < 0 ? "fin-surprise-chip--miss" : "fin-surprise-chip--inline"}`}
                                  >
                                    {entry.surprisePct > 0
                                      ? "Beat"
                                      : entry.surprisePct < 0
                                        ? "Miss"
                                        : "In line"}
                                  </span>
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              <p className="mt-3 text-xs leading-5 text-dash-muted">
                Results and EPS estimates come from Yahoo Finance. A beat means
                reported EPS came in above the estimate; a miss means below it.
              </p>
            </>
          )}
          {/* Groww Phase 4 G22 — Valuation history: P/E over the
              last 5 years (quarterly points) with the current-P/E
              marker and the 5-year median. It sits in section 05 but
              outside the results branch: it has its own data source
              and its own empty state, so it still renders when Yahoo
              reports no quarterly results. The points are DERIVED
              from price ÷ TTM EPS — Yahoo reports no trailing-P/E
              history — and the chart says so; nothing is presented
              as a reported series. */}
          <h3 className="mt-8 text-sm font-medium">Valuation history</h3>
          {loadingValuation ? (
            <p role="status" className="mt-2 text-sm text-dash-muted">
              Loading valuation history…
            </p>
          ) : valuationError ? (
            <div className="mt-2">
              <p role="alert" className="text-sm text-dash-red">
                {valuationError}
              </p>
              <button
                className="dash-small-button mt-4"
                onClick={retryValuation}
              >
                Try again
              </button>
            </div>
          ) : !valuation ||
            valuation.unavailable ||
            valuation.points.length === 0 ? (
            <div className="fv4-empty mt-2">
              <p className="text-sm">
                P/E history is unavailable for this stock.
              </p>
              <p className="mt-2 text-xs leading-5">
                Yahoo Finance reports no usable EPS series for this symbol, so
                no valuation history is shown here — none is invented. The
                current trailing P/E, when reported, is still in the
                Fundamentals panel above.
              </p>
            </div>
          ) : (
            <>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <MiniStat
                  label="Current P/E"
                  value={
                    valuation.currentPe !== null
                      ? valuation.currentPe.toFixed(2)
                      : "–"
                  }
                />
                <MiniStat
                  label="5-year median P/E"
                  value={
                    valuation.medianPe !== null
                      ? valuation.medianPe.toFixed(2)
                      : "–"
                  }
                />
              </div>
              <div className="mt-4">
                <ValuationChart
                  points={valuation.points}
                  medianPe={valuation.medianPe}
                  currentPe={valuation.currentPe}
                />
              </div>
              <p className="mt-3 text-xs leading-5 text-dash-muted">
                Derived from price ÷ TTM EPS: each point is the close on (or
                nearest trading day before) a fiscal quarter end divided by the
                trailing-twelve-month diluted EPS for that quarter. Yahoo
                reports no trailing-P/E history, so these points are derived,
                not reported.{" "}
                {valuation.currentPeAsOf
                  ? `Current P/E as of ${formatFilingDate(valuation.currentPeAsOf)}. `
                  : ""}
                {valuation.stale &&
                  "Showing cached valuation — the latest figures may be missing."}
              </p>
            </>
          )}
        </section>

        {tab === "overview" && (
          <>
            <section
              id="fundamentals"
              aria-label="Fundamentals"
              className="dash-panel stock-research-wide"
            >
              <PanelHeading icon="file" title="Fundamentals" />
              {loadingProfile ? (
                <p role="status" className="mt-4 text-sm text-dash-muted">
                  Loading fundamentals…
                </p>
              ) : !profile?.fundamentalsAvailable || !fundamentals ? (
                <p className="mt-4 text-sm text-dash-muted">
                  Fundamentals are unavailable right now. Check the price and
                  history panels for their latest available data.
                </p>
              ) : (
                <>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <TippedStat
                      label="Sector"
                      value={fundamentals.sector ?? "–"}
                      tip="The broad business area this company belongs to."
                    />
                    <TippedStat
                      label="Industry"
                      value={fundamentals.industry ?? "–"}
                      tip="The narrower line of business inside its sector."
                    />
                    <TippedStat
                      label="Market cap"
                      value={
                        fundamentals.marketCap !== null
                          ? formatCompact(fundamentals.marketCap, currency)
                          : "–"
                      }
                      tip="What the whole company is worth at the current price — price × shares outstanding."
                    />
                    <TippedStat
                      label="Trailing P/E"
                      value={
                        fundamentals.trailingPE !== null
                          ? fundamentals.trailingPE.toFixed(2)
                          : "–"
                      }
                      tip="Price divided by the last twelve months of earnings per share. Higher means the market pays more for each rupee of past profit."
                    />
                    <TippedStat
                      label="Forward P/E"
                      value={
                        fundamentals.forwardPE !== null
                          ? fundamentals.forwardPE.toFixed(2)
                          : "–"
                      }
                      tip="Price divided by forecast earnings per share. It uses analysts' estimates, not reported profit."
                    />
                    <TippedStat
                      label="Dividend yield"
                      value={
                        fundamentals.dividendYield !== null
                          ? formatPercent(
                              fundamentals.dividendYield * 100,
                              false,
                            )
                          : "–"
                      }
                      tip="The last year's dividend per share as a share of the current price — the cash return if the dividend holds."
                    />
                    <TippedStat
                      label="52-week high"
                      value={
                        fundamentals.fiftyTwoWeekHigh !== null
                          ? formatPrice(fundamentals.fiftyTwoWeekHigh, currency)
                          : "–"
                      }
                      tip="The highest price in the last year."
                    />
                    <TippedStat
                      label="52-week low"
                      value={
                        fundamentals.fiftyTwoWeekLow !== null
                          ? formatPrice(fundamentals.fiftyTwoWeekLow, currency)
                          : "–"
                      }
                      tip="The lowest price in the last year."
                    />
                  </div>
                  <h3 className="mt-6 text-xs font-medium text-dash-muted">
                    Deeper fundamentals
                  </h3>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <TippedStat
                      label="Book value"
                      value={
                        fundamentals.bookValue !== null
                          ? formatPrice(fundamentals.bookValue, currency)
                          : "–"
                      }
                      tip="Net assets per share — what shareholders would own if everything were sold at book value."
                    />
                    <TippedStat
                      label="Price / book"
                      value={
                        fundamentals.priceToBook !== null
                          ? fundamentals.priceToBook.toFixed(2)
                          : "–"
                      }
                      tip="Price divided by book value per share. Above 1 means the market values the company above its net assets."
                    />
                    <TippedStat
                      label="Return on equity"
                      value={
                        fundamentals.returnOnEquity !== null
                          ? formatPercent(
                              fundamentals.returnOnEquity * 100,
                              false,
                            )
                          : "–"
                      }
                      tip="Profit as a share of shareholders' equity — how hard the company's own money works."
                    />
                    <TippedStat
                      label="Debt / equity"
                      value={
                        fundamentals.debtToEquity !== null
                          ? fundamentals.debtToEquity.toFixed(2)
                          : "–"
                      }
                      tip="Total debt divided by equity. Higher means more borrowing relative to shareholder money."
                    />
                    <TippedStat
                      label="Revenue growth"
                      value={
                        fundamentals.revenueGrowth !== null
                          ? formatPercent(
                              fundamentals.revenueGrowth * 100,
                              false,
                            )
                          : "–"
                      }
                      tip="How fast sales grew versus the same period last year."
                    />
                    <TippedStat
                      label="Earnings growth"
                      value={
                        fundamentals.earningsGrowth !== null
                          ? formatPercent(
                              fundamentals.earningsGrowth * 100,
                              false,
                            )
                          : "–"
                      }
                      tip="How fast profit grew versus the same period last year."
                    />
                    <TippedStat
                      label="Payout ratio"
                      value={
                        fundamentals.payoutRatio !== null
                          ? formatPercent(fundamentals.payoutRatio * 100, false)
                          : "–"
                      }
                      tip="The share of earnings paid out as dividends. The rest stays in the company."
                    />
                    <TippedStat
                      label="Beta"
                      value={
                        fundamentals.beta !== null
                          ? fundamentals.beta.toFixed(2)
                          : "–"
                      }
                      tip="How much the stock typically moves when the market moves 1%. Above 1 means more volatile than the market."
                    />
                    <TippedStat
                      label="Shares outstanding"
                      value={
                        fundamentals.sharesOutstanding !== null
                          ? volumeFormat.format(fundamentals.sharesOutstanding)
                          : "–"
                      }
                      tip="Total shares in issue. Price × this number is the market cap."
                    />
                    <TippedStat
                      label="EPS (TTM)"
                      value={
                        fundamentals.trailingEps != null
                          ? formatPrice(fundamentals.trailingEps, currency)
                          : "–"
                      }
                      tip="Reported earnings per share over the last twelve months."
                    />
                    <TippedStat
                      label="Forward EPS"
                      value={
                        fundamentals.forwardEps != null
                          ? formatPrice(fundamentals.forwardEps, currency)
                          : "–"
                      }
                      tip="Forecast earnings per share, from analysts' estimates — not reported profit."
                    />
                    <TippedStat
                      label="PEG"
                      value={
                        fundamentals.pegRatio != null
                          ? fundamentals.pegRatio.toFixed(2)
                          : "–"
                      }
                      tip="Price-to-earnings-to-growth — the P/E divided by expected earnings growth. Below 1 can mean the price is low for its growth."
                    />
                    <TippedStat
                      label="50-day average"
                      value={
                        fundamentals.fiftyDayAverage != null
                          ? `${formatPrice(fundamentals.fiftyDayAverage, currency)}${priceVs50Day !== null ? ` (${formatPercent(priceVs50Day)} vs 50D)` : ""}`
                          : "–"
                      }
                      tip="The average closing price over the last 50 trading days. A current price above it points to a recent uptrend."
                    />
                    <TippedStat
                      label="200-day average"
                      value={
                        fundamentals.twoHundredDayAverage != null
                          ? `${formatPrice(fundamentals.twoHundredDayAverage, currency)}${priceVs200Day !== null ? ` (${formatPercent(priceVs200Day)} vs 200D)` : ""}`
                          : "–"
                      }
                      tip="The average closing price over the last 200 trading days. A current price above it points to a longer-term uptrend."
                    />
                    <TippedStat
                      label="Price / sales"
                      value={
                        fundamentals.priceToSalesTrailing12Months != null
                          ? fundamentals.priceToSalesTrailing12Months.toFixed(2)
                          : "–"
                      }
                      tip="Price divided by sales per share over the last twelve months. Lower means the market pays less for each rupee of sales."
                    />
                  </div>
                </>
              )}
            </section>
            <section aria-label="Peer comparison" className="dash-panel">
              <PanelHeading icon="pie" title="Peer comparison" />
              {peersError ? (
                <p role="alert" className="mt-4 text-sm text-dash-red">
                  {peersError}
                </p>
              ) : !peers ? (
                <p role="status" className="mt-4 text-sm text-dash-muted">
                  Loading peers…
                </p>
              ) : peers.peers.length === 0 ? (
                <p className="mt-4 text-sm text-dash-muted">
                  No same-sector peers in the NIFTY 50 universe
                  {peers.sector ? ` for ${peers.sector}` : ""}. Peer comparison
                  needs the stock to sit in a sector with other NIFTY 50 names.
                </p>
              ) : (
                <>
                  <p className="mt-2 text-xs text-dash-muted">
                    Sector: {peers.sector ?? "Unknown"} · {peers.sectorSource} ·
                    as of {formatFetchedAt(peers.asOf)}
                  </p>
                  <div
                    className="stock-table-scroll mt-3"
                    tabIndex={0}
                    role="region"
                    aria-label="Peer comparison table, scrollable"
                  >
                    <table className="stock-table">
                      <thead>
                        <tr>
                          {[
                            "Stock",
                            "Price",
                            "1-year",
                            "P/E",
                            "P/B",
                            "ROE",
                            "Div yield",
                            "Market cap",
                            "52-week range",
                          ].map((label) => (
                            <th key={label} scope="col">
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[peers.current, ...peers.peers].map((row) => (
                          <tr
                            key={row.symbol}
                            className={
                              row.symbol === symbol ? "peer-current" : undefined
                            }
                          >
                            <td>
                              <strong>{row.symbol}</strong>
                              {row.symbol === symbol && (
                                <span className="ml-2 rounded-md bg-dash-raised px-2 py-0.5 text-[11px] text-dash-muted">
                                  This stock
                                </span>
                              )}
                              <small>{row.name}</small>
                            </td>
                            <td>
                              {row.price !== null
                                ? formatPrice(row.price, currency)
                                : "–"}
                            </td>
                            <td>
                              {row.change1yPercent !== null
                                ? formatPercent(row.change1yPercent)
                                : "–"}
                            </td>
                            <td>
                              {row.trailingPE !== null
                                ? row.trailingPE.toFixed(2)
                                : "–"}
                            </td>
                            <td>
                              {row.priceToBook != null
                                ? row.priceToBook.toFixed(2)
                                : "–"}
                            </td>
                            <td>
                              {row.returnOnEquity !== null
                                ? formatPercent(row.returnOnEquity * 100, false)
                                : "–"}
                            </td>
                            <td>
                              {row.dividendYield !== null
                                ? formatPercent(row.dividendYield * 100, false)
                                : "–"}
                            </td>
                            <td>
                              {row.marketCap !== null
                                ? formatCompact(row.marketCap, currency)
                                : "–"}
                            </td>
                            <td>
                              {row.fiftyTwoWeekLow != null &&
                              row.fiftyTwoWeekHigh != null &&
                              row.price !== null &&
                              row.fiftyTwoWeekHigh > row.fiftyTwoWeekLow ? (
                                <RangeBar
                                  low={row.fiftyTwoWeekLow}
                                  high={row.fiftyTwoWeekHigh}
                                  value={row.price}
                                  label={`${row.symbol} position in its 52-week range`}
                                  format={(v) => formatPrice(v, currency)}
                                />
                              ) : (
                                "–"
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      {/* Groww Phase 3 G9 — sector median across the peer
                          rows above (this stock excluded). */}
                      {peerMedian && (
                        <tfoot>
                          <tr>
                            <td>
                              <strong>Sector median</strong>
                              <small>same-sector peers</small>
                            </td>
                            <td>
                              {peerMedian.price !== null
                                ? formatPrice(peerMedian.price, currency)
                                : "–"}
                            </td>
                            <td>
                              {peerMedian.change1yPercent !== null
                                ? formatPercent(peerMedian.change1yPercent)
                                : "–"}
                            </td>
                            <td>
                              {peerMedian.trailingPE !== null
                                ? peerMedian.trailingPE.toFixed(2)
                                : "–"}
                            </td>
                            <td>
                              {peerMedian.priceToBook !== null
                                ? peerMedian.priceToBook.toFixed(2)
                                : "–"}
                            </td>
                            <td>
                              {peerMedian.returnOnEquity !== null
                                ? formatPercent(
                                    peerMedian.returnOnEquity * 100,
                                    false,
                                  )
                                : "–"}
                            </td>
                            <td>
                              {peerMedian.dividendYield !== null
                                ? formatPercent(
                                    peerMedian.dividendYield * 100,
                                    false,
                                  )
                                : "–"}
                            </td>
                            <td>
                              {peerMedian.marketCap !== null
                                ? formatCompact(peerMedian.marketCap, currency)
                                : "–"}
                            </td>
                            <td>
                              {peerMedian.fiftyTwoWeekLow !== null &&
                              peerMedian.fiftyTwoWeekHigh !== null
                                ? `${formatPrice(peerMedian.fiftyTwoWeekLow, currency)} – ${formatPrice(peerMedian.fiftyTwoWeekHigh, currency)}`
                                : "–"}
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-dash-muted">
                    The median row covers the same-sector peers above, not this
                    stock. P/B and the 52-week range show a dash when the peers
                    feed does not report that figure for that peer.
                  </p>
                </>
              )}
            </section>
            {/* Groww Phase 4 G23 — Insider transactions, under peers in
                the Research Overview tab. Yahoo's insider data is US
                SEC-based, so the feed is empty for Indian-listed names
                and the section says so instead of inventing trades.
                Only Purchase (buy) and Sale (sell) rows ever arrive —
                any other Yahoo transaction text is skipped upstream. */}
            <section aria-label="Insider transactions" className="dash-panel">
              <PanelHeading icon="file" title="Insider transactions" />
              {loadingProfile ? (
                <p role="status" className="mt-4 text-sm text-dash-muted">
                  Loading insider transactions…
                </p>
              ) : !fundamentals ? (
                <p className="mt-4 text-sm text-dash-muted">
                  Insider transactions are unavailable — the profile did not
                  load.
                </p>
              ) : (fundamentals.insiderFeed ?? []).length === 0 ? (
                <div className="fv4-empty mt-4">
                  <p className="text-sm">No insider transactions reported.</p>
                  <p className="mt-2 text-xs leading-5">
                    Yahoo&apos;s insider data comes from US SEC filings, so
                    Indian-listed stocks have none here — no trades are shown
                    rather than a made-up feed.
                  </p>
                </div>
              ) : (
                <>
                  {fundamentals.insiderSentiment && (
                    <div className="mt-4">
                      <p className="text-sm">
                        Net insider sentiment:{" "}
                        <strong>
                          {fundamentals.insiderSentiment.net > 0
                            ? "Net buying"
                            : fundamentals.insiderSentiment.net < 0
                              ? "Net selling"
                              : "Balanced"}
                        </strong>{" "}
                        ({fundamentals.insiderSentiment.buys} buys ·{" "}
                        {fundamentals.insiderSentiment.sells} sells)
                      </p>
                      <div
                        className="mt-2 flex h-2 overflow-hidden rounded-full bg-dash-raised"
                        role="img"
                        aria-label={`${fundamentals.insiderSentiment.buys} insider buys and ${fundamentals.insiderSentiment.sells} insider sells`}
                      >
                        <span
                          style={{
                            width: `${
                              (fundamentals.insiderSentiment.buys /
                                Math.max(
                                  1,
                                  fundamentals.insiderSentiment.buys +
                                    fundamentals.insiderSentiment.sells,
                                )) *
                              100
                            }%`,
                            background: "var(--color-dash-green)",
                          }}
                        />
                        <span
                          style={{
                            width: `${
                              (fundamentals.insiderSentiment.sells /
                                Math.max(
                                  1,
                                  fundamentals.insiderSentiment.buys +
                                    fundamentals.insiderSentiment.sells,
                                )) *
                              100
                            }%`,
                            background: "var(--color-dash-red)",
                          }}
                        />
                      </div>
                    </div>
                  )}
                  <div
                    className="stock-table-scroll mt-3"
                    tabIndex={0}
                    role="region"
                    aria-label="Insider transactions table, scrollable"
                  >
                    <table className="stock-table">
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Insider</th>
                          <th scope="col">Relation</th>
                          <th scope="col">Type</th>
                          <th scope="col">Shares</th>
                          <th scope="col">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(fundamentals.insiderFeed ?? []).map((trade) => (
                          <tr
                            key={`${trade.date}-${trade.insider}-${trade.shares}`}
                          >
                            <td>{formatFilingDate(trade.date)}</td>
                            <td>
                              <strong>{trade.insider}</strong>
                            </td>
                            <td>{trade.relation}</td>
                            <td>
                              <span
                                className={`rounded-md bg-dash-raised px-2 py-0.5 text-[11px] font-medium ${
                                  trade.transactionType === "buy"
                                    ? "market-positive"
                                    : "market-negative"
                                }`}
                              >
                                {trade.transactionType === "buy"
                                  ? "Buy"
                                  : "Sell"}
                              </span>
                            </td>
                            <td>{volumeFormat.format(trade.shares)}</td>
                            <td>
                              {trade.value !== null
                                ? formatMoney(trade.value, currency)
                                : "–"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-dash-muted">
                    Insider trades from Yahoo Finance (US SEC filings). A buy is
                    a purchase and a sell is a sale — no other transaction type
                    is shown.
                  </p>
                </>
              )}
            </section>
            {/* Groww Phase 4 G16 — Shareholding aggregates, under peers.
                The donut is Insiders / Institutions / Public from Yahoo
                aggregates only — never promoter / FII / DII, which Yahoo
                does not report. For Indian-listed names the honest
                Indian-detail note is shown alongside whatever aggregates
                exist. */}
            <section aria-label="Shareholding" className="dash-panel">
              <PanelHeading icon="pie" title="Shareholding" />
              {loadingProfile ? (
                <p role="status" className="mt-4 text-sm text-dash-muted">
                  Loading shareholding…
                </p>
              ) : !fundamentals?.shareholding ? (
                <div className="fv4-empty mt-4">
                  <p className="text-sm">
                    Shareholding aggregates unavailable.
                  </p>
                  <p className="mt-2 text-xs leading-5">
                    Yahoo Finance reports no holder aggregates for this stock,
                    so no breakdown is shown — none is invented.
                  </p>
                  {isIndianListed && (
                    <p className="mt-2 text-xs leading-5">
                      Indian shareholding detail (promoter/FII/DII) not
                      available — exchanges block automated access.
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <div className="mt-4">
                    <ShareholdingDonut
                      insidersPct={fundamentals.shareholding.insidersPct}
                      institutionsPct={
                        fundamentals.shareholding.institutionsPct
                      }
                      publicPct={fundamentals.shareholding.publicPct}
                    />
                  </div>
                  <p className="mt-3 text-xs leading-5 text-dash-muted">
                    Yahoo aggregates — the share of stock held by insiders,
                    institutions and the public, as reported by Yahoo Finance.
                    These are not promoter / FII / DII holdings.
                  </p>
                  {isIndianListed && (
                    <p className="mt-2 text-xs leading-5 text-dash-muted">
                      Indian shareholding detail (promoter/FII/DII) not
                      available — exchanges block automated access.
                    </p>
                  )}
                </>
              )}
            </section>
            {signals && (
              <section aria-label="Signals summary" className="dash-panel">
                <PanelHeading icon="target" title="Signals summary" />
                <ul className="mt-4 space-y-3">
                  {(
                    [
                      ["Trend", signals.trend],
                      ["Momentum", signals.momentum],
                      ["Value", signals.value],
                      ["Volatility", signals.volatility],
                    ] as const
                  ).map(
                    ([label, signal]) =>
                      signal && (
                        <li key={label} className="flex gap-3 text-sm">
                          <strong className="w-24 shrink-0">{label}</strong>
                          <span>
                            <span className="font-medium">{signal.label}</span>{" "}
                            — {signal.detail}
                          </span>
                        </li>
                      ),
                  )}
                </ul>
                <details className="mt-4">
                  <summary className="cursor-pointer text-xs text-dash-muted">
                    Signals, not advice — methodology
                  </summary>
                  <p className="mt-2 text-xs leading-5 text-dash-muted">
                    Trend compares the 20-day and 50-day moving averages of
                    closing prices. Momentum is the 14-day RSI with the standard
                    30/70 bands. Value compares trailing P/E with the median of
                    same-sector NIFTY 50 peers. Volatility places the current
                    price inside its 52-week range. All four use the last year
                    of prices and the latest fundamentals; none of them is a buy
                    or sell instruction.
                  </p>
                </details>
              </section>
            )}
          </>
        )}

        {tab === "filings" && (
          <>
            <p className="fv4-section-num">
              <strong>07</strong>
              <span>Filings &amp; events</span>
            </p>
            <div className="mt-4">
              {/* Groww Phase 3 G5/G6 — the Events & dividends timeline at
                  the top of the tab reads the profile's calendarEvents
                  fields, so they arrive here as props. */}
              <StockFilingsSection
                symbol={symbol}
                fundamentals={fundamentals}
                currency={currency}
              />
            </div>
          </>
        )}

        {tab === "news" && (
          <>
            <p className="fv4-section-num">
              <strong>06</strong>
              <span>News</span>
            </p>
            <div className="mt-4">
              <StockNewsSection symbol={symbol} isGuest={isGuest} />
            </div>
          </>
        )}
      </div>

      {showHoldingForm && (
        <HoldingForm
          title={`Add ${symbol} to holdings`}
          submitLabel="Review holding"
          skipReview
          initial={{
            symbol,
            name: profile?.name ?? undefined,
            sector: profile?.sector ?? fundamentals?.sector ?? undefined,
            buyPrice: pendingHolding?.buyPrice ?? profile?.price ?? undefined,
            quantity: pendingHolding?.quantity,
            buyDate: pendingHolding?.buyDate,
            currency:
              profile?.currency === "INR" || profile?.currency === "USD"
                ? profile.currency
                : undefined,
          }}
          onSubmit={async (data) => {
            // Review-before-save (item 64): the form only stages the
            // holding; nothing is recorded until the review is confirmed.
            setPendingHolding(data);
          }}
          onClose={() => setShowHoldingForm(false)}
        />
      )}
      {pendingHolding && (
        <Modal
          title={`Review: add ${pendingHolding.symbol}`}
          onClose={() => {
            setPendingHolding(null);
            setHoldingReceipt(null);
          }}
          busy={holdingBusy}
        >
          {holdingReceipt ? (
            <ReviewReceipt
              reference={holdingReceipt.reference}
              summary={`${pendingHolding.symbol} added to your holdings. See it on the Market page.`}
              onDone={() => {
                setPendingHolding(null);
                setHoldingReceipt(null);
                setShowHoldingForm(false);
              }}
            />
          ) : (
            <ReviewStep
              title="Review this holding"
              intro={`You are recording ${pendingHolding.quantity} shares at ${formatPrice(pendingHolding.buyPrice, pendingHolding.currency)} = ${formatMoney(pendingHolding.quantity * pendingHolding.buyPrice, pendingHolding.currency)} on ${pendingHolding.buyDate}. This records a holding in FinVerse. No real order is placed with any broker, and nothing is bought or sold.`}
              facts={[
                ...holdingReviewFacts(pendingHolding),
                {
                  label: "Your current position",
                  value: existingHolding
                    ? `${existingHolding.quantity} shares · avg ${formatPrice(existingHolding.buyPrice, existingHolding.currency ?? "INR")}${existingHolding.currentValue !== null ? ` · now ${formatMoney(existingHolding.currentValue, existingHolding.currency ?? "INR")}` : ""}`
                    : "You don't hold this stock yet.",
                },
                // A symbol already tracked cannot be added again —
                // the backend rejects the duplicate with 409, so the
                // review must not promise a merged total. The header
                // already points at the existing holding instead; this
                // fact covers the ?action=add-holding deep link.
                existingHolding
                  ? {
                      label: "Already tracked",
                      value: `You already hold ${existingHolding.quantity} shares of ${pendingHolding.symbol}. Adding the same symbol again is rejected — edit the existing holding on the portfolio page to change the quantity.`,
                    }
                  : {
                      label: "After adding",
                      value: `${pendingHolding.quantity} shares`,
                    },
                {
                  label: "Share of portfolio",
                  value:
                    portfolioTotal !== null && portfolioTotal > 0
                      ? `${(((pendingHolding.quantity * pendingHolding.buyPrice) / (portfolioTotal + pendingHolding.quantity * pendingHolding.buyPrice)) * 100).toFixed(1)}% of your portfolio value would be this new purchase`
                      : "Portfolio total unavailable — impact unknown.",
                },
              ].map((fact) => ({
                ...fact,
                onChange: () => setPendingHolding(null),
              }))}
              confirmLabel="Confirm and record"
              onConfirm={() => void confirmPendingHolding()}
              onBack={() => setPendingHolding(null)}
              saving={holdingBusy}
              error={holdingError}
            />
          )}
        </Modal>
      )}
    </MarketShell>
  );
}
