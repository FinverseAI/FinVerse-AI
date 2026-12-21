"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type {
  CalendarEvent,
  MarketBreadth,
  MarketProfile,
  SectorAggregate,
} from "../../../lib/market";
import { sectorSlug, todayIst } from "../../../lib/market";
import type { NewsArticle } from "../../../lib/rag";
import { formatNewsDate } from "../../../lib/rag";
import { isAiChatResponse, type AiChatResponse } from "../../../lib/ai";
import { upcomingHolidays } from "../../../lib/market-holidays";
import { activityRequest } from "../../(module-one)/dashboard/use-activity";
import { aiRequest } from "../../(module-one)/dashboard/ai-chat";

/** Small inline sparkline from a series of closes. `tone="sage"` is
 * the flat sage line the watchlist rows use — the only chart on that
 * page, and deliberately uncoloured (no gain/loss signal). */
export function Sparkline({
  values,
  width = 120,
  height = 32,
  label,
  tone = "signal",
}: {
  values: number[];
  width?: number;
  height?: number;
  label: string;
  tone?: "signal" | "sage";
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const up = values[values.length - 1]! >= values[0]!;
  const stroke =
    tone === "sage"
      ? "var(--color-fv-sage)"
      : up
        ? "var(--color-dash-green)"
        : "var(--color-dash-red)";
  const points = values
    .map(
      (v, i) =>
        `${((i * width) / (values.length - 1)).toFixed(1)},${(height - 3 - ((v - min) / (max - min || 1)) * (height - 6)).toFixed(1)}`,
    )
    .join(" ");
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="sparkline"
    >
      <polyline points={points} fill="none" stroke={stroke} strokeWidth="1.5" />
    </svg>
  );
}

/** Day-range bar with a position marker (item 35/59). */
export function RangeBar({
  low,
  high,
  value,
  label,
  format,
}: {
  low: number | null;
  high: number | null;
  value: number | null;
  label: string;
  format: (v: number) => string;
}) {
  if (low === null || high === null || value === null || high <= low)
    return null;
  const position = Math.max(
    0,
    Math.min(100, ((value - low) / (high - low)) * 100),
  );
  return (
    <div className="range-bar" aria-label={label}>
      <div className="range-bar-track">
        <i style={{ left: `${position}%` }} />
      </div>
      <small>
        {format(low)} – {format(high)}
      </small>
    </div>
  );
}

/** Sector heatmap (item 36): rectangles sized by stock count, coloured by day change. */
export function SectorHeatmap({
  sectors,
  selected,
  onSelect,
}: {
  sectors: SectorAggregate[];
  selected: string | null;
  onSelect: (sector: string | null) => void;
}) {
  if (sectors.length === 0) return null;
  const total = sectors.reduce((sum, s) => sum + s.count, 0) || 1;
  return (
    <section className="dash-panel" aria-label="Sector heatmap">
      <div className="desk-heading">
        <div>
          <h3>Sectors</h3>
          <p className="desk-muted">
            {total} stocks in the universe · click a sector to filter the table
            below
          </p>
        </div>
        {selected && (
          <span className="flex flex-wrap items-center gap-3">
            <Link
              className="desk-link"
              href={`/market/sector/${sectorSlug(selected)}`}
            >
              View sector →
            </Link>
            <button
              type="button"
              className="dash-small-button"
              onClick={() => onSelect(null)}
            >
              Clear filter
            </button>
          </span>
        )}
      </div>
      {/* Toggle buttons in a labelled group: role="listitem" on a
          <button> dropped its button role and aria-pressed (axe). */}
      <div className="heatmap" role="group" aria-label="Sectors">
        {sectors.map((sector) => {
          const change = sector.avgChangePercent ?? 0;
          const intensity = Math.min(1, Math.abs(change) / 2);
          // Tint capped at 45%: at the old 70% a big move left the cell
          // text near 3.8:1; 45% keeps it above 6.5:1 at any intensity.
          const background =
            sector.avgChangePercent === null
              ? "var(--color-dash-raised)"
              : change >= 0
                ? `color-mix(in srgb, var(--color-dash-green) ${Math.round(15 + intensity * 30)}%, transparent)`
                : `color-mix(in srgb, var(--color-dash-red) ${Math.round(15 + intensity * 30)}%, transparent)`;
          return (
            <button
              key={sector.sector}
              type="button"
              className="heatmap-cell"
              style={{
                flexGrow: sector.count,
                flexBasis: `${Math.max(18, (sector.count / total) * 100)}%`,
                background,
              }}
              aria-pressed={selected === sector.sector}
              onClick={() =>
                onSelect(selected === sector.sector ? null : sector.sector)
              }
            >
              <strong>{sector.sector}</strong>
              <span>
                {sector.avgChangePercent === null
                  ? "–"
                  : `${sector.avgChangePercent > 0 ? "+" : ""}${sector.avgChangePercent.toFixed(2)}%`}
              </span>
              {/* The visible text is the button's name (WCAG 2.5.3, axe
                  label-content-name-mismatch): arrows are hidden from
                  screen readers and spoken as words instead. */}
              <small>
                {sector.count} stocks <span aria-hidden="true">·</span>{" "}
                {sector.advancing}
                <span aria-hidden="true">↑</span>
                <span className="sr-only"> advancing,</span>{" "}
                {sector.declining}
                <span aria-hidden="true">↓</span>
                <span className="sr-only"> declining</span>
              </small>
            </button>
          );
        })}
      </div>
      <p className="desk-muted mt-2">
        Colour shows the sector&apos;s average day change; every cell also shows
        the number, so colour is never the only signal.
      </p>
      {/* Groww Phase 4 (G17): the sector detail pages. These are plain
          links under the heatmap — the cells themselves stay filter
          buttons, so the click-to-filter behaviour is untouched (a
          link inside a button would be invalid markup and would
          rewire the click). */}
      <p className="desk-muted mt-2">
        Sector pages:{" "}
        {sectors.map((sector, index) => (
          <span key={sector.sector}>
            {index > 0 && " · "}
            <Link href={`/market/sector/${sectorSlug(sector.sector)}`}>
              {sector.sector}
            </Link>
          </span>
        ))}
      </p>
    </section>
  );
}

/** Market breadth panel (item 37): advances/declines/unchanged over the real universe. */
export function BreadthPanel({
  breadth,
  universeLabel,
}: {
  breadth?: MarketBreadth | null;
  /** What the counted universe is, e.g. "NIFTY 50 universe (50 constituents, Nov 2026 list)". */
  universeLabel?: string | null;
}) {
  if (!breadth) return null;
  const total = breadth.priced || 1;
  return (
    <section className="dash-panel" aria-label="Market breadth">
      <div className="desk-heading">
        <div>
          <h3>Market breadth</h3>
          <p className="desk-muted">
            {breadth.priced} of {breadth.total} universe stocks priced
          </p>
        </div>
      </div>
      <div className="breadth-track" aria-hidden="true">
        <i style={{ flexGrow: breadth.advancing }} className="breadth-up" />
        <i style={{ flexGrow: breadth.unchanged }} className="breadth-flat" />
        <i style={{ flexGrow: breadth.declining }} className="breadth-down" />
      </div>
      <ul className="breadth-counts">
        <li>
          <span className="market-positive">
            {breadth.advancing} advancing of {breadth.priced} priced
          </span>
          <span>{Math.round((breadth.advancing / total) * 100)}%</span>
        </li>
        <li>
          <span>
            {breadth.unchanged} unchanged of {breadth.priced} priced
          </span>
          <span>{Math.round((breadth.unchanged / total) * 100)}%</span>
        </li>
        <li>
          <span className="market-negative">
            {breadth.declining} declining of {breadth.priced} priced
          </span>
          <span>{Math.round((breadth.declining / total) * 100)}%</span>
        </li>
      </ul>
      <p className="desk-muted mt-2">
        Advance-decline ratio:{" "}
        {breadth.advanceDeclineRatio === null
          ? "– (no decliners)"
          : `${breadth.advanceDeclineRatio.toFixed(2)} advancing per decliner`}
        . Breadth covers {universeLabel ?? "the NIFTY 50 universe"}, not just
        your watchlist.
      </p>
    </section>
  );
}

function sentimentChip(article: NewsArticle) {
  const label = article.sentiment.label;
  return (
    <span
      className={
        label === "positive"
          ? "market-positive"
          : label === "negative"
            ? "market-negative"
            : "text-dash-muted"
      }
    >
      {label === "positive"
        ? "Positive"
        : label === "negative"
          ? "Negative"
          : "Neutral"}
    </span>
  );
}

type WatchlistEarningsEntry = {
  symbol: string;
  name: string | null;
  date: string;
  estimated: boolean;
};

/**
 * Live per-watchlist earnings dates (Groww Phase 3, G6): one profile
 * fetch per watchlist symbol, capped at the symbols the overview
 * already loaded — no separate watchlist fetch, no 429 backoff on
 * the backend, so the batch stays small and fails open. A symbol
 * with no reported date (or a failed fetch) simply drops out; the
 * static curated list below is always the fallback, so the section
 * renders nothing at all when no watchlist date is known.
 */
function WatchlistEarnings({
  symbols,
  isGuest,
}: {
  symbols: { symbol: string; name: string | null }[];
  isGuest?: boolean;
}) {
  const [entries, setEntries] = useState<WatchlistEarningsEntry[] | null>(null);
  useEffect(() => {
    // No fetch for guests or an empty watchlist — the initial
    // `null` entries already render nothing, and the static list
    // below is the fallback. (The parent keys this component by
    // the watchlist signature, so a changed symbol set remounts
    // it with fresh state instead of stale entries.)
    if (isGuest || symbols.length === 0) return;
    let active = true;
    const today = todayIst();
    Promise.allSettled(
      symbols.map((item) =>
        activityRequest<MarketProfile>(
          `/api/market/profile/${encodeURIComponent(item.symbol)}`,
        ).then((profile) => ({ item, profile })),
      ),
    ).then((settled) => {
      if (!active) return;
      const next: WatchlistEarningsEntry[] = [];
      for (const result of settled) {
        if (result.status !== "fulfilled") continue;
        const dates = result.value.profile.fundamentals?.earningsDate ?? null;
        if (!dates) continue;
        const upcoming = dates.filter((date) => date >= today).sort();
        const date = upcoming[0];
        if (!date) continue;
        next.push({
          symbol: result.value.item.symbol,
          name: result.value.item.name,
          date,
          estimated:
            result.value.profile.fundamentals?.earningsDateIsEstimate ?? false,
        });
      }
      next.sort((a, b) => a.date.localeCompare(b.date));
      setEntries(next);
    });
    return () => {
      active = false;
    };
  }, [isGuest, symbols]);
  if (!entries || entries.length === 0) return null;
  return (
    <div className="mb-4">
      <p className="text-sm font-medium">Your watchlist — next results</p>
      <ul className="news-list">
        {entries.map((entry) => (
          <li key={entry.symbol}>
            <Link
              className="news-title"
              href={`/market/stock/${encodeURIComponent(entry.symbol)}`}
            >
              {entry.name ?? entry.symbol}
            </Link>
            <p className="desk-muted">
              {entry.symbol} · Next results {formatNewsDate(entry.date)}
              {entry.estimated ? " (estimated)" : ""}
            </p>
          </li>
        ))}
      </ul>
      <p className="desk-muted mt-2">
        Dates from Yahoo Finance via the FinVerse stock profile; estimated dates
        follow the usual reporting schedule, not a confirmed announcement.
      </p>
    </div>
  );
}

/**
 * One overview headline with a lazy AI summary (Groww Phase 3, G15).
 * The summary is fetched only when the reader asks for it — never for
 * the whole rail at once — and cached in this component's state per
 * headline. It is headline-only by construction (Yahoo returns no
 * article body) and labelled as such. The contract mirrors the
 * stock-page News tab (stock-news.tsx): only a response whose
 * `metrics.headlineOnly` is true is rendered — anything else is
 * dropped silently — and when the response is a template fallback,
 * its `fallbackReason` is shown verbatim above the answer, so the
 * fallback is never dressed up as a model-written summary. Any
 * failure hides the button and leaves the headline alone; guests
 * get no button, since AI does not run in the guest demo.
 */
function NewsItem({
  article,
  isGuest,
}: {
  article: NewsArticle;
  isGuest?: boolean;
}) {
  const [summary, setSummary] = useState<AiChatResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function askAbout() {
    // Same `finverse:ask-context` event the news hub dispatches
    // (news-page.tsx): the Ask FinVerse dock listens for it and
    // pre-fills with this headline's context. Nothing is auto-sent.
    // The old link went to `/market?q=…`, whose only consumer was the
    // unmounted AskFinverseDock — the question was silently dropped.
    const symbolPart = article.symbol ? `${article.symbol} — ` : "";
    window.dispatchEvent(
      new CustomEvent("finverse:ask-context", {
        detail: {
          questions: [
            `What does this news mean for ${article.symbol ?? "the market"}?`,
            "What should I watch next after this news?",
          ],
          prefill: `What does this news mean: ${symbolPart}“${article.title}” (${article.publisher}, ${formatNewsDate(article.publishedAt)})`,
          contextLine: `${symbolPart}${article.publisher} · ${formatNewsDate(article.publishedAt)} · headline only, no article body`,
        },
      }),
    );
    setAsked(true);
  }

  async function summarise() {
    if (loading || !article.symbol) return;
    setLoading(true);
    try {
      const data = await aiRequest<unknown>("/api/ai/explain-news", {
        symbol: article.symbol,
        summarise: true,
        headline: article.title,
      });
      if (!isAiChatResponse(data) || !data.answer)
        throw new Error("Unexpected summary response.");
      // Stock-page contract (stock-news.tsx): only a headline-only
      // response is a summary of this headline — anything else is
      // dropped silently and the headline stands alone.
      if (data.metrics?.headlineOnly !== true)
        throw new Error("Unexpected summary response.");
      if (mountedRef.current) setSummary(data);
    } catch {
      if (mountedRef.current) setFailed(true);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }

  return (
    <li>
      <a
        href={article.url}
        target="_blank"
        rel="noreferrer"
        className="news-title"
      >
        {article.title}
      </a>
      <p className="desk-muted">
        {article.publisher} · {formatNewsDate(article.publishedAt)} ·{" "}
        {sentimentChip(article)}
      </p>
      {summary && (
        <>
          <p className="desk-muted">
            Summary of headline only — full article at publisher.
          </p>
          {summary.fallback && summary.fallbackReason && (
            <p className="text-sm leading-6 text-dash-muted">
              {summary.fallbackReason}
            </p>
          )}
          {summary.answer && (
            <p className="text-sm leading-6">{summary.answer}</p>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-x-4">
        {!isGuest && !summary && !failed && article.symbol && (
          <button
            type="button"
            className="desk-link"
            onClick={summarise}
            disabled={loading}
          >
            {loading ? "Summarising…" : "Summarise →"}
          </button>
        )}
        <button type="button" className="desk-link" onClick={askAbout}>
          Ask about this news →
        </button>
      </div>
      {asked && (
        <p className="desk-muted mt-1" role="status">
          Sent to Ask FinVerse — open the chat dock to ask it.
        </p>
      )}
    </li>
  );
}

/** News + economic-calendar rail (item 42). */
export function NewsEventsRail({
  articles,
  events,
  holidays,
  isGuest,
  loading,
  error,
  watchlistSymbols = [],
}: {
  articles: NewsArticle[];
  events: CalendarEvent[];
  holidays: { date: string; name: string }[];
  isGuest?: boolean;
  loading: boolean;
  error: string;
  /** Watchlist symbols already loaded by the overview (G6) — the
   * live earnings section fetches profiles for these only. */
  watchlistSymbols?: { symbol: string; name: string | null }[];
}) {
  // Market holidays (2 Dec 2026, item: market-backend audit): the
  // backend calendar returns the NSE holiday list, but only the
  // events ever reached the rail. Guests get no holidays from the
  // calendar route, so the section says so instead of inventing a
  // list.
  const upcoming = upcomingHolidays(holidays, todayIst());
  const [newsExpanded, setNewsExpanded] = useState(false);
  return (
    <aside className="news-rail" aria-label="Market news and events">
      <section className="dash-panel">
        <h3>Market news</h3>
        {loading ? (
          <p role="status" className="desk-muted">
            Loading headlines…
          </p>
        ) : error ? (
          <p role="alert" className="desk-muted">
            {error}
          </p>
        ) : articles.length === 0 ? (
          <p className="desk-muted">
            No headlines right now. News comes from Yahoo Finance via the
            FinVerse news index.
          </p>
        ) : (
          <>
            <ul className="news-list">
              {(newsExpanded ? articles : articles.slice(0, 5)).map(
                (article) => (
                  <NewsItem
                    key={article.url}
                    article={article}
                    isGuest={isGuest}
                  />
                ),
              )}
            </ul>
            {articles.length > 5 && (
              <button
                type="button"
                className="desk-link mt-2"
                aria-expanded={newsExpanded}
                onClick={() => setNewsExpanded((current) => !current)}
              >
                {newsExpanded ? "Less" : `More (${articles.length - 5} more)`}
              </button>
            )}
          </>
        )}
        <p className="desk-muted mt-2">
          Headlines: Yahoo Finance · sentiment from the FinVerse lexicon scorer,
          per headline.{" "}
          <Link className="desk-link" href="/market/news">
            All market news →
          </Link>
        </p>
      </section>
      <section className="dash-panel">
        <h3>Coming up</h3>
        {/* Keyed by the watchlist signature: a changed symbol set
            remounts the live section with fresh state (and a fresh
            fetch) instead of showing the previous list's dates. */}
        <WatchlistEarnings
          key={watchlistSymbols.map((item) => item.symbol).join(",")}
          symbols={watchlistSymbols}
          isGuest={isGuest}
        />
        {events.length === 0 ? (
          <p className="desk-muted">No calendar events right now.</p>
        ) : (
          <ul className="news-list">
            {events.map((event) => (
              <li key={`${event.date}-${event.title}`}>
                <strong>{event.title}</strong>
                <p className="desk-muted">
                  {formatNewsDate(event.date)}
                  {event.endDate ? ` – ${formatNewsDate(event.endDate)}` : ""}
                  {event.expected ? " · expected date" : ""}
                </p>
                <p className="text-sm leading-6">{event.detail}</p>
                <p className="desk-muted">Source: {event.source}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="desk-muted mt-2">
          Curated from public calendars. Dates marked expected follow a
          conventional schedule, not a confirmed announcement.
        </p>
      </section>
      <section className="dash-panel">
        <h3>Market holidays</h3>
        {upcoming.length === 0 ? (
          <p className="desk-muted">
            {isGuest
              ? "Sign in to see market holidays — the guest demo does not include the holiday list."
              : "No upcoming market holidays listed."}
          </p>
        ) : (
          <ul className="news-list">
            {upcoming.map((holiday) => (
              <li key={`${holiday.date}-${holiday.name}`}>
                <strong>{holiday.name}</strong>
                <p className="desk-muted">{formatNewsDate(holiday.date)}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="desk-muted mt-2">
          NSE trading holidays, from the FinVerse market calendar.
        </p>
      </section>
    </aside>
  );
}
