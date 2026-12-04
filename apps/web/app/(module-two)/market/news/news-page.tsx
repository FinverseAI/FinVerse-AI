"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { WorkspaceTheme } from "../../../../lib/workspace-theme";
import {
  formatFetchedAt,
  type NewsHubCategory,
  type NewsHubItem,
  type NewsHubResponse,
} from "../../../../lib/market";
import { formatNewsDate } from "../../../../lib/rag";
import { MarketShell } from "../market-shell";
import { useMarketData } from "../market-data";

const FILTERS: ("All" | NewsHubCategory)[] = [
  "All",
  "Markets",
  "Earnings",
  "Economy",
];

/**
 * Groww Phase 4 (G24) — market news hub. Plain `dash-panel`
 * sections under MarketShell: the audit's layout rule says other
 * pages get a new `dash-panel` section and adding a band wrapper
 * here would be a new pattern, so there is deliberately no
 * `.fv-band` on this page. The 6h cache lives backend-side; no
 * second cache layer is added here.
 */
export function NewsPage({
  initialTheme,
  isGuest,
}: {
  initialTheme?: WorkspaceTheme;
  isGuest?: boolean;
}) {
  const news = useMarketData<NewsHubResponse>("/api/market/news", true, [
    "market",
  ]);
  const [filter, setFilter] = useState<"All" | NewsHubCategory>("All");
  // Articles whose "Ask about this news" was sent to the dock — the
  // note tells the reader where the question went, since the dock
  // pre-fills without opening itself.
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const data = news.data;
  const items = useMemo(() => {
    if (!data) return [];
    return filter === "All"
      ? data.items
      : data.items.filter((item) => item.category === filter);
  }, [data, filter]);

  function askAbout(item: NewsHubItem) {
    // Same `finverse:ask-context` event the stock page dispatches
    // (stock-profile.tsx): the Ask FinVerse dock listens for it and
    // pre-fills with this headline's context. Nothing is auto-sent.
    const symbolPart = item.symbol ? `${item.symbol} — ` : "";
    window.dispatchEvent(
      new CustomEvent("finverse:ask-context", {
        detail: {
          questions: [
            `What does this news mean for ${item.symbol ?? "the market"}?`,
            "What should I watch next after this news?",
          ],
          prefill: `What does this news mean: ${symbolPart}“${item.title}” (${item.publisher}, ${formatNewsDate(item.publishedAt)})`,
          contextLine: `${symbolPart}${item.publisher} · ${formatNewsDate(item.publishedAt)} · headline only, no article body`,
        },
      }),
    );
    setAsked((current) => new Set(current).add(item.link));
  }

  return (
    <MarketShell
      initialTheme={initialTheme}
      isGuest={isGuest}
      eyebrow="FinVerse / Investment desk"
      title="Market news"
      description="Headlines across the NIFTY 50 large-caps — markets, earnings and the economy — with sentiment scored per headline."
    >
      {news.loading && (
        <p role="status" className="dash-panel">
          Loading market news…
        </p>
      )}
      {news.error && (
        <p role="alert" className="dash-panel">
          {news.error}{" "}
          <button className="desk-link" onClick={news.refresh}>
            Retry
          </button>
        </p>
      )}
      {data && (
        <section className="dash-panel" aria-label="Market news">
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Filter news by category"
          >
            {FILTERS.map((option) => (
              <button
                key={option}
                type="button"
                className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                  filter === option
                    ? "border-transparent bg-fv-volt fv-on-volt"
                    : "border-fv-hairline text-fv-muted"
                }`}
                aria-pressed={filter === option}
                onClick={() => setFilter(option)}
              >
                {option} ({data.counts[option] ?? 0})
              </button>
            ))}
          </div>
          {data.stale && (
            <p className="desk-muted mt-3" role="note">
              Showing cached news — the latest rebuild failed. Checked{" "}
              {formatFetchedAt(data.fetchedAt)}
            </p>
          )}
          {items.length === 0 ? (
            <p className="desk-muted mt-3">
              {filter === "All"
                ? "No headlines right now. News comes from Yahoo Finance via the FinVerse news index."
                : `No ${filter} headlines right now — try another category.`}
            </p>
          ) : (
            <ul className="news-list mt-3">
              {items.map((item) => (
                <li key={item.link}>
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noreferrer"
                    className="news-title"
                  >
                    {item.title}
                  </a>
                  <p className="desk-muted">
                    {item.publisher} · {formatNewsDate(item.publishedAt)} ·{" "}
                    <span
                      className={
                        item.sentiment.label === "positive"
                          ? "market-positive"
                          : item.sentiment.label === "negative"
                            ? "market-negative"
                            : "text-dash-muted"
                      }
                    >
                      {item.sentiment.label === "positive"
                        ? "Positive"
                        : item.sentiment.label === "negative"
                          ? "Negative"
                          : "Neutral"}
                      {item.sentiment.score !== 0 &&
                        ` (${item.sentiment.score > 0 ? "+" : ""}${item.sentiment.score.toFixed(2)})`}
                    </span>{" "}
                    · {item.category}
                    {item.symbol && (
                      <>
                        {" · "}
                        <Link
                          href={`/market/stock/${encodeURIComponent(item.symbol)}`}
                        >
                          {item.symbol.replace(/\.(NS|BO)$/, "")}
                        </Link>
                      </>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-x-4">
                    {!isGuest && (
                      <button
                        type="button"
                        className="desk-link"
                        onClick={() => askAbout(item)}
                      >
                        Ask about this news →
                      </button>
                    )}
                  </div>
                  {asked.has(item.link) && (
                    <p className="desk-muted mt-1" role="status">
                      Sent to Ask FinVerse — open the chat dock to ask it.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="desk-muted mt-3">
            Headlines: Yahoo Finance · sentiment from the FinVerse lexicon
            scorer, per headline · categories from headline keywords (Earnings,
            then Economy, else Markets). Yahoo returns title/metadata only —
            there is no article body here.
          </p>
        </section>
      )}
    </MarketShell>
  );
}

export default NewsPage;
