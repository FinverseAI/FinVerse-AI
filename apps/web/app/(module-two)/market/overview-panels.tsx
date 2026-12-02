"use client";

import Link from "next/link";
import type {
  CalendarEvent,
  MarketBreadth,
  MarketStatusInfo,
  SectorAggregate,
} from "../../../lib/market";
import { freshnessLabel, todayIst } from "../../../lib/market";
import type { NewsArticle } from "../../../lib/rag";
import { formatNewsDate } from "../../../lib/rag";
import { upcomingHolidays } from "../../../lib/market-holidays";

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

/** Market-status pill + freshness stamp (items 41/96). */
export function MarketStatusPill({
  status,
  fetchedAt,
}: {
  status?: MarketStatusInfo | null;
  fetchedAt?: string | null;
}) {
  if (!status) return null;
  return (
    <p className="market-status" role="status">
      <span
        className={
          status.state === "open" ? "market-positive" : "market-negative"
        }
      >
        ● {status.label}
      </span>
      {fetchedAt && (
        <span className="text-on-canvas-muted">
          {" "}
          · Updated {freshnessLabel(fetchedAt)}
        </span>
      )}
      {status.holidayToday && (
        <span className="text-on-canvas-muted">
          {" "}
          · Holiday today: {status.holidayToday}
        </span>
      )}
    </p>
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
          <button
            type="button"
            className="dash-small-button"
            onClick={() => onSelect(null)}
          >
            Clear filter
          </button>
        )}
      </div>
      <div className="heatmap" role="list">
        {sectors.map((sector) => {
          const change = sector.avgChangePercent ?? 0;
          const intensity = Math.min(1, Math.abs(change) / 2);
          const background =
            sector.avgChangePercent === null
              ? "var(--color-dash-raised)"
              : change >= 0
                ? `color-mix(in srgb, var(--color-dash-green) ${Math.round(15 + intensity * 55)}%, transparent)`
                : `color-mix(in srgb, var(--color-dash-red) ${Math.round(15 + intensity * 55)}%, transparent)`;
          return (
            <button
              key={sector.sector}
              type="button"
              role="listitem"
              className="heatmap-cell"
              style={{
                flexGrow: sector.count,
                flexBasis: `${Math.max(18, (sector.count / total) * 100)}%`,
                background,
              }}
              aria-pressed={selected === sector.sector}
              aria-label={`${sector.sector}: ${sector.count} stocks, average change ${sector.avgChangePercent === null ? "unknown" : `${sector.avgChangePercent}%`}, ${sector.advancing} advancing, ${sector.declining} declining`}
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
              <small>
                {sector.count} stocks · {sector.advancing}↑ {sector.declining}↓
              </small>
            </button>
          );
        })}
      </div>
      <p className="desk-muted mt-2">
        Colour shows the sector&apos;s average day change; every cell also shows
        the number, so colour is never the only signal.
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

/** News + economic-calendar rail (item 42). */
export function NewsEventsRail({
  articles,
  events,
  holidays,
  isGuest,
  loading,
  error,
}: {
  articles: NewsArticle[];
  events: CalendarEvent[];
  holidays: { date: string; name: string }[];
  isGuest?: boolean;
  loading: boolean;
  error: string;
}) {
  // Market holidays (2 Dec 2026, item: market-backend audit): the
  // backend calendar returns the NSE holiday list, but only the
  // events ever reached the rail. Guests get no holidays from the
  // calendar route, so the section says so instead of inventing a
  // list.
  const upcoming = upcomingHolidays(holidays, todayIst());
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
          <ul className="news-list">
            {articles.map((article) => (
              <li key={article.url}>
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
                <Link
                  className="desk-link"
                  href={`/market?q=${encodeURIComponent(`What does this news mean: ${article.title}`)}`}
                >
                  Ask about this news →
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="desk-muted mt-2">
          Headlines: Yahoo Finance · sentiment from the FinVerse lexicon scorer,
          per headline.
        </p>
      </section>
      <section className="dash-panel">
        <h3>Coming up</h3>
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
