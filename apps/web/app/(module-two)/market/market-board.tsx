"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  formatFetchedAt,
  formatPercent,
  formatPrice,
  type CalendarEvent,
  type HistoryResponse,
  type MarketQuote,
  type MoversItem,
  type MoversResponse,
  type OverviewResponse,
} from "../../../lib/market";
import {
  formatMarketCapCrore,
  type NewsArticle,
  type ScreenedStock,
  type ScreenResponse,
} from "../../../lib/rag";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";
import { notifyChanged } from "../../../lib/activity-sync";
import {
  BreadthPanel,
  NewsEventsRail,
  SectorHeatmap,
  Sparkline,
} from "./overview-panels";
import { useMarketData } from "./market-data";
import { GlobalTop10 } from "./global-top10";

const points = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

function rangePosition(
  price: number | null,
  low: number | null,
  high: number | null,
) {
  if (price == null || low == null || high == null || high <= low) return null;
  return Math.max(0, Math.min(100, ((price - low) / (high - low)) * 100));
}

/** Day change as a ▲/▼ pill — the arrow always pairs with the colour,
 * so the direction never relies on colour alone. */
export function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="text-dash-muted">–</span>;
  if (value === 0)
    return (
      <span className="fv4-change-pill fv4-flat">— {formatPercent(value)}</span>
    );
  const up = value > 0;
  return (
    <span className={`fv4-change-pill ${up ? "fv4-up" : "fv4-down"}`}>
      {up ? "▲" : "▼"} {formatPercent(value)}
    </span>
  );
}

function StockName({ stock }: { stock: ScreenedStock }) {
  return (
    <Link
      href={`/market/stock/${encodeURIComponent(stock.symbol)}`}
      className="stock-identity"
    >
      <strong>{stock.symbol.replace(/\.(NS|BO)$/, "")}</strong>
      <small>
        {stock.name ?? stock.symbol}
        {stock.sector && ` · ${stock.sector}`}
      </small>
    </Link>
  );
}

function RangeTrack({
  price,
  low,
  high,
}: {
  price: number | null;
  low: number | null;
  high: number | null;
}) {
  const position = rangePosition(price, low, high);
  if (position === null) return null;
  return (
    <div
      className="annual-range"
      aria-label={`${position.toFixed(0)}% through the annual range`}
    >
      <div>
        <i style={{ left: `${position}%` }} />
      </div>
      <small>
        {points.format(low!)} – {points.format(high!)}
      </small>
    </div>
  );
}

function rsiReading(value: number | null) {
  if (value === null) return "Not enough history";
  if (value >= 70) return "Overbought (above 70)";
  if (value <= 30) return "Oversold (below 30)";
  return "Neutral (30–70)";
}

function rsiLabel(value: number | null) {
  if (value === null) return "–";
  if (value >= 70) return "Overbought";
  if (value <= 30) return "Oversold";
  return "Neutral";
}

function trend(s: ScreenedStock) {
  if (s.sma20 === null || s.price === null) return "";
  const relation =
    s.price === s.sma20 ? "At" : s.price > s.sma20 ? "Above" : "Below";
  const averages =
    s.sma50 === null
      ? ""
      : s.sma20 === s.sma50
        ? " · 20 = 50"
        : s.sma20 > s.sma50
          ? " · 20 > 50"
          : " · 20 < 50";
  return `${relation} SMA-20${averages}`;
}

type SortKey =
  | "symbol"
  | "price"
  | "changePercent"
  | "change1moPercent"
  | "marketCap"
  | "trailingPE"
  | "rsi14"
  | "range"
  | "trend"
  | "volume";

export function StockTable({
  stocks,
  screening = false,
  reasons,
  /** §7 #10: symbols in the screened universe with no price in this
   * screen — listed as "No price today" instead of vanishing. */
  unpriced = [],
  /** Seed for the Table/Compact toggle (tests render compact directly). */
  initialDensity = "table",
}: {
  stocks: ScreenedStock[];
  screening?: boolean;
  /** Item 54: per-row "why it matched" text, when the caller has filters. */
  reasons?: (stock: ScreenedStock) => string[];
  unpriced?: string[];
  initialDensity?: "table" | "compact";
}) {
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({
    key: "marketCap",
    ascending: false,
  });
  // Compact/Table toggle (Phase 4): compact hides the Volume and RSI
  // columns and tightens the rows; the full table keeps all 7 columns.
  // The header filter and the body cells must agree — both hide Volume
  // and RSI in compact, or the header and rows misalign.
  const [density, setDensity] = useState<"table" | "compact">(initialDensity);
  const [watchBusy, setWatchBusy] = useState<string | null>(null);
  const [watchError, setWatchError] = useState("");
  const columns: [SortKey, string][] = (
    [
      ["symbol", "Stock"],
      ["price", "Price"],
      ["changePercent", "Day"],
      ["change1moPercent", "1 month"],
      ["volume", "Volume"],
      ["marketCap", "Market cap"],
      ["trailingPE", "P/E"],
      ["rsi14", "RSI 14"],
      screening ? ["trend", "Trend"] : ["range", "52-week range"],
    ] as [SortKey, string][]
  ).filter(
    ([key]) => density === "table" || (key !== "volume" && key !== "rsi14"),
  );
  function sortValue(s: ScreenedStock) {
    if (sort.key === "range")
      return rangePosition(
        s.price,
        s.fiftyTwoWeekLow ?? null,
        s.fiftyTwoWeekHigh ?? null,
      );
    if (sort.key === "trend") return trend(s);
    return s[sort.key];
  }
  const sorted = [...stocks].sort((a, b) => {
    const left = sortValue(a),
      right = sortValue(b);
    if (left === null || left === undefined)
      return right === null || right === undefined ? 0 : 1;
    if (right === null || right === undefined) return -1;
    const delta =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : String(left).localeCompare(String(right));
    return (
      (sort.ascending ? delta : -delta) || a.symbol.localeCompare(b.symbol)
    );
  });
  async function addToWatchlist(stock: ScreenedStock) {
    setWatchError("");
    setWatchBusy(stock.symbol);
    try {
      await activityRequest("/api/watchlist", {
        method: "POST",
        body: JSON.stringify({
          symbol: stock.symbol,
          name: stock.name ?? undefined,
        }),
      });
      notifyChanged(["watchlist", "market"]);
    } catch (caught) {
      setWatchError(activityError(caught));
    } finally {
      setWatchBusy(null);
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="fv4-mono-label">Prices 15-min delayed · Yahoo Finance</p>
        <div
          className="flex gap-1 rounded-full border border-fv-hairline bg-fv-paper p-1"
          role="group"
          aria-label="Table density"
        >
          {(
            [
              ["table", "Table"],
              ["compact", "Compact"],
            ] as ["table" | "compact", string][]
          ).map(([option, label]) => (
            <button
              key={option}
              type="button"
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                density === option ? "bg-fv-volt fv-on-volt" : "text-fv-muted"
              }`}
              aria-pressed={density === option}
              onClick={() => setDensity(option)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        className="stock-table-scroll mt-3"
        tabIndex={0}
        role="region"
        aria-label="Stocks table, scrollable"
      >
        <table className="stock-table">
          <thead>
            <tr>
              {columns.map(([key, label]) => (
                <th
                  key={key}
                  scope="col"
                  aria-sort={
                    sort.key === key
                      ? sort.ascending
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort({
                        key,
                        ascending:
                          sort.key === key ? !sort.ascending : key === "symbol",
                      })
                    }
                  >
                    {label}{" "}
                    {sort.key === key ? (sort.ascending ? "↑" : "↓") : ""}
                  </button>
                </th>
              ))}
              {reasons && <th scope="col">Why matched</th>}
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => (
              <tr
                key={s.symbol}
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    event.currentTarget.querySelector("a")?.click();
                  }
                }}
                onClick={(event) => {
                  if (
                    event.target instanceof Element &&
                    !event.target.closest("a,button") &&
                    !window.getSelection()?.toString()
                  ) {
                    event.currentTarget.querySelector("a")?.click();
                  }
                }}
              >
                <td>
                  <StockName stock={s} />
                </td>
                <td data-label="Price">
                  {s.price === null ? "" : formatPrice(s.price, s.currency)}
                  <small>
                    {s.stale ? "Last known · " : ""}
                    {s.fetchedAt && formatFetchedAt(s.fetchedAt)}
                  </small>
                </td>
                <td data-label="Day">
                  <Change value={s.changePercent} />
                </td>
                <td data-label="1 month">
                  <Change value={s.change1moPercent} />
                </td>
                {density === "table" && (
                  <td data-label="Volume">
                    {s.volume === null || s.volume === undefined ? (
                      <span className="text-xs text-dash-muted">
                        Volume unavailable
                      </span>
                    ) : (
                      points.format(s.volume)
                    )}
                  </td>
                )}
                <td data-label="Market cap">
                  {s.currency && s.currency !== "INR" && s.marketCap !== null
                    ? formatPrice(s.marketCap, s.currency)
                    : formatMarketCapCrore(s.marketCap)}
                </td>
                <td data-label="P/E">{s.trailingPE?.toFixed(2) ?? "–"}</td>
                {density === "table" && (
                  <td
                    data-label="RSI 14"
                    title={`RSI 14: ${rsiReading(s.rsi14)}`}
                  >
                    {s.rsi14?.toFixed(1) ?? "–"}{" "}
                    <small>{rsiLabel(s.rsi14)}</small>
                  </td>
                )}
                <td data-label={screening ? "Trend" : "52-week range"}>
                  {screening ? (
                    trend(s)
                  ) : (
                    <RangeTrack
                      price={s.price}
                      low={s.fiftyTwoWeekLow ?? null}
                      high={s.fiftyTwoWeekHigh ?? null}
                    />
                  )}
                </td>
                {reasons && (
                  <td
                    data-label="Why matched"
                    className="text-xs leading-5 text-dash-muted"
                  >
                    {reasons(s).join(" · ") || "–"}
                  </td>
                )}
                <td data-label="Actions">
                  <span className="row-actions">
                    <Link
                      href={`/market/stock/${encodeURIComponent(s.symbol)}`}
                    >
                      Chart
                    </Link>
                    <button
                      type="button"
                      disabled={watchBusy === s.symbol}
                      onClick={() => void addToWatchlist(s)}
                    >
                      {watchBusy === s.symbol ? "Adding…" : "Watch"}
                    </button>
                    <Link
                      href={`/market/stock/${encodeURIComponent(s.symbol)}?action=add-holding`}
                    >
                      Add holding
                    </Link>
                    <Link
                      href={`/market/alerts?symbol=${encodeURIComponent(s.symbol)}`}
                    >
                      Set alert
                    </Link>
                  </span>
                </td>
              </tr>
            ))}
            {unpriced.map((symbol) => (
              <tr key={`unpriced-${symbol}`}>
                <td>
                  <span className="stock-identity">
                    <strong>{symbol.replace(/\.(NS|BO)$/, "")}</strong>
                    <small>{symbol}</small>
                  </span>
                </td>
                <td
                  data-label="Price"
                  colSpan={columns.length + (reasons ? 1 : 0) + 1 - 1}
                >
                  <span className="text-xs text-dash-muted">
                    No price today — no quote in this screen, so the row stays
                    listed instead of vanishing.{" "}
                    <Link href={`/market/stock/${encodeURIComponent(symbol)}`}>
                      Open stock page →
                    </Link>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {watchError && (
        <p role="alert" className="mt-2 text-sm text-dash-red">
          {watchError}
        </p>
      )}
      <p className="mt-3 text-xs leading-5 text-dash-muted">
        RSI 14 is a 0–100 momentum score over the last 14 trading days: above 70
        is often called overbought, below 30 oversold, and 30–70 neutral. It
        describes momentum, not a buy or sell instruction.
        {screening &&
          " Trend compares the price with its moving averages: “Above SMA-20” means the price is above its 20-day average; “20 > 50” means the 20-day average is above the 50-day average (the short-term trend is above the longer-term one), “20 < 50” the reverse, and “20 = 50” that the two averages are equal."}
      </p>
    </>
  );
}

/** 1-month closes for one mover symbol; a missing sparkline never
 * blocks the row — the hook fails open to an empty series. */
function useMoverHistory(symbol: string): number[] {
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  useEffect(() => {
    let active = true;
    activityRequest<HistoryResponse>(
      `/api/market/history/${encodeURIComponent(symbol)}?range=1mo`,
    )
      .then((data) => {
        if (active) setHistory(data);
      })
      .catch(() => {
        // A missing sparkline never blocks the mover row.
      });
    return () => {
      active = false;
    };
  }, [symbol]);
  return history?.bars.map((bar) => bar.close) ?? [];
}

function MoverRow({ quote }: { quote: MarketQuote }) {
  const closes = useMoverHistory(quote.symbol);
  return (
    <li>
      <Link href={`/market/stock/${encodeURIComponent(quote.symbol)}`}>
        {quote.symbol.split(".")[0]}
      </Link>
      <div className="ranking-metric">
        <Sparkline
          values={closes}
          width={90}
          height={26}
          label={`${quote.symbol} last month`}
        />
        <Change value={quote.changePercent} />
      </div>
      <small>
        {quote.price !== null && formatPrice(quote.price, quote.currency)}
        {quote.volume != null && ` · vol ${points.format(quote.volume)}`}
        {quote.stale && " · last known"}
      </small>
    </li>
  );
}

/** One mover as the deck's big card: serif price, change pill, sparkline. */
function MoverDeckCard({ quote }: { quote: MarketQuote }) {
  const closes = useMoverHistory(quote.symbol);
  return (
    <div className="fv4-movers-card">
      <p className="fv4-mono-label">
        {quote.changePercent !== null && quote.changePercent > 0
          ? "Top gainer"
          : quote.changePercent !== null && quote.changePercent < 0
            ? "Top loser"
            : "Session mover"}
      </p>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xl font-semibold">
          <Link href={`/market/stock/${encodeURIComponent(quote.symbol)}`}>
            {quote.symbol.split(".")[0]}
          </Link>
        </h3>
        <Change value={quote.changePercent} />
      </div>
      <p className="fv4-movers-price mt-2">
        {quote.price !== null
          ? formatPrice(quote.price, quote.currency)
          : "No price today"}
      </p>
      <div className="mt-3">
        <Sparkline
          values={closes}
          width={280}
          height={64}
          label={`${quote.symbol} closes over the last month`}
        />
      </div>
      <p className="mt-2 text-xs leading-5 text-dash-muted">
        {quote.symbol}
        {quote.volume != null && ` · vol ${points.format(quote.volume)}`}
        {quote.stale && " · last known"}
        {" · "}
        <Link href={`/market/stock/${encodeURIComponent(quote.symbol)}`}>
          Open stock page →
        </Link>
      </p>
    </div>
  );
}

/**
 * Groww Phase 4 (G25): one mover list with a "Show more" expansion —
 * the top 5 by default, the full top 10 on expansion. The expansion is
 * per list and user-initiated, so the overview still loads with the
 * same 5-per-list rows as before; each row still fetches its own
 * 1-month sparkline history, so a fully expanded trio makes up to 30
 * history requests.
 */
function Ranking({
  label,
  quotes,
  emptyNote,
}: {
  label: string;
  quotes: MarketQuote[];
  /** Honest reason the list is empty, when the generic copy would lie. */
  emptyNote?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  if (quotes.length === 0) {
    return (
      <div className="market-ranking">
        <h4>{label}</h4>
        <p className="desk-muted">
          {emptyNote ?? "Nothing to show right now."}
        </p>
      </div>
    );
  }
  const shown = expanded ? quotes : quotes.slice(0, 5);
  return (
    <div className="market-ranking">
      <h4>{label}</h4>
      <ol>
        {shown.map((q) => (
          <MoverRow key={q.symbol} quote={q} />
        ))}
      </ol>
      {quotes.length > 5 && (
        <button
          type="button"
          className="desk-link mt-2"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? "Show less" : `Show more (${quotes.length - 5} more)`}
        </button>
      )}
    </div>
  );
}

/**
 * Movers as a stacked-card deck (Phase 3): the same top gainers and
 * losers the rankings list, one card at a time, stepped with prev/next
 * — same data, no new fetch. Only the visible card mounts, so only it
 * fetches its sparkline history.
 */
export function MoversDeck({
  gainers,
  losers,
}: {
  gainers: MarketQuote[];
  losers: MarketQuote[];
}) {
  const cards = [
    ...gainers
      .slice(0, 5)
      .map((quote) => ({ quote, side: "Top gainers" as const })),
    ...losers
      .slice(0, 5)
      .map((quote) => ({ quote, side: "Top losers" as const })),
  ];
  const [index, setIndex] = useState(0);
  const safeIndex = cards.length === 0 ? 0 : Math.min(index, cards.length - 1);
  const current = cards[safeIndex];
  if (!current) {
    return (
      <div className="market-ranking">
        <p className="desk-muted">Nothing to show right now.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="fv4-movers-deck">
        <MoverDeckCard key={current.quote.symbol} quote={current.quote} />
      </div>
      <div className="mt-5 flex items-center gap-3">
        <button
          type="button"
          className="fv4-square-arrow"
          aria-label="Previous mover"
          disabled={safeIndex === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
        >
          ←
        </button>
        <span className="text-xs text-dash-muted">
          {current.side} · {safeIndex + 1} of {cards.length}
        </span>
        <button
          type="button"
          className="fv4-square-arrow"
          aria-label="Next mover"
          disabled={safeIndex === cards.length - 1}
          onClick={() => setIndex((i) => Math.min(cards.length - 1, i + 1))}
        >
          →
        </button>
      </div>
    </div>
  );
}

/** Partner / data-source logo marquee (super.money): text wordmarks,
 * no external images, slow infinite scroll that pauses on hover. */
export function DataSourceMarquee() {
  const marks: [string, string][] = [
    ["Yahoo Finance", "Quotes · 15-min delayed"],
    ["NSE", "National Stock Exchange"],
    ["BSE", "Bombay Stock Exchange"],
    ["SEBI", "Market regulator"],
  ];
  return (
    <div
      className="fv-ticker fv4-marquee"
      role="note"
      aria-label="Market data sources: Yahoo Finance, NSE, BSE and SEBI"
    >
      <div className="fv-ticker-track">
        {[0, 1].map((half) => (
          <div key={half} className="flex shrink-0" aria-hidden={half === 1}>
            {marks.map(([name, note]) => (
              <span key={name} className="fv4-wordmark">
                {name} <small>{note}</small>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function MarketBoard({
  snapshot,
  overview,
  initialMoversView = "list",
  articles = [],
  events = [],
  holidays = [],
  newsLoading = false,
  newsError = "",
  isGuest = false,
}: {
  snapshot: ScreenResponse | null;
  overview: OverviewResponse | null;
  initialMoversView?: "list" | "deck";
  articles?: NewsArticle[];
  events?: CalendarEvent[];
  holidays?: { date: string; name: string }[];
  newsLoading?: boolean;
  newsError?: string;
  isGuest?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [sectorFilter, setSectorFilter] = useState<string | null>(null);
  const [moversView, setMoversView] = useState<"list" | "deck">(
    initialMoversView,
  );
  // Filter chips with counts (Phase 4): All / Gainers / Losers /
  // Unchanged, counted from the same priced list the table shows.
  const [moveFilter, setMoveFilter] = useState<
    "all" | "gainers" | "losers" | "unchanged"
  >("all");
  const stocks = useMemo(() => snapshot?.matches ?? [], [snapshot]);
  const moveCounts = useMemo(
    () => ({
      all: stocks.length,
      gainers: stocks.filter((s) => (s.changePercent ?? 0) > 0).length,
      losers: stocks.filter((s) => (s.changePercent ?? 0) < 0).length,
      unchanged: stocks.filter((s) => s.changePercent === 0).length,
    }),
    [stocks],
  );
  const universe = useMemo(() => overview?.universe ?? [], [overview]);
  // Groww Phase 3 (G6): the symbols the overview already loaded, as
  // a stable array — the news rail's live earnings section fetches
  // profiles for exactly these, and a new array identity every
  // render would refetch them.
  const watchlistSymbols = useMemo(
    () =>
      (overview?.watchlist ?? []).map((item) => ({
        symbol: item.symbol,
        name: item.name,
      })),
    [overview?.watchlist],
  );
  const movers = useMemo(
    () =>
      universe
        .filter((q) => !q.stale && q.changePercent !== null)
        .sort((a, b) => b.changePercent! - a.changePercent!),
    [universe],
  );
  const universeGainers = movers.filter((q) => q.changePercent! > 0);
  const universeLosers = [...movers]
    .filter((q) => q.changePercent! < 0)
    .reverse();
  const universeMostActive = [...universe]
    .filter((q) => q.volume !== null && q.volume !== undefined)
    .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
  // Groww Phase 4 (G25): the movers endpoint is the primary source —
  // top 10 per list from the Yahoo screeners, not just the NIFTY 50
  // universe. Each list falls back to its universe-derived ranking
  // when the endpoint is unreachable or returns that list empty
  // (guests get a 401 here — the endpoint is session-guarded — so the
  // guest overview keeps the exact lists it had before). A failedOpen
  // response means Yahoo returned nothing and the endpoint itself
  // already fell back to the universe top 10: those rows are last
  // known, so they carry stale=true and the panel says so.
  const moversResponse = useMarketData<MoversResponse>(
    "/api/market/movers",
    true,
    ["market"],
  );
  const endpointMovers = moversResponse.data;
  const toQuote = (item: MoversItem): MarketQuote => ({
    symbol: item.symbol,
    name: item.name,
    price: item.price,
    previousClose: null,
    change: null,
    changePercent: item.changePercent,
    currency: item.currency,
    sector: null,
    volume: item.volume,
    marketCap: item.marketCap,
    fetchedAt: endpointMovers?.fetchedAt ?? null,
    stale: endpointMovers?.failedOpen ?? false,
  });
  const gainers =
    endpointMovers && endpointMovers.gainers.length > 0
      ? endpointMovers.gainers.map(toQuote)
      : universeGainers;
  const losers =
    endpointMovers && endpointMovers.losers.length > 0
      ? endpointMovers.losers.map(toQuote)
      : universeLosers;
  const mostActive =
    endpointMovers && endpointMovers.mostActive.length > 0
      ? endpointMovers.mostActive.map(toQuote)
      : universeMostActive;
  const moversFailedOpen = endpointMovers?.failedOpen ?? false;
  // L4: "Most active" is empty exactly when no universe quote carries
  // a volume — the ranking needs a volume per stock, and the quotes
  // response carries none (guest fixtures omit the field; the live
  // backend maps it from Yahoo's regularMarketVolume). Say so instead
  // of the bare nothing-to-show.
  const hasAnyVolume = universe.some(
    (q) => q.volume !== null && q.volume !== undefined,
  );
  const mostActiveEmptyNote =
    universe.length > 0 && !hasAnyVolume
      ? "No volume data in these quotes, so the most-active ranking can't be built."
      : undefined;
  const shown = stocks.filter((s) => {
    const matchesQuery = `${s.symbol} ${s.name ?? ""} ${s.sector ?? ""}`
      .toLowerCase()
      .includes(query.trim().toLowerCase());
    const matchesSector = sectorFilter === null || s.sector === sectorFilter;
    const matchesMove =
      moveFilter === "all"
        ? true
        : moveFilter === "gainers"
          ? (s.changePercent ?? 0) > 0
          : moveFilter === "losers"
            ? (s.changePercent ?? 0) < 0
            : s.changePercent === 0;
    return matchesQuery && matchesSector && matchesMove;
  });
  // §7 #10: symbols in the screened universe with no price in this
  // screen — listed as "No price today" instead of vanishing.
  const unpriced = useMemo(() => {
    const priced = new Set(stocks.map((s) => s.symbol));
    return (snapshot?.universe ?? []).filter((symbol) => !priced.has(symbol));
  }, [snapshot, stocks]);
  return (
    <>
      <div className="market-layout">
        {/* Editorial bands (2 Dec 2026): the middle-column breadth +
            sectors is the sage band — both dash-panels flatten onto
            it. The watchlist rail (left) and the news rail (right)
            are NOT banded and keep their positions. */}
        <div className="market-main fv-band fv-band--sage">
          {snapshot && overview?.breadth && (
            <BreadthPanel
              breadth={overview.breadth}
              universeLabel={overview.universeLabel}
            />
          )}
          {snapshot && overview?.sectors && (
            <SectorHeatmap
              sectors={overview.sectors}
              selected={sectorFilter}
              onSelect={setSectorFilter}
            />
          )}
        </div>
        <NewsEventsRail
          articles={articles}
          events={events}
          holidays={holidays}
          isGuest={isGuest}
          loading={newsLoading}
          error={newsError}
          watchlistSymbols={watchlistSymbols}
        />
      </div>
      {snapshot && (
        <>
          {/* Editorial bands (2 Dec 2026): the rankings pair is the
              paper band — both dash-panels flatten onto it. The
              movers deck card is a deliberate kept card: the deck's
              stacked-ghost visual is the feature, not section chrome. */}
          <div className="market-rankings fv-band fv-band--paper">
            <section
              id="market-movers"
              data-fv-card="Session movers"
              className="dash-panel"
            >
              <h3>Session movers</h3>
              <p className="desk-muted">
                {endpointMovers
                  ? "Top 10 from the Yahoo Finance day-gainers, day-losers and most-active screeners."
                  : `From the ${overview?.universeLabel ?? "market universe"}.`}
              </p>
              {moversFailedOpen && (
                <p className="desk-muted" role="note">
                  Last known movers — the Yahoo screener was unavailable, so
                  these are the NIFTY 50 universe top 10, not live screener
                  ranks.
                </p>
              )}
              <div
                className="mt-3 flex flex-wrap gap-1 rounded-full border border-fv-hairline bg-fv-paper p-1"
                role="group"
                aria-label="Movers view"
              >
                {(
                  [
                    ["list", "List"],
                    ["deck", "Deck"],
                  ] as ["list" | "deck", string][]
                ).map(([option, label]) => (
                  <button
                    key={option}
                    type="button"
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      moversView === option
                        ? "bg-fv-volt fv-on-volt"
                        : "text-fv-muted"
                    }`}
                    aria-pressed={moversView === option}
                    onClick={() => setMoversView(option)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {moversView === "list" ? (
                <div className="ranking-trio">
                  <Ranking label="Top gainers" quotes={gainers} />
                  <Ranking label="Top losers" quotes={losers} />
                  <Ranking
                    label="Most active"
                    quotes={mostActive}
                    emptyNote={mostActiveEmptyNote}
                  />
                </div>
              ) : (
                <div className="mt-4">
                  <MoversDeck gainers={gainers} losers={losers} />
                  <div className="mt-4">
                    <Ranking
                      label="Most active"
                      quotes={mostActive}
                      emptyNote={mostActiveEmptyNote}
                    />
                  </div>
                </div>
              )}
            </section>
            <GlobalTop10 />
          </div>
          {/* Editorial bands (2 Dec 2026): all stocks is the forest
              band — the section itself stays a dash-panel (the
              #market-content ink rule needs the class for its text),
              so the band wraps it instead of sitting on it: a band
              that IS a panel keeps the module panel surface (the
              globals flatten rule never matches the band itself).
              The wrapper is a plain block child of the column, so
              the grid is untouched. */}
          <div className="fv-band fv-band--forest">
            <section
              id="market-stocks"
              data-fv-card="All stocks"
              className="dash-panel"
            >
              <div className="desk-heading">
                <div>
                  <h3>All stocks</h3>
                  {stocks.length > 0 && (
                    <p className="desk-muted">
                      {stocks.length} priced of {snapshot.universe.length} in
                      the screened universe
                      {overview?.universe
                        ? ` · ${overview.universe.length} in the market universe`
                        : ""}
                      {unpriced.length > 0
                        ? ` · ${unpriced.length} with no price today`
                        : ""}
                      {" · "}Checked {formatFetchedAt(snapshot.evaluatedAt)}
                      {sectorFilter ? ` · Sector: ${sectorFilter}` : ""}
                      {snapshot.universeLabel
                        ? ` · ${snapshot.universeLabel}`
                        : ""}
                    </p>
                  )}
                </div>
                <input
                  aria-label="Filter all stocks"
                  placeholder="Find a name, symbol or sector"
                  className="dash-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <div
                className="mt-3 flex flex-wrap gap-2"
                role="group"
                aria-label="Filter stocks by day move"
              >
                {(
                  [
                    ["all", "All"],
                    ["gainers", "Gainers"],
                    ["losers", "Losers"],
                    ["unchanged", "Unchanged"],
                  ] as const
                ).map(([option, label]) => (
                  <button
                    key={option}
                    type="button"
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                      moveFilter === option
                        ? "border-transparent bg-fv-volt fv-on-volt"
                        : "border-fv-hairline text-fv-muted"
                    }`}
                    aria-pressed={moveFilter === option}
                    onClick={() => setMoveFilter(option)}
                  >
                    {label} ({moveCounts[option]})
                  </button>
                ))}
              </div>
              {shown.length ? (
                <StockTable
                  stocks={shown}
                  unpriced={moveFilter === "all" ? unpriced : []}
                />
              ) : (
                <p className="desk-muted">
                  {stocks.length
                    ? "No stocks match your search."
                    : "Stock quotes are unavailable."}
                </p>
              )}
              {!!snapshot.unavailable.length && (
                <p className="desk-muted">
                  Quotes unavailable for {snapshot.unavailable.join(", ")}.
                </p>
              )}
            </section>
          </div>
          <DataSourceMarquee />
        </>
      )}
    </>
  );
}
