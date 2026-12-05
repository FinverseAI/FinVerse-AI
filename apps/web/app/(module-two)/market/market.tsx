"use client";

import { useEffect, useState } from "react";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { useMarketData } from "./market-data";
import type {
  CalendarEvent,
  HistoryResponse,
  OverviewResponse,
} from "../../../lib/market";
import { todayIst } from "../../../lib/market";
import type {
  NewsArticle,
  NewsResponse,
  ScreenResponse,
} from "../../../lib/rag";
import { mergeNewsArticles } from "../../../lib/news-merge";
import { activityError } from "../../(module-one)/dashboard/use-activity";
import { MarketShell } from "./market-shell";
import { MarketBoard } from "./market-board";
import { Benchmarks } from "./benchmarks";
import { MoodGauge } from "./mood-gauge";
import { MarketStatusPill, RegimePanel } from "./overview-panels";
import type { MarketRegimeResponse } from "../../../lib/market-regime";
import type { MarketMoodResponse } from "../../../lib/market-mood";

const INDEX_SYMBOLS = [
  "^NSEI",
  "^BSESN",
  "^NSEBANK",
  "^INDIAVIX",
  // Groww Phase 3 (G11): 1-month histories for the three new
  // benchmark cards, so their sparklines and range bars render in
  // the same style as the original four. No GIFT NIFTY — Yahoo
  // carries no symbol for it.
  "^NSEMDCP50",
  "^NSMIDCP",
  "^IXIC",
];
// Fix 9 (1 Dec 2026): six symbols, not three — the merged,
// deduped, newest-first list must reliably reach the top 10 the
// card shows. Each symbol returns up to 10 headlines from the
// backend (NEWS_LIST_LIMIT), so six large-caps give the merge
// ample headroom; partial per-symbol failures are tolerated by
// the allSettled merge below.
const NEWS_SYMBOLS = [
  "RELIANCE.NS",
  "HDFCBANK.NS",
  "INFY.NS",
  "TCS.NS",
  "SBIN.NS",
  "ITC.NS",
];

type CalendarResponse = {
  events: CalendarEvent[];
  holidays: { date: string; name: string }[];
  source: string;
};

export default function Market({
  initialTheme,
  isGuest,
}: {
  initialTheme?: WorkspaceTheme;
  /**
   * Phase 6: server-known guest session (the cookie is httpOnly, so
   * the client cannot detect it) — the Ask FinVerse dock shows its
   * guest banner from this flag, the way Phase 5 did for the
   * dashboard Ask panel.
   */
  isGuest?: boolean;
}) {
  const overview = useMarketData<OverviewResponse>(
    "/api/market/overview",
    true,
    ["market", "watchlist"],
  );
  // Market regime (audit item 14): NIFTY 50 trend + volatility read.
  // Guests get the regime computed from the seeded demo history via
  // the /api/market/regime forwarder; signed-in users get live Yahoo
  // bars through the backend. A failed load reads as the panel's
  // honest empty state, never a guessed regime.
  const regime = useMarketData<MarketRegimeResponse>(
    "/api/market/regime",
    true,
    ["market"],
  );
  // Market Mood Index (5 Dec 2026): FinVerse's own 0–100
  // fear-and-greed read. Guests get the mood computed from the
  // seeded demo data via the /api/market/mood forwarder; signed-in
  // users get the live Yahoo computation. A failed load reads as
  // the gauge's honest empty state, never a guessed mood.
  const mood = useMarketData<MarketMoodResponse>("/api/market/mood", true, [
    "market",
  ]);
  const snapshot = useMarketData<ScreenResponse>("/api/rag/screen", true, [
    "market",
  ]);
  const calendar = useMarketData<CalendarResponse>(
    "/api/market/calendar",
    true,
    ["market"],
  );
  const fx = overview.data?.fx ?? null;
  const [histories, setHistories] = useState<Map<string, HistoryResponse>>(
    new Map(),
  );
  useEffect(() => {
    let active = true;
    Promise.allSettled(
      INDEX_SYMBOLS.map((symbol) =>
        fetch(`/api/market/history/${encodeURIComponent(symbol)}?range=1mo`, {
          cache: "no-store",
        }).then(async (response) => {
          const body = await response.json();
          if (!response.ok)
            throw new Error(body.message || "Unable to load index history.");
          return body as HistoryResponse;
        }),
      ),
    ).then((settled) => {
      if (!active) return;
      const next = new Map<string, HistoryResponse>();
      settled.forEach((result, i) => {
        if (result.status === "fulfilled")
          next.set(INDEX_SYMBOLS[i]!, result.value);
      });
      setHistories(next);
    });
    return () => {
      active = false;
    };
  }, []);
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsError, setNewsError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.allSettled(
      NEWS_SYMBOLS.map((symbol) =>
        fetch(`/api/rag/news/${encodeURIComponent(symbol)}`, {
          cache: "no-store",
        }).then(async (response) => {
          const body = await response.json();
          if (!response.ok)
            throw new Error(body.message || "Unable to load news.");
          return body as NewsResponse;
        }),
      ),
    )
      .then((settled) => {
        if (!active) return;
        // Dedupe + rebalance lives in lib/news-merge.ts: the same story
        // through two wires counts once (by normalized title, not just
        // URL), and each symbol keeps at least one headline, so a
        // single-article symbol is never crowded out of the top 10.
        const perSymbol = settled
          .map((result, index) =>
            result.status === "fulfilled" && result.value.available
              ? {
                  symbol: NEWS_SYMBOLS[index]!,
                  articles: result.value.articles,
                }
              : null,
          )
          .filter(
            (entry): entry is { symbol: string; articles: NewsArticle[] } =>
              entry !== null,
          );
        setArticles(mergeNewsArticles(perSymbol, 10));
        setNewsError("");
      })
      .catch((caught: unknown) => {
        if (active) setNewsError(activityError(caught));
      })
      .finally(() => {
        if (active) setNewsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Hero date in IST, from the same todayIst() anchor the fixtures
  // use — the market date never disagrees with the demo month.
  const heroDate = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(`${todayIst()}T00:00:00+05:30`));

  return (
    <MarketShell
      initialTheme={initialTheme}
      isGuest={isGuest}
      eyebrow="FinVerse / Investment desk"
      title="The market at a glance"
      description={`${heroDate} · Indian equities, gold and silver, and the biggest moves across your stocks.`}
    >
      {/* Market Mood Index first: the gauge is the page's hero — the
          status pill, benchmarks band and everything else follow it. */}
      <MoodGauge
        mood={mood.data}
        loading={mood.loading}
        error={mood.error}
        onRefresh={mood.refresh}
      />
      {/* The status pill stays on the cream page background, NOT in a
          band: its dark-mode green/red (#236844 / #a13a45) were
          designed for cream and only reach 2.19:1 on a dark band. */}
      <MarketStatusPill
        status={overview.data?.marketStatus}
        fetchedAt={overview.data?.indices[0]?.fetchedAt ?? null}
      />
      {/* Editorial bands (2 Dec 2026): benchmarks is the cream band
          — the index/commodity articles flatten onto it (see the
          .fv-band .benchmark flatten rule); the loading skeletons keep
          their shimmer via the :not(.skeleton-block) exclusion. The
          Yahoo note takes the band ink token instead of
          text-on-canvas, which is forest in dark mode and vanishes on
          the dark cream. */}
      <div className="fv-band fv-band--cream">
        <div className="desk-heading">
          {/* text-fv-ink, not the inherited text-on-canvas: the shell
              root paints on-canvas forest in dark mode, which is
              invisible on the dark cream band (1.0:1). */}
          <h2 className="finance-panel-title text-fv-ink">Benchmarks</h2>
          <span className="text-fv-muted">
            Yahoo Finance · 15-minute quote cache
          </span>
        </div>
        {overview.error && (
          <p role="alert" className="desk-muted">
            {overview.error}{" "}
            <button className="desk-link" onClick={overview.refresh}>
              Retry quotes
            </button>
          </p>
        )}
        {overview.loading ? (
          <div className="benchmark-grid" aria-label="Loading indices">
            {INDEX_SYMBOLS.map((symbol) => (
              <article className="benchmark skeleton-block" key={symbol}>
                <p role="status" className="desk-muted">
                  Loading quote…
                </p>
              </article>
            ))}
          </div>
        ) : (
          <Benchmarks
            quotes={overview.data?.indices ?? []}
            histories={histories}
            loading={overview.loading}
            fx={fx}
          />
        )}
      </div>
      <RegimePanel
        regime={regime.data}
        loading={regime.loading}
        error={regime.error}
      />
      {snapshot.loading && (
        <p role="status" className="dash-panel">
          Loading stock prices and technical indicators…
        </p>
      )}
      {snapshot.error && (
        <p role="alert" className="dash-panel">
          {snapshot.error}{" "}
          <button className="desk-link" onClick={snapshot.refresh}>
            Retry stocks
          </button>
        </p>
      )}
      <MarketBoard
        snapshot={snapshot.data ?? null}
        overview={overview.data ?? null}
        articles={articles}
        events={calendar.data?.events ?? []}
        holidays={calendar.data?.holidays ?? []}
        newsLoading={newsLoading}
        newsError={newsError}
        isGuest={isGuest}
      />
    </MarketShell>
  );
}
