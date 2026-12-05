"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearDeepLinkParams } from "../../../lib/deep-link";
import type {
  HistoryResponse,
  PortfolioSummary,
  ValuedHolding,
} from "../../../lib/market";
import {
  formatMoney,
  formatPercent,
  formatPrice,
  totalsByCurrency,
} from "../../../lib/market";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";
import { notifyChanged } from "../../../lib/activity-sync";
import { stockCardClick, stockCardKeyDown } from "../../../lib/stock-card";
import { CountUp } from "../../../components/fv-money";
import { Icon, PanelHeading } from "../../(module-one)/dashboard/ui";
import { Modal } from "../../(module-one)/dashboard/modal";
import {
  ReviewReceipt,
  ReviewStep,
} from "../../(module-one)/dashboard/review-step";
import { HoldingForm, type HoldingFormData } from "./holding-form";
import { PriceChart } from "./price-chart";

function GainCell({ holding }: { holding: ValuedHolding }) {
  if (!holding.priced || holding.gainLoss === null) {
    return <span className="text-dash-muted">–</span>;
  }
  const up = holding.gainLoss >= 0;
  const currency = holding.currency ?? "INR";
  return (
    <span className={up ? "market-positive" : "market-negative"}>
      {up ? "+" : "−"}
      {formatMoney(Math.abs(holding.gainLoss), currency)}
      {holding.gainLossPercent !== null &&
        ` (${formatPercent(holding.gainLossPercent)})`}
    </span>
  );
}

/**
 * Holding detail drawer (item 46): mini chart, your position, and
 * actions — Add more, Reduce, Remove, Set alert — without leaving the
 * portfolio page. Esc closes, focus returns to the row's Details button.
 */
function HoldingDrawer({
  holding,
  weight,
  onClose,
  onEdit,
  onRemove,
}: {
  holding: ValuedHolding;
  weight: number | null;
  onClose: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [historyError, setHistoryError] = useState("");
  useEffect(() => {
    let active = true;
    activityRequest<HistoryResponse>(
      `/api/market/history/${encodeURIComponent(holding.symbol)}?range=3mo`,
    )
      .then((data) => {
        if (active) setHistory(data);
      })
      .catch((caught: unknown) => {
        if (active) setHistoryError(activityError(caught));
      });
    return () => {
      active = false;
    };
  }, [holding.symbol]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const currency = holding.currency ?? "INR";
  return (
    <aside
      className="holding-drawer"
      role="dialog"
      aria-label={`Details for ${holding.symbol}`}
    >
      <div className="desk-heading">
        <div>
          <h3>{holding.name ?? holding.symbol}</h3>
          <p className="desk-muted">
            {holding.symbol} · bought {holding.buyDate}
          </p>
        </div>
        <button
          type="button"
          className="dash-small-button"
          onClick={onClose}
          autoFocus
        >
          Close (Esc)
        </button>
      </div>
      {history ? (
        <PriceChart bars={history.bars} currency={currency} />
      ) : historyError ? (
        <p role="alert" className="desk-muted">
          {historyError}
        </p>
      ) : (
        <p role="status" className="desk-muted">
          Loading chart…
        </p>
      )}
      <dl className="holding-facts">
        <div>
          <dt>Quantity</dt>
          <dd>{holding.quantity}</dd>
        </div>
        <div>
          <dt>Average cost</dt>
          <dd>{formatPrice(holding.buyPrice, currency)}</dd>
        </div>
        <div>
          <dt>Current price</dt>
          <dd>
            {holding.currentPrice !== null
              ? formatPrice(holding.currentPrice, currency)
              : "–"}
          </dd>
        </div>
        <div>
          <dt>Invested</dt>
          <dd>{formatMoney(holding.investedValue, currency)}</dd>
        </div>
        <div>
          <dt>Current value</dt>
          <dd>
            {holding.currentValue !== null
              ? formatMoney(holding.currentValue, currency)
              : "–"}
          </dd>
        </div>
        <div>
          <dt>Total P&amp;L</dt>
          <dd>
            <GainCell holding={holding} />
          </dd>
        </div>
        <div>
          <dt>Day P&amp;L</dt>
          <dd>
            {holding.dayGainLoss === null || holding.dayGainLoss === undefined
              ? "–"
              : formatMoney(holding.dayGainLoss, currency)}
          </dd>
        </div>
        <div>
          <dt>Dividend yield</dt>
          <dd>
            {holding.dividendYield === null ||
            holding.dividendYield === undefined
              ? "Not reported"
              : `${(holding.dividendYield * 100).toFixed(2)}%`}
          </dd>
        </div>
        <div>
          <dt>Weight of priced holdings</dt>
          <dd>{weight === null ? "–" : `${weight.toFixed(1)}%`}</dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="dash-primary px-3 py-2"
          onClick={onEdit}
        >
          Add more / edit
        </button>
        <Link
          className="dash-small-button"
          href={`/market/alerts?symbol=${encodeURIComponent(holding.symbol)}`}
        >
          Set alert
        </Link>
        <Link
          className="dash-small-button"
          href={`/market/stock/${encodeURIComponent(holding.symbol)}`}
        >
          Open stock page
        </Link>
        <button type="button" className="dash-small-button" onClick={onRemove}>
          Remove holding
        </button>
      </div>
    </aside>
  );
}

type HoldingsView = "table" | "showcase" | "grid" | "deck";

/** 3-month history for one holding's chart, shared by Showcase and Deck. */
function useHoldingHistory(symbol: string) {
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [historyError, setHistoryError] = useState("");
  useEffect(() => {
    let active = true;
    activityRequest<HistoryResponse>(
      `/api/market/history/${encodeURIComponent(symbol)}?range=3mo`,
    )
      .then((data) => {
        if (active) setHistory(data);
      })
      .catch((caught: unknown) => {
        if (active) setHistoryError(activityError(caught));
      });
    return () => {
      active = false;
    };
  }, [symbol]);
  return { history, historyError };
}

function HoldingChart({ holding }: { holding: ValuedHolding }) {
  const { history, historyError } = useHoldingHistory(holding.symbol);
  const currency = holding.currency ?? "INR";
  if (history) return <PriceChart bars={history.bars} currency={currency} />;
  if (historyError)
    return (
      <p role="alert" className="desk-muted">
        {historyError}
      </p>
    );
  return (
    <p role="status" className="desk-muted">
      Loading chart…
    </p>
  );
}

function holdingWeight(
  holding: ValuedHolding,
  summary: PortfolioSummary | null,
): number | null {
  if (
    !holding.priced ||
    holding.currentValue === null ||
    !summary ||
    summary.totals.totalValue <= 0
  )
    return null;
  return (holding.currentValue / summary.totals.totalValue) * 100;
}

function largestHolding(holdings: ValuedHolding[]): ValuedHolding | null {
  const priced = holdings.filter((h) => h.priced && h.currentValue !== null);
  if (priced.length === 0) return holdings[0] ?? null;
  return priced.reduce((a, b) =>
    (b.currentValue ?? 0) > (a.currentValue ?? 0) ? b : a,
  );
}

/**
 * Tag pills derived only from the holding record itself: its sector,
 * and #Dividend when a yield is reported. #LargeCap / #SIP need
 * market-cap and SIP data the holding record does not carry, so they
 * are never guessed — a holding without a tag simply shows fewer pills.
 */
function holdingTags(holding: ValuedHolding): string[] {
  const tags: string[] = [];
  if (holding.sector) tags.push(`#${holding.sector.replace(/\s+/g, "")}`);
  if (
    holding.dividendYield !== null &&
    holding.dividendYield !== undefined &&
    holding.dividendYield > 0
  )
    tags.push("#Dividend");
  return tags;
}

/**
 * The same priced total the table footer shows, derived from the same
 * holdings by the same function — every view states the same totals.
 */
function HoldingsTotalsLine({ holdings }: { holdings: ValuedHolding[] }) {
  const groups = totalsByCurrency(holdings);
  if (groups.length === 0) return null;
  return (
    <p className="mt-3 text-xs leading-5 text-dash-muted">
      {groups
        .map(
          (group) =>
            `Priced total ${formatMoney(group.totalValue, group.currency)} · Gain/loss ${formatMoney(group.totalGainLoss, group.currency)}`,
        )
        .join(" · ")}
    </p>
  );
}

/** Showcase: the largest holding by current value, with its chart. */
export function HoldingsShowcase({
  holdings,
  summary,
  onDetails,
}: {
  holdings: ValuedHolding[];
  summary: PortfolioSummary | null;
  onDetails: (holding: ValuedHolding) => void;
}) {
  const featured = largestHolding(holdings);
  if (!featured) return null;
  const currency = featured.currency ?? "INR";
  const weight = holdingWeight(featured, summary);
  return (
    <div
      id="portfolio-featured"
      data-fv-card="Featured holding"
      className="dash-panel mt-4 stock-card"
      tabIndex={0}
      onClick={stockCardClick}
      onKeyDown={stockCardKeyDown}
    >
      <p className="text-xs font-semibold tracking-wide text-dash-muted uppercase">
        Featured holding · largest by current value
      </p>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xl font-semibold">
          <Link
            href={`/market/stock/${encodeURIComponent(featured.symbol)}`}
            className="hover:text-dash-accent"
          >
            {featured.name ?? featured.symbol}
          </Link>
        </h3>
        <p className="font-fv-serif text-2xl tabular-nums">
          {featured.priced && featured.currentPrice !== null
            ? formatPrice(featured.currentPrice, currency)
            : "–"}
        </p>
      </div>
      <p className="mt-1 text-sm text-dash-muted">
        {featured.symbol} · bought {featured.buyDate} ·{" "}
        {featured.sector ?? "No sector"} ·{" "}
        {weight === null ? "–" : `${weight.toFixed(1)}% of priced holdings`}
      </p>
      <div className="mt-4">
        <HoldingChart holding={featured} />
      </div>
      <dl className="holding-facts mt-4">
        <div>
          <dt>Current value</dt>
          <dd>
            {featured.currentValue !== null ? (
              <CountUp
                value={featured.currentValue}
                format={(current) => formatMoney(current, currency)}
                from={0}
              />
            ) : (
              "–"
            )}
          </dd>
        </div>
        <div>
          <dt>Total P&amp;L</dt>
          <dd>
            <GainCell holding={featured} />
          </dd>
        </div>
      </dl>
      <HoldingsTotalsLine holdings={holdings} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="dash-small-button"
          onClick={() => onDetails(featured)}
        >
          Details
        </button>
        <Link
          className="dash-small-button"
          href={`/market/stock/${encodeURIComponent(featured.symbol)}`}
        >
          Open stock page
        </Link>
      </div>
    </div>
  );
}

/** Grid: one compact card per holding, with tag pills. */
export function HoldingsGrid({
  holdings,
  summary,
  onDetails,
}: {
  holdings: ValuedHolding[];
  summary: PortfolioSummary | null;
  onDetails: (holding: ValuedHolding) => void;
}) {
  return (
    <div className="mt-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {holdings.map((holding) => {
          const currency = holding.currency ?? "INR";
          const weight = holdingWeight(holding, summary);
          const tags = holdingTags(holding);
          return (
            <article
              key={holding.id}
              className="dash-panel stock-card"
              tabIndex={0}
              onClick={stockCardClick}
              onKeyDown={stockCardKeyDown}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-medium">
                  <Link
                    href={`/market/stock/${encodeURIComponent(holding.symbol)}`}
                    className="hover:text-dash-accent"
                  >
                    {holding.name ?? holding.symbol}
                  </Link>
                </h3>
                <span className="font-mono text-sm">
                  {holding.priced && holding.currentPrice !== null
                    ? formatPrice(holding.currentPrice, currency)
                    : "–"}
                </span>
              </div>
              <p className="mt-1 font-mono text-xs text-dash-muted">
                {holding.symbol} ·{" "}
                {weight === null ? "–" : `${weight.toFixed(1)}%`}
              </p>
              <p className="mt-3 font-fv-serif text-2xl tabular-nums">
                {holding.priced && holding.currentValue !== null
                  ? formatMoney(holding.currentValue, currency)
                  : "–"}
              </p>
              <p className="mt-1 text-sm">
                <GainCell holding={holding} />
              </p>
              {tags.length > 0 && (
                <p className="mt-3 flex flex-wrap gap-1">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-lg border border-dash-border px-2 py-0.5 text-xs text-dash-muted"
                    >
                      {tag}
                    </span>
                  ))}
                </p>
              )}
              <button
                type="button"
                className="dash-small-button mt-3"
                onClick={() => onDetails(holding)}
              >
                Details
              </button>
            </article>
          );
        })}
      </div>
      <HoldingsTotalsLine holdings={holdings} />
    </div>
  );
}

/**
 * Deck: step through the holdings one card at a time. Front: price +
 * chart. Flip: fundamentals from the holding record. P/E and the
 * 52-week range are not stored on a holding, so the back says so and
 * links to the stock page instead of guessing them. Arrow keys step
 * on desktop.
 */
export function HoldingsDeck({
  holdings,
  summary,
  onDetails,
  initialFlipped = false,
}: {
  holdings: ValuedHolding[];
  summary: PortfolioSummary | null;
  onDetails: (holding: ValuedHolding) => void;
  initialFlipped?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(initialFlipped);
  const step = useCallback(
    (delta: number) => {
      setFlipped(false);
      setIndex((i) => Math.max(0, Math.min(holdings.length - 1, i + delta)));
    },
    [holdings.length],
  );
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      )
        return;
      if (event.key === "ArrowRight") step(1);
      else if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);
  const safeIndex =
    holdings.length === 0 ? 0 : Math.min(index, holdings.length - 1);
  const holding = holdings[safeIndex] ?? null;
  if (!holding) return null;
  const currency = holding.currency ?? "INR";
  const weight = holdingWeight(holding, summary);
  return (
    <div
      className="dash-panel mt-4 stock-card"
      tabIndex={0}
      onClick={stockCardClick}
      onKeyDown={stockCardKeyDown}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-dash-muted uppercase">
          Holding {safeIndex + 1} of {holdings.length}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className="fv4-square-arrow"
            aria-label="Previous holding"
            disabled={safeIndex === 0}
            onClick={() => step(-1)}
          >
            ←
          </button>
          <button
            type="button"
            className="fv4-square-arrow"
            aria-label="Next holding"
            disabled={safeIndex === holdings.length - 1}
            onClick={() => step(1)}
          >
            →
          </button>
          <button
            type="button"
            className="dash-small-button"
            aria-pressed={flipped}
            onClick={() => setFlipped((f) => !f)}
          >
            {flipped ? "Show price" : "Show fundamentals"}
          </button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xl font-semibold">
          <Link
            href={`/market/stock/${encodeURIComponent(holding.symbol)}`}
            className="hover:text-dash-accent"
          >
            {holding.name ?? holding.symbol}
          </Link>
        </h3>
        <p className="font-fv-serif text-2xl tabular-nums">
          {holding.priced && holding.currentPrice !== null
            ? formatPrice(holding.currentPrice, currency)
            : "–"}
        </p>
      </div>
      <p className="mt-1 text-sm text-dash-muted">
        {holding.symbol} · bought {holding.buyDate} ·{" "}
        {holding.sector ?? "No sector"} ·{" "}
        {weight === null ? "–" : `${weight.toFixed(1)}% of priced holdings`}
      </p>
      {flipped ? (
        <dl className="holding-facts mt-4">
          <div>
            <dt>Quantity</dt>
            <dd>{holding.quantity}</dd>
          </div>
          <div>
            <dt>Average cost</dt>
            <dd>{formatPrice(holding.buyPrice, currency)}</dd>
          </div>
          <div>
            <dt>Invested</dt>
            <dd>{formatMoney(holding.investedValue, currency)}</dd>
          </div>
          <div>
            <dt>Current value</dt>
            <dd>
              {holding.currentValue !== null
                ? formatMoney(holding.currentValue, currency)
                : "–"}
            </dd>
          </div>
          <div>
            <dt>Total P&amp;L</dt>
            <dd>
              <GainCell holding={holding} />
            </dd>
          </div>
          <div>
            <dt>Dividend yield</dt>
            <dd>
              {holding.dividendYield === null ||
              holding.dividendYield === undefined
                ? "Not reported"
                : `${(holding.dividendYield * 100).toFixed(2)}%`}
            </dd>
          </div>
        </dl>
      ) : (
        <div className="mt-4">
          <HoldingChart holding={holding} />
        </div>
      )}
      {flipped && (
        <p className="mt-4 text-sm leading-6 text-dash-muted">
          P/E and the 52-week range aren&apos;t stored on a holding —{" "}
          <Link
            className="desk-link"
            href={`/market/stock/${encodeURIComponent(holding.symbol)}`}
          >
            see them on the stock page →
          </Link>
        </p>
      )}
      <HoldingsTotalsLine holdings={holdings} />
      <div className="mt-4">
        <button
          type="button"
          className="dash-small-button"
          onClick={() => onDetails(holding)}
        >
          Details
        </button>
      </div>
    </div>
  );
}

export function HoldingsSection({
  summary,
  loading,
  error,
  onChanged,
  initialView = "table",
  /** Item 6 (command palette deep-link): open the add-holding form on load. */
  initialShowAdd = false,
}: {
  summary: PortfolioSummary | null;
  loading: boolean;
  error: string;
  onChanged: () => void;
  initialView?: HoldingsView;
  initialShowAdd?: boolean;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  // Item 6 — open the add form once, on first paint, when deep-linked.
  // The guard resets when the trigger clears (closing the form strips
  // ?dialog= from the URL), so the action reopens on a repeat pick.
  const addLinked = useRef(false);
  useEffect(() => {
    if (!initialShowAdd) {
      addLinked.current = false;
      return;
    }
    if (addLinked.current) return;
    addLinked.current = true;
    setShowAdd(true);
  }, [initialShowAdd]);
  const [editing, setEditing] = useState<ValuedHolding | null>(null);
  const [removing, setRemoving] = useState<ValuedHolding | null>(null);
  const [selected, setSelected] = useState<ValuedHolding | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  // Phase 4: the removal review's receipt, shown after Confirm.
  const [removeReceipt, setRemoveReceipt] = useState<{
    id: string;
    symbol: string;
  } | null>(null);
  // Phase 3: Showcase / Grid / Deck render the same holdings data as
  // the table; switching is an instant state change.
  const [view, setView] = useState<HoldingsView>(initialView);

  async function addHolding(data: HoldingFormData) {
    const saved = await activityRequest<{ id?: string }>("/api/holdings", {
      method: "POST",
      body: JSON.stringify(data),
    });
    setActionError("");
    // Same screen updates without refresh: the summary refetches via
    // onChanged, and any other subscriber (optimizer, overview) via sync.
    notifyChanged(["holdings", "portfolio", "market"]);
    onChanged();
    // Phase 4: the saved holding carries the receipt reference.
    return saved;
  }

  async function updateHolding(data: HoldingFormData) {
    if (!editing) return;
    const saved = await activityRequest<{ id?: string }>(
      `/api/holdings/${encodeURIComponent(editing.id)}`,
      {
        method: "PUT",
        body: JSON.stringify(data),
      },
    );
    setActionError("");
    notifyChanged(["holdings", "portfolio", "market"]);
    onChanged();
    return saved;
  }

  async function removeHolding() {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      await activityRequest(
        `/api/holdings/${encodeURIComponent(removing.id)}`,
        { method: "DELETE" },
      );
      setActionError("");
      // Phase 4: the removal is confirmed by a receipt, not by
      // closing the dialog — the record's id is the reference.
      setRemoveReceipt({ id: removing.id, symbol: removing.symbol });
      notifyChanged(["holdings", "portfolio", "market"]);
      onChanged();
    } catch (caught) {
      setActionError(activityError(caught));
    } finally {
      setRemoveBusy(false);
    }
  }

  const holdings = summary?.holdings ?? [];

  return (
    <section id="holdings" aria-label="Holdings" className="scroll-mt-24">
      <PanelHeading icon="wallet" title="Holdings">
        <button
          type="button"
          className="dash-primary h-8 gap-1.5 px-3"
          onClick={() => setShowAdd(true)}
        >
          <Icon name="plus" className="size-3.5" />
          Add holding
        </button>
      </PanelHeading>
      <div
        className="mt-4 flex flex-wrap gap-1 rounded-full border border-fv-hairline bg-fv-paper p-1"
        role="group"
        aria-label="Holdings view"
      >
        {(
          [
            ["table", "Table"],
            ["showcase", "Showcase"],
            ["grid", "Grid"],
            ["deck", "Deck"],
          ] as [HoldingsView, string][]
        ).map(([option, label]) => (
          <button
            key={option}
            type="button"
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              view === option ? "bg-fv-volt fv-on-volt" : "text-fv-muted"
            }`}
            aria-pressed={view === option}
            onClick={() => setView(option)}
          >
            {label}
          </button>
        ))}
      </div>
      {(loading || error || holdings.length === 0 || view === "table") && (
        <div
          id="portfolio-holdings"
          data-fv-card="Holdings"
          className="dash-panel mt-4 overflow-x-auto p-0 contain-paint"
          tabIndex={0}
        >
          {loading ? (
            <p role="status" className="p-6 text-sm text-dash-muted">
              Loading holdings…
            </p>
          ) : error ? (
            <p role="alert" className="p-6 text-sm text-dash-red">
              {error}
            </p>
          ) : holdings.length === 0 ? (
            <p className="p-6 text-sm text-dash-muted">
              No holdings yet. Add one to track its value, gains and sector, or
              open a stock page and add it from there with the price prefilled.
            </p>
          ) : (
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-dash-border text-xs text-dash-muted">
                  <th scope="col" className="px-5 py-3 font-medium">
                    Holding
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Quantity
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Average cost
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Current price
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Current value
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Gain / loss
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Day P&amp;L
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Dividend yield
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Weight of priced
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dash-border">
                {holdings.map((holding) => (
                  <tr
                    key={holding.id}
                    tabIndex={0}
                    className="stock-card"
                    onClick={stockCardClick}
                    onKeyDown={stockCardKeyDown}
                  >
                    <td className="px-5 py-3">
                      <Link
                        href={`/market/stock/${encodeURIComponent(holding.symbol)}`}
                        className="font-medium text-dash-text hover:text-dash-accent"
                      >
                        {holding.name ?? holding.symbol}
                      </Link>
                      <p className="mt-0.5 font-mono text-xs text-dash-muted">
                        {holding.symbol} · bought {holding.buyDate}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {holding.quantity}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {formatPrice(holding.buyPrice, holding.currency ?? "INR")}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {holding.priced && holding.currentPrice !== null ? (
                        <>
                          {formatPrice(
                            holding.currentPrice,
                            holding.currency ?? "INR",
                          )}
                          {holding.stale && (
                            <span className="mt-0.5 block text-xs text-dash-warning">
                              Last known
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-dash-muted">–</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {holding.priced && holding.currentValue !== null
                        ? formatMoney(
                            holding.currentValue,
                            holding.currency ?? "INR",
                          )
                        : "–"}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      <GainCell holding={holding} />
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {holding.dayGainLoss === null ||
                      holding.dayGainLoss === undefined
                        ? "–"
                        : formatMoney(
                            holding.dayGainLoss,
                            holding.currency ?? "INR",
                          )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {holding.dividendYield === null ||
                      holding.dividendYield === undefined
                        ? "–"
                        : `${(holding.dividendYield * 100).toFixed(2)}%`}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {holding.priced &&
                      holding.currentValue !== null &&
                      summary &&
                      summary.totals.totalValue > 0
                        ? formatPercent(
                            (holding.currentValue / summary.totals.totalValue) *
                              100,
                            false,
                          )
                        : "–"}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className="dash-small-button"
                          aria-label={`Details for ${holding.symbol}`}
                          onClick={() => setSelected(holding)}
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          className="dash-icon-button !size-7 !min-w-7 !border-transparent !bg-none !shadow-none"
                          aria-label={`Edit ${holding.symbol}`}
                          onClick={() => setEditing(holding)}
                        >
                          <Icon name="edit" className="size-4" />
                        </button>
                        <button
                          type="button"
                          className="dash-icon-button !size-7 !min-w-7 !border-transparent !bg-none !shadow-none hover:!text-dash-red"
                          aria-label={`Remove ${holding.symbol}`}
                          onClick={() => setRemoving(holding)}
                        >
                          <Icon name="trash" className="size-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-dash-border font-medium">
                  <th className="px-5 py-3 text-left" scope="row">
                    Priced total
                  </th>
                  <td colSpan={3} />
                  <td className="text-right">
                    {holdings.some((h) => h.priced)
                      ? totalsByCurrency(holdings)
                          .map((group) =>
                            formatMoney(group.totalValue, group.currency),
                          )
                          .join(" · ")
                      : "–"}
                  </td>
                  <td className="px-3 text-right">
                    {holdings.some((h) => h.priced)
                      ? totalsByCurrency(holdings)
                          .map((group) =>
                            formatMoney(group.totalGainLoss, group.currency),
                          )
                          .join(" · ")
                      : "–"}
                  </td>
                  <td colSpan={3} />
                  <td />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      )}
      {!loading && !error && holdings.length > 0 && view === "showcase" && (
        <HoldingsShowcase
          holdings={holdings}
          summary={summary}
          onDetails={setSelected}
        />
      )}
      {!loading && !error && holdings.length > 0 && view === "grid" && (
        <HoldingsGrid
          holdings={holdings}
          summary={summary}
          onDetails={setSelected}
        />
      )}
      {!loading && !error && holdings.length > 0 && view === "deck" && (
        <HoldingsDeck
          holdings={holdings}
          summary={summary}
          onDetails={setSelected}
        />
      )}
      {selected && (
        <HoldingDrawer
          holding={selected}
          weight={
            selected.priced &&
            selected.currentValue !== null &&
            summary &&
            summary.totals.totalValue > 0
              ? (selected.currentValue / summary.totals.totalValue) * 100
              : null
          }
          onClose={() => setSelected(null)}
          onEdit={() => {
            setSelected(null);
            setEditing(selected);
          }}
          onRemove={() => {
            setSelected(null);
            setRemoving(selected);
          }}
        />
      )}
      {actionError && (
        <p role="alert" className="mt-3 text-sm text-dash-red">
          {actionError}
        </p>
      )}
      {view === "table" && (
        <p className="mt-3 text-xs leading-5 text-on-canvas-muted">
          One row per symbol: adding the same symbol again is rejected, so edit
          the row instead when you buy more. Values come from the portfolio
          summary, so they always match the totals above. Each holding is valued
          in its own currency. Totals are shown per currency, never added across
          currencies.
        </p>
      )}

      {showAdd && (
        <HoldingForm
          title="Add a holding"
          submitLabel="Add holding"
          initial={{}}
          onSubmit={addHolding}
          onClose={() => {
            setShowAdd(false);
            // Item 6 — the add form consumed its ?dialog= trigger;
            // strip it so the palette action can reopen the form.
            clearDeepLinkParams(router, pathname, ["dialog"]);
          }}
        />
      )}
      {editing && (
        <HoldingForm
          title={`Edit ${editing.symbol}`}
          submitLabel="Save changes"
          initial={{
            symbol: editing.symbol,
            name: editing.name ?? undefined,
            sector: editing.sector ?? undefined,
            quantity: editing.quantity,
            buyPrice: editing.buyPrice,
            buyDate: editing.buyDate,
            currency: editing.currency ?? "INR",
          }}
          lockSymbol
          onSubmit={updateHolding}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <Modal
          title={`Remove ${removing.symbol}?`}
          onClose={() => {
            setRemoving(null);
            setRemoveReceipt(null);
          }}
          busy={removeBusy}
        >
          {removeReceipt ? (
            <ReviewReceipt
              reference={removeReceipt.id}
              summary={`${removeReceipt.symbol} removed from your holdings.`}
              onDone={() => {
                setRemoving(null);
                setRemoveReceipt(null);
              }}
            />
          ) : (
            <ReviewStep
              title="Review this removal"
              intro="Check every detail before removing. Your portfolio totals will update right away."
              facts={[
                {
                  label: "Holding",
                  value: removing.name
                    ? `${removing.name} (${removing.symbol})`
                    : removing.symbol,
                },
                { label: "Quantity", value: String(removing.quantity) },
                {
                  label: "Average cost",
                  value: formatPrice(
                    removing.buyPrice,
                    removing.currency ?? "INR",
                  ),
                },
                { label: "Buy date", value: removing.buyDate },
                ...(removing.priced && removing.currentValue !== null
                  ? [
                      {
                        label: "Current value",
                        value: formatMoney(
                          removing.currentValue,
                          removing.currency ?? "INR",
                        ),
                      },
                    ]
                  : []),
              ].map((fact) => ({
                ...fact,
                onChange: () => setRemoving(null),
              }))}
              confirmLabel="Remove holding"
              onConfirm={() => void removeHolding()}
              onBack={() => setRemoving(null)}
              saving={removeBusy}
              error={actionError}
            />
          )}
        </Modal>
      )}
    </section>
  );
}
