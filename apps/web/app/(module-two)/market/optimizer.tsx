"use client";

import { useEffect, useMemo, useState } from "react";
import type { HistoryResponse, ValuedHolding } from "../../../lib/market";
import { formatPercent } from "../../../lib/market";
import {
  efficientFrontier,
  logReturns,
  maxSharpeWeights,
  minVarianceWeights,
  portfolioStats,
  returnsStats,
  type FrontierPoint,
} from "../../../lib/optimization";
import { maxDrawdownPercent } from "../../../lib/portfolio";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";
import { MiniStat, PanelHeading } from "../../(module-one)/dashboard/ui";

const MIN_DAYS = 30;

type RiskAnswers = { drop: string; horizon: string; goal: string };

type RiskProfile = "conservative" | "balanced" | "growth";

function deriveProfile(answers: RiskAnswers): RiskProfile {
  if (answers.drop === "sell" || answers.horizon === "under-1y")
    return "conservative";
  if (answers.drop === "buy" && answers.goal === "highest") return "growth";
  if (answers.goal === "steady" && answers.drop !== "buy")
    return "conservative";
  return "balanced";
}

const PROFILE_COPY: Record<
  RiskProfile,
  { label: string; riskFree: string; blurb: string }
> = {
  conservative: {
    label: "Steady",
    riskFree: "7",
    blurb:
      "You'd rather keep what you have than chase the highest return. The suggestion below is the lowest-volatility mix.",
  },
  balanced: {
    label: "Balanced",
    riskFree: "6",
    blurb:
      "You can live with bumps for a better return. The suggestion below is the best return per unit of risk (max-Sharpe).",
  },
  growth: {
    label: "Growth",
    riskFree: "5",
    blurb:
      "You can ride out falls for the highest return. The suggestion below is the best return per unit of risk (max-Sharpe).",
  },
};

// Locked-step previews (Phase 5): what each locked step will ask, in the
// step's own words. Step 4 describes what its comparison table and
// save-as-note actually do — no invented amounts, no guessed copy.
const LOCKED_STEP_PREVIEWS: {
  n: number;
  title: string;
  body: string;
}[] = [
  {
    n: 2,
    title: "Step 2 — the efficient frontier",
    body: "The efficient frontier — pick your risk point on the curve.",
  },
  {
    n: 3,
    title: "Step 3 — the suggested mix",
    body: "The suggested mix — your allocation across the universe.",
  },
  {
    n: 4,
    title: "Step 4 — current vs suggested",
    body: "Current vs suggested — compare return, volatility, drawdown and sector mix side by side, then save the suggestion as a note. Saving never buys or sells anything.",
  },
];

// Greyed preview panels for the steps still locked by step 1. The panels
// themselves are not focusable; each one names the lock and links back to
// step 1, so a keyboard user always has somewhere to go.
function LockedStepPreviews() {
  return (
    <div className="mt-6 space-y-3">
      {LOCKED_STEP_PREVIEWS.map((item) => (
        <div
          key={item.n}
          role="group"
          aria-disabled="true"
          aria-label={`${item.title}. Locked. Complete step 1 to unlock.`}
          className="fv4-locked"
        >
          <p className="fv4-section-num">
            <strong>{String(item.n).padStart(2, "0")}</strong>
            <span>{item.title.replace(/^Step \d+ — /, "")}</span>
            <span className="ml-auto rounded-full bg-fv-sage px-2 py-0.5 text-[#122d28]">
              Locked
            </span>
          </p>
          <p className="mt-2 text-sm leading-6 text-fv-muted">{item.body}</p>
          <p className="mt-2 text-xs leading-5 text-fv-muted">
            Complete step 1 to unlock.{" "}
            <a className="desk-link" href="#optimizer-step-1">
              Go to step 1
            </a>
          </p>
        </div>
      ))}
    </div>
  );
}

type OptimizerNote = {
  savedAt: string;
  profile: string;
  weights: Record<string, number>;
  expectedReturn: number;
  volatility: number;
};

const NOTES_KEY = "finverse-optimizer-notes-v1";

function readNotes(): OptimizerNote[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(NOTES_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as OptimizerNote[]) : [];
  } catch {
    return [];
  }
}

function FrontierChart({
  frontier,
  riskFreeRate,
  current,
  suggested,
}: {
  frontier: FrontierPoint[];
  riskFreeRate: number;
  current: { volatility: number; expectedReturn: number } | null;
  suggested: { volatility: number; expectedReturn: number } | null;
}) {
  const width = 720;
  const height = 320;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 36;
  const [hover, setHover] = useState<number | null>(null);

  const maxVol = Math.max(
    ...frontier.map((point) => point.volatility),
    current?.volatility ?? 0,
    suggested?.volatility ?? 0,
  );
  const returns = [
    ...frontier.map((point) => point.expectedReturn),
    riskFreeRate,
    current?.expectedReturn ?? 0,
    suggested?.expectedReturn ?? 0,
  ];
  const minReturn = Math.min(...returns);
  const maxReturn = Math.max(...returns);
  const volSpan = maxVol * 1.1 || 1;
  const returnPad = (maxReturn - minReturn || 1) * 0.15;
  const lowReturn = minReturn - returnPad;
  const highReturn = maxReturn + returnPad;

  const xFor = (volatility: number) =>
    padLeft + (volatility / volSpan) * (width - padLeft - padRight);
  const yFor = (value: number) =>
    padTop +
    (1 - (value - lowReturn) / (highReturn - lowReturn)) *
      (height - padTop - padBottom);

  const line = frontier
    .map(
      (point, i) =>
        `${i === 0 ? "M" : "L"}${xFor(point.volatility).toFixed(1)},${yFor(point.expectedReturn).toFixed(1)}`,
    )
    .join(" ");
  const hovered = hover !== null ? (frontier[hover] ?? null) : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        tabIndex={0}
        aria-label={`Efficient frontier: ${frontier.length} portfolios from ${(frontier[0]?.volatility ?? 0) * 100}% volatility to ${(frontier[frontier.length - 1]?.volatility ?? 0) * 100}% volatility${hovered ? `. Selected point: ${formatPercent(hovered.expectedReturn * 100, false)} return at ${formatPercent(hovered.volatility * 100, false)} volatility, Sharpe ${hovered.sharpe !== null ? hovered.sharpe.toFixed(2) : "–"}` : ". Use the left and right arrow keys to move along the frontier."}`}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault();
            setHover((current) => {
              const start = current ?? (event.key === "ArrowRight" ? -1 : 0);
              const next = event.key === "ArrowRight" ? start + 1 : start - 1;
              return Math.max(0, Math.min(frontier.length - 1, next));
            });
          } else if (event.key === "Home") {
            event.preventDefault();
            setHover(0);
          } else if (event.key === "End") {
            event.preventDefault();
            setHover(frontier.length - 1);
          }
        }}
        onFocus={() => setHover((current) => current ?? frontier.length - 1)}
        onBlur={() => setHover(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = ((event.clientX - rect.left) / rect.width) * width;
          let nearest = 0;
          let nearestDistance = Infinity;
          frontier.forEach((point, i) => {
            const distance = Math.abs(xFor(point.volatility) - x);
            if (distance < nearestDistance) {
              nearestDistance = distance;
              nearest = i;
            }
          });
          setHover(nearest);
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 1, 2, 3].map((step) => {
          const vol = (volSpan * step) / 3;
          return (
            <g key={step}>
              <line
                x1={xFor(vol)}
                x2={xFor(vol)}
                y1={padTop}
                y2={height - padBottom}
                stroke="var(--color-dash-border)"
                strokeWidth="1"
              />
              <text
                x={xFor(vol)}
                y={height - 20}
                textAnchor="middle"
                fontSize="11"
                fill="var(--color-dash-muted)"
              >
                {(vol * 100).toFixed(0)}%
              </text>
            </g>
          );
        })}
        {[0, 1, 2, 3].map((step) => {
          const value = lowReturn + ((highReturn - lowReturn) * step) / 3;
          return (
            <g key={step}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={yFor(value)}
                y2={yFor(value)}
                stroke="var(--color-dash-border)"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={yFor(value) + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--color-dash-muted)"
              >
                {(value * 100).toFixed(0)}%
              </text>
            </g>
          );
        })}
        <text
          x={(width - padRight + padLeft) / 2}
          y={height - 4}
          textAnchor="middle"
          fontSize="11"
          fill="var(--color-dash-muted)"
        >
          Volatility (annualised)
        </text>
        <text
          x={12}
          y={(height - padBottom + padTop) / 2}
          textAnchor="middle"
          fontSize="11"
          fill="var(--color-dash-muted)"
          transform={`rotate(-90 12 ${(height - padBottom + padTop) / 2})`}
        >
          Expected return (annualised)
        </text>
        {suggested && (
          <line
            x1={xFor(0)}
            y1={yFor(riskFreeRate)}
            x2={xFor(suggested.volatility)}
            y2={yFor(suggested.expectedReturn)}
            stroke="var(--color-dash-warning)"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />
        )}
        <path
          d={line}
          fill="none"
          stroke="var(--color-dash-accent)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        {frontier.map((point, i) => (
          <circle
            key={i}
            cx={xFor(point.volatility)}
            cy={yFor(point.expectedReturn)}
            r={hover === i ? 5 : 3}
            fill="var(--color-dash-accent)"
            stroke="var(--color-dash-text)"
            strokeWidth="1"
          />
        ))}
        <circle
          cx={xFor(0)}
          cy={yFor(riskFreeRate)}
          r="4"
          fill="var(--color-dash-warning)"
          stroke="var(--color-dash-text)"
          strokeWidth="1"
        />
        {current && (
          <circle
            cx={xFor(current.volatility)}
            cy={yFor(current.expectedReturn)}
            r="6"
            fill="var(--color-dash-muted)"
            stroke="var(--color-dash-text)"
            strokeWidth="1.5"
          />
        )}
        {suggested && (
          <circle
            cx={xFor(suggested.volatility)}
            cy={yFor(suggested.expectedReturn)}
            r="7"
            fill="var(--color-dash-accent)"
            stroke="var(--color-dash-text)"
            strokeWidth="1.5"
          />
        )}
      </svg>
      {hovered && hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-lg border border-dash-border bg-dash-raised px-3 py-2 text-xs"
          style={{
            left: `${Math.max(14, Math.min(86, (xFor(hovered.volatility) / width) * 100))}%`,
          }}
        >
          <p className="text-dash-muted">
            Return{" "}
            <span className="text-dash-text">
              {formatPercent(hovered.expectedReturn * 100, false)}
            </span>
          </p>
          <p className="mt-0.5 text-dash-muted">
            Volatility{" "}
            <span className="text-dash-text">
              {formatPercent(hovered.volatility * 100, false)}
            </span>
          </p>
          <p className="mt-0.5 text-dash-muted">
            Sharpe{" "}
            <span className="text-dash-text">
              {hovered.sharpe !== null ? hovered.sharpe.toFixed(2) : "–"}
            </span>
          </p>
        </div>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-dash-muted">
          Frontier values (table)
        </summary>
        <div className="mt-2 overflow-x-auto" tabIndex={0}>
          <table className="w-full min-w-[420px] text-left text-sm">
            <thead>
              <tr className="border-b border-dash-border text-dash-muted">
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  Volatility
                </th>
                <th scope="col" className="py-1.5 pr-3 text-right font-medium">
                  Expected return
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Sharpe
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dash-border">
              {frontier.map((point, i) => (
                <tr key={i}>
                  <td className="py-1.5 pr-3 font-mono">
                    {formatPercent(point.volatility * 100, false)}
                  </td>
                  <td className="py-1.5 pr-3 text-right font-mono">
                    {formatPercent(point.expectedReturn * 100, false)}
                  </td>
                  <td className="py-1.5 text-right font-mono">
                    {point.sharpe !== null ? point.sharpe.toFixed(2) : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-dash-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded-full bg-dash-accent" />
          Efficient frontier
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded-full bg-dash-warning" />
          Capital market line
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full bg-dash-muted" />
          Your portfolio
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full bg-dash-accent" />
          Max-Sharpe suggestion
        </span>
      </div>
    </div>
  );
}

export function OptimizerSection({
  holdings,
  loading = false,
  error = "",
  onRetry = () => {},
  initialAnswers,
}: {
  holdings: ValuedHolding[];
  /** True while the portfolio summary fetch is still running. */
  loading?: boolean;
  /** The portfolio summary fetch error, if it failed. */
  error?: string;
  /** Re-fetch the portfolio summary. */
  onRetry?: () => void;
  /** Answers step 1 starts with — the live flow always starts unanswered. */
  initialAnswers?: RiskAnswers;
}) {
  const priced = useMemo(
    () =>
      holdings.filter(
        (holding) => holding.priced && holding.currentValue !== null,
      ),
    [holdings],
  );
  const symbols = useMemo(
    () => priced.map((holding) => holding.symbol),
    [priced],
  );
  const [riskFreePercent, setRiskFreePercent] = useState("6");
  const [step, setStep] = useState(1);
  const [answers, setAnswers] = useState<RiskAnswers>(
    initialAnswers ?? {
      drop: "",
      horizon: "",
      goal: "",
    },
  );
  const [notes, setNotes] = useState<OptimizerNote[]>(() => readNotes());
  const [confirmSave, setConfirmSave] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");
  const profile = deriveProfile(answers);
  const answeredAll =
    answers.drop !== "" && answers.horizon !== "" && answers.goal !== "";
  const [histories, setHistories] = useState<Map<string, HistoryResponse>>(
    new Map(),
  );
  const [failed, setFailed] = useState<string[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [historyRevision, setHistoryRevision] = useState(0);
  const riskFreeRate = Number(riskFreePercent) / 100;
  const riskFreeValid =
    Number.isFinite(riskFreeRate) && riskFreeRate >= 0 && riskFreeRate <= 0.3;

  // The effect only sets state in promise callbacks (never synchronously);
  // the "fetching" UI is derived from the absence of a result below.
  useEffect(() => {
    if (symbols.length < 2) return;
    let active = true;
    Promise.allSettled(
      symbols.map((symbol) =>
        activityRequest<HistoryResponse>(
          `/api/market/history/${encodeURIComponent(symbol)}?range=1y`,
        ),
      ),
    )
      .then((settled) => {
        if (!active) return;
        const next = new Map<string, HistoryResponse>();
        const missing: string[] = [];
        settled.forEach((outcome, i) => {
          const symbol = symbols[i]!;
          if (outcome.status === "fulfilled" && outcome.value.bars.length > 0) {
            next.set(symbol, outcome.value);
          } else {
            missing.push(symbol);
          }
        });
        setHistories(next);
        setFailed(missing);
        setHistoryError("");
      })
      .catch((caught: unknown) => {
        if (active) setHistoryError(activityError(caught));
      });
    return () => {
      active = false;
    };
  }, [symbols, historyRevision]);

  function retryHistory() {
    setHistories(new Map());
    setFailed([]);
    setHistoryError("");
    setHistoryRevision((current) => current + 1);
  }

  const result = useMemo(() => {
    if (symbols.length < 2 || histories.size < 2 || !riskFreeValid) {
      return null;
    }
    const available = symbols.filter((symbol) => histories.has(symbol));
    if (available.length < 2) return null;
    // Common trading days across all assets, in date order.
    const bySymbol = new Map(
      available.map((symbol) => [
        symbol,
        new Map(
          histories.get(symbol)!.bars.map((bar) => [bar.date, bar.close]),
        ),
      ]),
    );
    const first = bySymbol.get(available[0]!)!;
    const commonDates = [...first.keys()]
      .filter((date) =>
        available.every((symbol) => bySymbol.get(symbol)!.has(date)),
      )
      .sort();
    if (commonDates.length < MIN_DAYS + 1) {
      return { shortHistory: commonDates.length, available };
    }
    const series = available.map((symbol) => {
      const closes = commonDates.map((date) =>
        bySymbol.get(symbol)!.get(date)!,
      );
      return logReturns(closes);
    });
    const stats = returnsStats(series, 252);
    if (!stats) return { singular: true, available };
    const currentWeights = available.map((symbol) => {
      const holding = priced.find((item) => item.symbol === symbol)!;
      const total = available.reduce(
        (sum, other) =>
          sum +
          (priced.find((item) => item.symbol === other)?.currentValue ?? 0),
        0,
      );
      return total > 0 ? (holding.currentValue ?? 0) / total : 0;
    });
    const current = portfolioStats(
      currentWeights,
      stats.means,
      stats.covariance,
      riskFreeRate,
    );
    const suggested = maxSharpeWeights(
      stats.means,
      stats.covariance,
      riskFreeRate,
    );
    const minVar = minVarianceWeights(
      stats.means,
      stats.covariance,
      riskFreeRate,
    );
    const frontier = efficientFrontier(
      stats.means,
      stats.covariance,
      riskFreeRate,
      12,
    );
    return {
      available,
      days: commonDates.length,
      stats,
      current,
      currentWeights,
      suggested,
      minVar,
      frontier,
      riskFreeRate,
      closes: new Map(
        available.map((symbol) => [
          symbol,
          commonDates.map((date) => bySymbol.get(symbol)!.get(date)!),
        ]),
      ),
    };
  }, [histories, symbols, riskFreeRate, riskFreeValid, priced]);

  // Step 1 and the step nav live outside the price-history result: the
  // questions need no history, so they render while prices load, and the
  // locked steps 2–4 show their designed previews instead of bare
  // disabled buttons. Steps 2–4 content still needs the result and stays
  // in the result branch below.
  const steps = [
    { n: 1, label: "Your risk" },
    { n: 2, label: "Frontier" },
    { n: 3, label: "Suggestion" },
    { n: 4, label: "Compare & save" },
  ];
  const question = (
    legend: string,
    key: keyof RiskAnswers,
    options: { value: string; label: string }[],
  ) => (
    <fieldset className="mt-4">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="mt-2 flex flex-col gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-2 text-sm ${
              answers[key] === option.value
                ? "border-fv-volt bg-fv-volt fv-on-volt"
                : "border-fv-hairline text-fv-muted"
            }`}
          >
            <input
              type="radio"
              name={key}
              value={option.value}
              checked={answers[key] === option.value}
              onChange={() =>
                setAnswers((current) => ({
                  ...current,
                  [key]: option.value,
                }))
              }
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
  const stepNav = (
    <ol className="flex flex-wrap gap-2" aria-label="Optimizer steps">
      {steps.map((item) => (
        <li key={item.n}>
          <button
            type="button"
            className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
              step === item.n
                ? "border-transparent bg-fv-volt fv-on-volt"
                : "border-fv-hairline text-fv-muted"
            }`}
            disabled={item.n > 1 && !answeredAll}
            onClick={() => setStep(item.n)}
            aria-current={step === item.n ? "step" : undefined}
          >
            {item.n}. {item.label}
          </button>
        </li>
      ))}
    </ol>
  );
  const stepOne = (
    <div>
      <h4 id="optimizer-step-1" className="text-base font-semibold">
        Step 1 — three questions about risk
      </h4>
      <p className="mt-1 text-sm text-dash-muted">
        Your answers pick the suggestion style. Nothing here trades anything.
      </p>
      {question(
        "If your portfolio fell 20% in a month, what would you do?",
        "drop",
        [
          {
            value: "sell",
            label: "Sell everything to stop the fall",
          },
          { value: "hold", label: "Hold and wait it out" },
          {
            value: "buy",
            label: "Buy more while prices are low",
          },
        ],
      )}
      {question("When do you need this money?", "horizon", [
        { value: "under-1y", label: "Under a year" },
        { value: "1-5y", label: "In 1–5 years" },
        { value: "over-5y", label: "More than 5 years away" },
      ])}
      {question("What matters most to you?", "goal", [
        {
          value: "steady",
          label: "Steady growth, fewer surprises",
        },
        {
          value: "balanced",
          label: "The best balance of return and risk",
        },
        {
          value: "highest",
          label: "The highest return, bumps included",
        },
      ])}
      {answeredAll && (
        <p className="mt-4 text-sm leading-6">
          Your profile: <strong>{PROFILE_COPY[profile].label}</strong>.{" "}
          {PROFILE_COPY[profile].blurb}
        </p>
      )}
      <button
        type="button"
        className="dash-primary mt-4 px-4 py-2"
        disabled={!answeredAll}
        onClick={() => {
          setRiskFreePercent(PROFILE_COPY[profile].riskFree);
          setStep(2);
        }}
      >
        Continue to the frontier →
      </button>
      {!answeredAll && <LockedStepPreviews />}
    </div>
  );

  return (
    <section id="optimizer" aria-label="Optimizer" className="scroll-mt-24">
      <PanelHeading icon="target" title="Optimizer" />
      <p className="mt-3 text-sm leading-6 text-on-canvas-muted">
        A Markowitz mean-variance optimisation over your holdings&apos; last
        year of daily prices: the maximum-Sharpe (tangency) portfolio, long
        only. It answers “what mix would have had the best return per unit of
        risk?” (not “what should I buy?”).
      </p>
      <div className="dash-panel mt-4">
        {error ? (
          <p role="alert" className="mt-4 text-sm text-dash-red">
            {error}{" "}
            <button className="desk-link" onClick={onRetry}>
              Try again
            </button>
          </p>
        ) : loading ? (
          <p role="status" className="mt-4 text-sm text-dash-muted">
            Loading your holdings…
          </p>
        ) : historyError ? (
          <p role="alert" className="mt-4 text-sm text-dash-red">
            {historyError}{" "}
            <button className="desk-link" onClick={retryHistory}>
              Retry price history
            </button>
          </p>
        ) : !riskFreeValid ? (
          <p className="mt-4 text-sm text-dash-muted">
            Enter a risk-free rate between 0% and 30% to see the allocation.
          </p>
        ) : priced.length < 2 ? (
          <p className="mt-4 text-sm text-dash-muted">
            Add at least two holdings with live prices to compare allocations.
            The optimiser needs two or more assets to weigh against each other.
          </p>
        ) : failed.length > 0 && histories.size < 2 ? (
          <p className="mt-4 text-sm text-dash-muted">
            Could not fetch price history for {failed.join(", ")}. The optimiser
            needs history for at least two holdings.{" "}
            <button className="desk-link" onClick={retryHistory}>
              Retry price history
            </button>
          </p>
        ) : !result ? (
          <div className="mt-4 space-y-6">
            {stepNav}
            {step === 1 ? (
              <>
                {stepOne}
                <p role="status" className="text-sm text-dash-muted">
                  Fetching a year of prices for your holdings…
                </p>
              </>
            ) : (
              <p role="status" className="text-sm text-dash-muted">
                Fetching a year of prices for your holdings…
              </p>
            )}
          </div>
        ) : "shortHistory" in result ? (
          <p className="mt-4 text-sm text-dash-muted">
            Only {result.shortHistory} trading days where all{" "}
            {result.available.length} holdings traded together. The optimiser
            needs at least {MIN_DAYS + 1} shared days. A recently listed holding
            shortens the shared window.
          </p>
        ) : "singular" in result ? (
          <p className="mt-4 text-sm text-dash-muted">
            Could not compute an allocation: the holdings&apos; price histories
            are too short or too correlated to separate. Try again when more
            history exists.
          </p>
        ) : (
          <div className="mt-4 space-y-6">
            {failed.length > 0 && (
              <p className="text-xs text-dash-muted">
                No history for {failed.join(", ")}. Excluded from this
                comparison.
              </p>
            )}
            {stepNav}
            {step === 1 && stepOne}
            {(() => {
              const chosen =
                profile === "conservative" && result.minVar
                  ? result.minVar
                  : result.suggested;
              // Captured here: narrowing on `result` is lost inside the
              // nested saveNote() declaration below.
              const available = result.available;
              const valueSeries = (weights: number[]) => {
                const series: number[] = [];
                for (let i = 0; i < result.days; i++) {
                  let value = 0;
                  result.available.forEach((symbol, j) => {
                    const closes = result.closes.get(symbol)!;
                    value += weights[j]! * (closes[i]! / closes[0]!);
                  });
                  series.push(value);
                }
                return series;
              };
              const currentDrawdown = maxDrawdownPercent(
                valueSeries(result.currentWeights),
              );
              const chosenDrawdown = chosen
                ? maxDrawdownPercent(valueSeries(chosen.weights))
                : null;
              const sectorMix = (weights: number[]) => {
                const mix = new Map<string, number>();
                result.available.forEach((symbol, i) => {
                  const sector =
                    priced.find((h) => h.symbol === symbol)?.sector ??
                    "Unclassified";
                  mix.set(sector, (mix.get(sector) ?? 0) + weights[i]! * 100);
                });
                return [...mix.entries()].sort((a, b) => b[1] - a[1]);
              };
              const topWeight = (weights: number[]) =>
                Math.max(...weights) * 100;
              const assetStats = result.available.map((symbol, i) => {
                const mean = result.stats.means[i]!;
                const variance = result.stats.covariance[i]![i]!;
                const std = Math.sqrt(Math.max(variance, 0));
                return { symbol, ratio: std > 0 ? mean / std : 0 };
              });
              const sortedRatios = [...assetStats]
                .map((a) => a.ratio)
                .sort((a, b) => a - b);
              const medianRatio =
                sortedRatios[Math.floor(sortedRatios.length / 2)] ?? 0;
              function reason(
                symbol: string,
                currentW: number,
                chosenW: number,
              ): string {
                const change = (chosenW - currentW) * 100;
                if (Math.abs(change) < 1)
                  return "Kept near its current weight.";
                const stat = assetStats.find((a) => a.symbol === symbol)!;
                if (change > 0)
                  return stat.ratio >= medianRatio
                    ? "Raised — its past return per unit of risk was above the mix average."
                    : "Raised to balance the mix toward the best risk-adjusted return.";
                return stat.ratio < medianRatio
                  ? "Trimmed — its past return per unit of risk was below the mix average."
                  : "Trimmed to make room for stronger risk-adjusted holdings.";
              }
              function saveNote() {
                if (!chosen) return;
                const note: OptimizerNote = {
                  savedAt: new Date().toISOString(),
                  profile: PROFILE_COPY[profile].label,
                  weights: Object.fromEntries(
                    available.map((symbol, i) => [
                      symbol,
                      Math.round(chosen.weights[i]! * 1000) / 10,
                    ]),
                  ),
                  expectedReturn: chosen.expectedReturn,
                  volatility: chosen.volatility,
                };
                const next = [note, ...notes];
                setNotes(next);
                try {
                  localStorage.setItem(NOTES_KEY, JSON.stringify(next));
                } catch {
                  // Private mode: the note still shows for this visit.
                }
                setSavedMessage(
                  "Saved as a note. This is not a trade — nothing was bought or sold.",
                );
              }
              return (
                <>
                  {step === 2 && (
                    <div>
                      <h4 className="text-base font-semibold">
                        Step 2 — the efficient frontier
                      </h4>
                      <p className="mt-1 text-sm text-dash-muted">
                        Each point is a mix of your holdings. Higher and further
                        left is better: more return for less bumpiness. Your
                        profile set the risk-free rate to {riskFreePercent}%;
                        change it below to see the suggestion move.
                      </p>
                      <label className="mt-4 flex max-w-xs flex-col gap-2 text-sm text-dash-muted">
                        Risk-free rate (annual, %)
                        <input
                          className="dash-input"
                          type="number"
                          min="0"
                          max="30"
                          step="0.1"
                          inputMode="decimal"
                          value={riskFreePercent}
                          onChange={(event) =>
                            setRiskFreePercent(event.target.value)
                          }
                          aria-describedby="risk-free-help"
                        />
                        <span id="risk-free-help" className="text-xs">
                          Your assumption for a riskless return, for example the
                          10-year government bond yield. The suggestion changes
                          with it.
                        </span>
                      </label>
                      {result.frontier.length > 0 && (
                        <div className="mt-4">
                          <FrontierChart
                            frontier={result.frontier}
                            riskFreeRate={result.riskFreeRate}
                            current={{
                              volatility: result.current.volatility,
                              expectedReturn: result.current.expectedReturn,
                            }}
                            suggested={
                              chosen
                                ? {
                                    volatility: chosen.volatility,
                                    expectedReturn: chosen.expectedReturn,
                                  }
                                : null
                            }
                          />
                        </div>
                      )}
                      <div className="mt-4 flex gap-2">
                        <button
                          type="button"
                          className="dash-small-button"
                          onClick={() => setStep(1)}
                        >
                          ← Back
                        </button>
                        <button
                          type="button"
                          className="dash-primary px-4 py-2"
                          onClick={() => setStep(3)}
                        >
                          See the suggestion →
                        </button>
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div>
                      <h4 className="text-base font-semibold">
                        Step 3 — the suggested mix
                      </h4>
                      {chosen === null ? (
                        <p className="mt-3 text-sm text-dash-muted">
                          No holding&apos;s average return beats the risk-free
                          rate of{" "}
                          {formatPercent(result.riskFreeRate * 100, false)}. At
                          this rate the model suggests holding cash rather than
                          any mix of these holdings. Lower the risk-free rate to
                          see an allocation.
                        </p>
                      ) : (
                        <>
                          <p className="mt-1 text-sm text-dash-muted">
                            {PROFILE_COPY[profile].label} profile ·{" "}
                            {PROFILE_COPY[profile].blurb}
                          </p>
                          <div className="mt-4 overflow-x-auto">
                            <table className="w-full min-w-[560px] text-left text-sm">
                              <thead>
                                <tr className="border-b border-dash-border text-xs text-dash-muted">
                                  <th
                                    scope="col"
                                    className="py-2 pr-3 font-medium"
                                  >
                                    Holding
                                  </th>
                                  <th
                                    scope="col"
                                    className="py-2 pr-3 text-right font-medium"
                                  >
                                    Your weight
                                  </th>
                                  <th
                                    scope="col"
                                    className="py-2 pr-3 text-right font-medium"
                                  >
                                    Suggested
                                  </th>
                                  <th
                                    scope="col"
                                    className="py-2 pr-3 text-right font-medium"
                                  >
                                    Change
                                  </th>
                                  <th scope="col" className="py-2 font-medium">
                                    Why
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-dash-border">
                                {result.available.map((symbol, i) => {
                                  const currentWeight =
                                    result.currentWeights[i]! * 100;
                                  const suggestedWeight =
                                    chosen.weights[i]! * 100;
                                  const change =
                                    suggestedWeight - currentWeight;
                                  return (
                                    <tr key={symbol}>
                                      <td className="py-2.5 pr-3 font-mono">
                                        {symbol}
                                      </td>
                                      <td className="py-2.5 pr-3 text-right font-mono">
                                        {currentWeight.toFixed(1)}%
                                      </td>
                                      <td className="py-2.5 pr-3 text-right font-mono">
                                        {suggestedWeight.toFixed(1)}%
                                      </td>
                                      <td
                                        className={`py-2.5 pr-3 text-right font-mono ${change >= 0 ? "text-dash-accent" : "text-dash-red"}`}
                                      >
                                        {change >= 0 ? "+" : ""}
                                        {change.toFixed(1)}pp
                                      </td>
                                      <td className="py-2.5 text-sm leading-6 text-dash-muted">
                                        {reason(
                                          symbol,
                                          result.currentWeights[i]!,
                                          chosen.weights[i]!,
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            <MiniStat
                              label="Suggested return (annualised)"
                              value={formatPercent(
                                chosen.expectedReturn * 100,
                                false,
                              )}
                            />
                            <MiniStat
                              label="Suggested volatility (annualised)"
                              value={formatPercent(
                                chosen.volatility * 100,
                                false,
                              )}
                            />
                            <MiniStat
                              label="Suggested Sharpe ratio"
                              value={
                                chosen.sharpe !== null
                                  ? chosen.sharpe.toFixed(2)
                                  : "–"
                              }
                            />
                            <MiniStat
                              label="Your return (annualised)"
                              value={formatPercent(
                                result.current.expectedReturn * 100,
                                false,
                              )}
                            />
                            <MiniStat
                              label="Your volatility (annualised)"
                              value={formatPercent(
                                result.current.volatility * 100,
                                false,
                              )}
                            />
                            <MiniStat
                              label="Your Sharpe ratio"
                              value={
                                result.current.sharpe !== null
                                  ? result.current.sharpe.toFixed(2)
                                  : "–"
                              }
                            />
                          </div>
                          {result.minVar && profile !== "conservative" && (
                            <p className="mt-3 text-xs leading-5 text-dash-muted">
                              The lowest-risk mix of these holdings would return{" "}
                              {formatPercent(
                                result.minVar.expectedReturn * 100,
                                false,
                              )}{" "}
                              at{" "}
                              {formatPercent(
                                result.minVar.volatility * 100,
                                false,
                              )}{" "}
                              volatility.
                            </p>
                          )}
                        </>
                      )}
                      <div className="mt-4 flex gap-2">
                        <button
                          type="button"
                          className="dash-small-button"
                          onClick={() => setStep(2)}
                        >
                          ← Back
                        </button>
                        <button
                          type="button"
                          className="dash-primary px-4 py-2"
                          disabled={chosen === null}
                          onClick={() => setStep(4)}
                        >
                          Compare and save →
                        </button>
                      </div>
                    </div>
                  )}

                  {step === 4 && chosen && (
                    <div>
                      <h4 className="text-base font-semibold">
                        Step 4 — current vs suggested
                      </h4>
                      <p className="mt-1 text-sm text-dash-muted">
                        Uses past volatility. Not a prediction. Saving stores a
                        note — it never buys or sells anything.
                      </p>
                      <div className="mt-4 overflow-x-auto">
                        <table className="w-full min-w-[480px] text-left text-sm">
                          <thead>
                            <tr className="border-b border-dash-border text-xs text-dash-muted">
                              <th scope="col" className="py-2 pr-3 font-medium">
                                Measure
                              </th>
                              <th
                                scope="col"
                                className="py-2 pr-3 text-right font-medium"
                              >
                                Yours now
                              </th>
                              <th
                                scope="col"
                                className="py-2 pr-3 text-right font-medium"
                              >
                                Suggested
                              </th>
                              <th
                                scope="col"
                                className="py-2 text-right font-medium"
                              >
                                Change
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-dash-border">
                            <tr>
                              <td className="py-2.5 pr-3">
                                Expected return (annualised)
                              </td>
                              <td className="py-2.5 pr-3 text-right font-mono">
                                {formatPercent(
                                  result.current.expectedReturn * 100,
                                  false,
                                )}
                              </td>
                              <td className="py-2.5 pr-3 text-right font-mono">
                                {formatPercent(
                                  chosen.expectedReturn * 100,
                                  false,
                                )}
                              </td>
                              <td className="py-2.5 text-right font-mono">
                                {formatPercent(
                                  (chosen.expectedReturn -
                                    result.current.expectedReturn) *
                                    100,
                                  false,
                                )}
                                pp
                              </td>
                            </tr>
                            <tr>
                              <td className="py-2.5 pr-3">
                                Volatility (annualised)
                              </td>
                              <td className="py-2.5 pr-3 text-right font-mono">
                                {formatPercent(
                                  result.current.volatility * 100,
                                  false,
                                )}
                              </td>
                              <td className="py-2.5 pr-3 text-right font-mono">
                                {formatPercent(chosen.volatility * 100, false)}
                              </td>
                              <td className="py-2.5 text-right font-mono">
                                {formatPercent(
                                  (chosen.volatility -
                                    result.current.volatility) *
                                    100,
                                  false,
                                )}
                                pp
                              </td>
                            </tr>
                            <tr>
                              <td className="py-2.5 pr-3">
                                Max drawdown (past year)
                              </td>
                              <td className="py-2.5 pr-3 text-right font-mono">
                                {currentDrawdown === null
                                  ? "–"
                                  : formatPercent(currentDrawdown, false)}
                              </td>
                              <td className="py-2.5 pr-3 text-right font-mono">
                                {chosenDrawdown === null
                                  ? "–"
                                  : formatPercent(chosenDrawdown, false)}
                              </td>
                              <td className="py-2.5 text-right font-mono">
                                {currentDrawdown !== null &&
                                chosenDrawdown !== null
                                  ? `${formatPercent(chosenDrawdown - currentDrawdown, false)}pp`
                                  : "–"}
                              </td>
                            </tr>
                            <tr>
                              <td className="py-2.5 pr-3">
                                Largest single holding
                              </td>
                              <td className="py-2.5 pr-3 text-right font-mono">
                                {formatPercent(
                                  topWeight(result.currentWeights),
                                  false,
                                )}
                              </td>
                              <td className="py-2.5 pr-3 text-right font-mono">
                                {formatPercent(
                                  topWeight(chosen.weights),
                                  false,
                                )}
                              </td>
                              <td className="py-2.5 text-right font-mono">
                                {formatPercent(
                                  topWeight(chosen.weights) -
                                    topWeight(result.currentWeights),
                                  false,
                                )}
                                pp
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <div>
                          <h5 className="text-xs font-medium text-dash-muted">
                            Sector mix — yours now
                          </h5>
                          <ul className="mt-2 space-y-1 text-sm">
                            {sectorMix(result.currentWeights).map(
                              ([sector, weight]) => (
                                <li
                                  key={sector}
                                  className="flex justify-between gap-2"
                                >
                                  <span>{sector}</span>
                                  <span className="font-mono">
                                    {weight.toFixed(1)}%
                                  </span>
                                </li>
                              ),
                            )}
                          </ul>
                        </div>
                        <div>
                          <h5 className="text-xs font-medium text-dash-muted">
                            Sector mix — suggested
                          </h5>
                          <ul className="mt-2 space-y-1 text-sm">
                            {sectorMix(chosen.weights).map(
                              ([sector, weight]) => (
                                <li
                                  key={sector}
                                  className="flex justify-between gap-2"
                                >
                                  <span>{sector}</span>
                                  <span className="font-mono">
                                    {weight.toFixed(1)}%
                                  </span>
                                </li>
                              ),
                            )}
                          </ul>
                        </div>
                      </div>
                      <label className="mt-6 flex cursor-pointer items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={confirmSave}
                          onChange={(e) => setConfirmSave(e.target.checked)}
                        />
                        I understand this saves a note only — it does not place
                        any trade or change my holdings.
                      </label>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="dash-small-button"
                          onClick={() => setStep(3)}
                        >
                          ← Back
                        </button>
                        <button
                          type="button"
                          className="dash-primary px-4 py-2"
                          disabled={!confirmSave}
                          onClick={saveNote}
                        >
                          Save as note
                        </button>
                      </div>
                      {savedMessage && (
                        <p
                          role="status"
                          className="mt-3 text-sm text-dash-muted"
                        >
                          {savedMessage}
                        </p>
                      )}
                      {notes.length > 0 && (
                        <div className="mt-6">
                          <h5 className="text-xs font-medium text-dash-muted">
                            Saved notes
                          </h5>
                          <ul className="mt-2 space-y-2">
                            {notes.map((note, i) => (
                              <li
                                key={`${note.savedAt}-${i}`}
                                className="surface-inset flex flex-wrap items-center gap-x-3 gap-y-1 border px-3 py-2 text-sm"
                              >
                                <span className="font-medium">
                                  {note.profile}
                                </span>
                                <span className="text-dash-muted">
                                  {new Date(note.savedAt).toLocaleDateString(
                                    "en-IN",
                                  )}{" "}
                                  ·{" "}
                                  {formatPercent(
                                    note.expectedReturn * 100,
                                    false,
                                  )}{" "}
                                  return ·{" "}
                                  {formatPercent(note.volatility * 100, false)}{" "}
                                  volatility
                                </span>
                                <span className="font-mono text-xs text-dash-muted">
                                  {Object.entries(note.weights)
                                    .map(
                                      ([symbol, weight]) =>
                                        `${symbol} ${weight}%`,
                                    )
                                    .join(" · ")}
                                </span>
                                <button
                                  type="button"
                                  className="dash-small-button ml-auto"
                                  onClick={() => {
                                    const next = notes.filter(
                                      (_, j) => j !== i,
                                    );
                                    setNotes(next);
                                    try {
                                      localStorage.setItem(
                                        NOTES_KEY,
                                        JSON.stringify(next),
                                      );
                                    } catch {
                                      // See above.
                                    }
                                  }}
                                >
                                  Delete
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* No suggestion to compare against: `chosen` is null
                    when no holding beats the risk-free rate (or the
                    minimum-variance solve fails). Step 3 explains this,
                    but step 4 is reachable from the step nav even when
                    its "Compare and save" button is disabled — without
                    this branch the step renders blank. */}
                  {step === 4 && chosen === null && (
                    <div>
                      <h4 className="text-base font-semibold">
                        Step 4 — current vs suggested
                      </h4>
                      <p className="mt-3 text-sm text-dash-muted">
                        There is no suggested mix to compare against — no
                        holding&apos;s average return beats the risk-free rate
                        of {formatPercent(result.riskFreeRate * 100, false)}. At
                        this rate the model suggests holding cash rather than
                        any mix of these holdings. Lower the risk-free rate to
                        see an allocation.
                      </p>
                    </div>
                  )}
                </>
              );
            })()}
            <p className="text-xs leading-5 text-dash-muted">
              Computed from {result.days} shared trading days of daily closes
              over the last year, annualised over 252 trading days. Expected
              returns are the historical average. They describe the past year,
              not the next one. This is a model output, not investment advice:
              past returns do not predict future returns, and the optimiser
              knows nothing about a company&apos;s business.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
