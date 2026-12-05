"use client";

import { useEffect, useId, useRef, useState } from "react";
import { PanelHeading } from "../../../../(module-one)/dashboard/ui";
import {
  activityError,
  activityRequest,
} from "../../../../(module-one)/dashboard/use-activity";
import {
  filingCategories,
  filingLinksOnlyNote,
  formatFilingDate,
  isFilingsResponse,
  isFilingsTimeline,
  type FilingCategory,
  type FilingsResponse,
  type FilingsTimeline,
} from "../../../../../lib/filings";
import {
  formatFetchedAt,
  formatPrice,
  type MarketProfile,
} from "../../../../../lib/market";

/**
 * Filings & Reports (Module 2 extension, November 2026): the document
 * index for the symbol — exchange announcements plus curated deep links
 * to annual reports, quarterly results, investor presentations, DRHP
 * filings and rating rationales. FinVerse links to the official
 * documents; it never hosts copies and never invents an entry. When an
 * exchange feed is blocked, the section says so and the official links
 * still work.
 */

function SourceBadge({ source }: { source: string }) {
  return (
    <span className="rounded-md bg-dash-raised px-2 py-0.5 font-mono text-[11px] text-dash-muted">
      {source}
    </span>
  );
}

type CorporateEvent = {
  date: string;
  kind: "Dividend" | "Results";
  title: string;
  detail: string | null;
};

/**
 * Events & dividends (Groww G5/G6): dividend and results dates from the
 * stock profile's calendarEvents fields — ex-dividend date, dividend
 * date, last dividend (₹/share) and earnings dates — in the same
 * timeline style as the announcements feed below. Pure presentational
 * half, like FilingsContent, so render tests can drive it with fixture
 * data. Bonus/split ratio history is NOT in Yahoo (only the latest
 * split factor/date), so no bonus/split history is rendered here — the
 * footnote says so instead of inventing one.
 */
export function EventsDividendsTimeline({
  fundamentals,
  currency,
}: {
  fundamentals: MarketProfile["fundamentals"] | undefined;
  currency: string;
}) {
  if (!fundamentals) {
    return (
      <p className="mt-2 text-sm text-dash-muted">
        Dividend and earnings dates load with the stock profile.
      </p>
    );
  }
  const events: CorporateEvent[] = [];
  for (const date of fundamentals.earningsDate ?? []) {
    events.push({
      date,
      kind: "Results",
      title: "Results expected",
      detail: fundamentals.earningsDateIsEstimate
        ? "Date is an estimate"
        : null,
    });
  }
  if (fundamentals.exDividendDate) {
    events.push({
      date: fundamentals.exDividendDate,
      kind: "Dividend",
      title: "Ex-dividend date",
      detail:
        fundamentals.dividendRate != null
          ? `Annual dividend ${formatPrice(fundamentals.dividendRate, currency)} per share`
          : null,
    });
  }
  if (fundamentals.dividendDate) {
    // No amount here: Yahoo reports the payment date but not the
    // declared per-share amount for it — the last dividend's value
    // belongs to the "Last dividend" event below, not to this one.
    events.push({
      date: fundamentals.dividendDate,
      kind: "Dividend",
      title: "Dividend date",
      detail: null,
    });
  }
  if (fundamentals.lastDividendDate) {
    events.push({
      date: fundamentals.lastDividendDate,
      kind: "Dividend",
      title: "Last dividend",
      detail:
        fundamentals.lastDividendValue != null
          ? `${formatPrice(fundamentals.lastDividendValue, currency)} per share`
          : "Amount not reported",
    });
  }
  // Newest first, like the announcements timeline below.
  events.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  if (events.length === 0) {
    return (
      <>
        <p className="mt-2 text-sm text-dash-muted">
          No dividend or earnings dates reported for this stock.
        </p>
        <p className="mt-2 text-xs leading-5 text-dash-muted">
          Bonus/split history is unavailable — Yahoo reports only the latest
          split, not a history.
        </p>
      </>
    );
  }
  return (
    <>
      <ol className="mt-3 space-y-3 border-l border-dash-border pl-4">
        {events.map((event) => (
          <li key={`${event.date}-${event.title}`}>
            <p className="font-mono text-xs text-dash-muted">
              {formatFilingDate(event.date)}
            </p>
            <p className="text-sm font-medium text-dash-text">{event.title}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-dash-muted">
              <SourceBadge source={event.kind} />
              {event.detail && <span>{event.detail}</span>}
            </p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs leading-5 text-dash-muted">
        Bonus/split history is unavailable — Yahoo reports only the latest
        split, not a history. Dates come from Yahoo Finance.
      </p>
    </>
  );
}

/** Pure presentational half: renders a fetched index. Kept separate so render tests can drive it with fixture data. */
export function FilingsContent({ data }: { data: FilingsResponse }) {
  const [active, setActive] = useState<FilingCategory>("announcements");
  const tabId = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const block = data.categories[active];
  const category = filingCategories.find((item) => item.key === active)!;
  // Item 18: US stocks show real EDGAR filings (source "SEC EDGAR"
  // on the entries); Indian stocks stay links-only and the tab says
  // so outright — there is no free API for NSE/BSE reports.
  const hasEdgar = Object.values(data.categories).some((categoryBlock) =>
    categoryBlock.entries.some((entry) => entry.source === "SEC EDGAR"),
  );

  return (
    <div className="mt-4">
      <div
        className="flex flex-wrap gap-1"
        role="tablist"
        aria-label="Document categories"
      >
        {filingCategories.map((item, index) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            ref={(element) => {
              buttons.current[index] = element;
            }}
            id={`${tabId}-${item.key}`}
            aria-controls={`${tabId}-panel`}
            aria-selected={active === item.key}
            tabIndex={active === item.key ? 0 : -1}
            onClick={() => setActive(item.key)}
            onKeyDown={(event) => {
              const length = filingCategories.length;
              let next: number;
              if (event.key === "ArrowLeft")
                next = (index + length - 1) % length;
              else if (event.key === "ArrowRight") next = (index + 1) % length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = length - 1;
              else return;
              event.preventDefault();
              setActive(filingCategories[next]!.key);
              buttons.current[next]?.focus();
            }}
            className={`rounded-lg px-3 py-1.5 text-xs transition-colors ${
              active === item.key
                ? "bg-dash-raised text-dash-text"
                : "text-dash-muted hover:bg-dash-raised hover:text-dash-text"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        tabIndex={0}
        id={`${tabId}-panel`}
        aria-labelledby={`${tabId}-${active}`}
      >
        <p className="mt-3 text-xs text-dash-muted">{category.hint}</p>

        {block.status === "unavailable" && (
          <p
            role="note"
            className="mt-3 rounded-lg border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-muted"
          >
            The exchange feed is unavailable right now. The official links below
            still open the source.
          </p>
        )}
        {block.status === "links-only" && (
          <p className="mt-3 text-xs text-dash-muted">
            {filingLinksOnlyNote(active, data.symbol) ??
              "These documents open on the official source. FinVerse links to them. It does not host copies."}
          </p>
        )}

        {block.entries.length > 0 ? (
          <ul className="mt-4 divide-y divide-dash-border">
            {block.entries.map((entry) => (
              <li key={`${entry.source}-${entry.url}`} className="py-3">
                <a
                  href={entry.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-sm font-medium text-dash-text hover:text-dash-accent"
                >
                  {entry.title} ↗
                </a>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-dash-muted">
                  <SourceBadge source={entry.source} />
                  <span>{formatFilingDate(entry.date)}</span>
                  <span className="capitalize">{entry.documentType}</span>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          block.status === "live" && (
            <p className="mt-4 text-sm text-dash-muted">
              No announcements in the last 30 days.
            </p>
          )
        )}

        {block.links.length > 0 && (
          <div className="mt-4">
            <h4 className="text-xs font-medium text-dash-muted">
              Official links
            </h4>
            <ul className="mt-2 space-y-2">
              {block.links.map((link) => (
                <li
                  key={link.url}
                  className="flex flex-wrap items-center gap-2"
                >
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-sm text-dash-text hover:text-dash-accent"
                  >
                    {link.label} ↗
                  </a>
                  <SourceBadge source={link.source} />
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-4 border-t border-dash-border pt-3 text-xs text-dash-muted">
          Documents: NSE, BSE, SEBI, the company&apos;s investor-relations page
          and the rating agencies (CRISIL, ICRA, CARE).
          {hasEdgar &&
            " Filings for US stocks come from SEC EDGAR (10-K, 10-Q, 8-K)."}
          Prices and fundamentals: Yahoo Finance. Index as of{" "}
          {formatFetchedAt(data.asOf)}.
        </p>
      </div>
    </div>
  );
}

export function StockFilingsSection({
  symbol,
  fundamentals,
  currency = "INR",
}: {
  symbol: string;
  // Groww Phase 3 G5/G6 — the Events & dividends timeline at the top
  // reads the profile's calendarEvents fields, passed down from the
  // stock page (which already fetches the profile); optional so the
  // section still renders its loading state on its own, and null while
  // the profile is still loading.
  fundamentals?: MarketProfile["fundamentals"];
  currency?: string;
}) {
  const [data, setData] = useState<FilingsResponse | null>(null);
  const [timeline, setTimeline] = useState<FilingsTimeline | null>(null);
  const [timelineError, setTimelineError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  const encodedSymbol = encodeURIComponent(symbol);

  useEffect(() => {
    let active = true;
    activityRequest<unknown>(`/api/market/filings/${encodedSymbol}/timeline`)
      .then((response) => {
        if (!isFilingsTimeline(response)) {
          throw new Error(
            "The timeline service returned an unexpected response.",
          );
        }
        if (active) {
          setTimeline(response);
          setTimelineError("");
        }
      })
      .catch((caught: unknown) => {
        if (active) setTimelineError(activityError(caught));
      });
    activityRequest<unknown>(`/api/market/filings/${encodedSymbol}`)
      .then((response) => {
        if (!isFilingsResponse(response)) {
          throw new Error(
            "The filings service returned an unexpected response. Please try again.",
          );
        }
        if (active) {
          setData(response);
          setError("");
        }
      })
      .catch((caught: unknown) => {
        if (active) setError(activityError(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [encodedSymbol, revision]);

  function retry() {
    setLoading(true);
    setError("");
    setRevision((current) => current + 1);
  }

  return (
    <section
      id="filings"
      aria-label="Filings and reports"
      className="dash-panel"
    >
      <PanelHeading icon="file" title="Filings & Reports" />
      {/* Groww Phase 3 G5/G6 — Events & dividends timeline at the top
          of the tab, above the exchange announcements timeline. */}
      <div className="mt-4">
        <h3 className="text-sm font-medium">Events &amp; dividends</h3>
        <EventsDividendsTimeline
          fundamentals={fundamentals}
          currency={currency}
        />
      </div>
      {timelineError ? (
        <p role="note" className="mt-4 text-sm text-dash-muted">
          The events timeline is unavailable right now ({timelineError}). The
          document index below still works.
        </p>
      ) : timeline ? (
        <div className="mt-4">
          <h3 className="text-xs font-medium text-dash-muted">
            Events timeline · as of {formatFetchedAt(timeline.asOf)}
            {timeline.status !== "live" ? ` · ${timeline.status}` : ""}
          </h3>
          {timeline.events.length === 0 && timeline.undated.length === 0 ? (
            <p className="mt-2 text-sm text-dash-muted">
              No dated announcements in the recent feed.
            </p>
          ) : (
            <ol className="mt-3 space-y-3 border-l border-dash-border pl-4">
              {timeline.events.map((event) => (
                <li key={`${event.date}-${event.title}`}>
                  <p className="font-mono text-xs text-dash-muted">
                    {formatFilingDate(event.date)}
                  </p>
                  <a
                    href={event.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-sm font-medium text-dash-text hover:text-dash-accent"
                  >
                    {event.title} ↗
                  </a>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-dash-muted">
                    <SourceBadge source={event.source} />
                    <span className="capitalize">{event.documentType}</span>
                  </p>
                </li>
              ))}
              {timeline.undated.map((event) => (
                <li key={`undated-${event.title}`}>
                  <p className="font-mono text-xs text-dash-muted">Undated</p>
                  <a
                    href={event.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-sm font-medium text-dash-text hover:text-dash-accent"
                  >
                    {event.title} ↗
                  </a>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-dash-muted">
                    <SourceBadge source={event.source} />
                    <span className="capitalize">{event.documentType}</span>
                  </p>
                </li>
              ))}
            </ol>
          )}
          {timeline.links.length > 0 && (
            <p className="mt-3 text-xs text-dash-muted">
              Official sources:{" "}
              {timeline.links.map((link, i) => (
                <span key={link.url}>
                  {i > 0 && " · "}
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-dash-text hover:text-dash-accent"
                  >
                    {link.label} ↗
                  </a>
                </span>
              ))}
            </p>
          )}
        </div>
      ) : (
        <p role="status" className="mt-4 text-sm text-dash-muted">
          Loading events timeline…
        </p>
      )}
      {loading ? (
        <p role="status" className="mt-4 text-sm text-dash-muted">
          Loading filings…
        </p>
      ) : error ? (
        <div className="mt-4">
          <p role="alert" className="text-sm text-dash-red">
            {error}
          </p>
          <button className="dash-small-button mt-4" onClick={retry}>
            Try again
          </button>
        </div>
      ) : data ? (
        <FilingsContent data={data} />
      ) : null}
    </section>
  );
}
