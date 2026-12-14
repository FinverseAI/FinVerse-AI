"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatFetchedAt,
  formatPrice,
  type MarketQuote,
} from "../../../lib/market";
import { activityRequest } from "../../(module-one)/dashboard/use-activity";
import { stockCardClick, stockCardKeyDown } from "../../../lib/stock-card";
import { Change } from "./market-board";
import { priceSourceLabel, useMarketDemo } from "./market-demo";

/**
 * The world's 10 largest listed stocks by market capitalisation,
 * largest first. The quote route now carries each stock's market cap
 * (summaryDetail/v7 marketCap), so the rendered rows re-sort by the
 * LIVE cap — the symbol order below is only the fallback, the known
 * 2 Dec 2026 ranking (Apple $5.10T, NVIDIA $3.78T, Alphabet $3.69T,
 * Microsoft $3.53T, Amazon $2.84T, TSMC ~$1.9T, Meta $1.66T,
 * Broadcom $1.63T, Berkshire $1.22T, JPMorgan $0.86T), used when a
 * quote carries no market cap (failed quote, guest seeded quotes).
 * No market-cap number is ever invented; a missing cap renders "–".
 */
export const GLOBAL_TOP10_SYMBOLS = [
  "AAPL",
  "NVDA",
  "GOOGL",
  "MSFT",
  "AMZN",
  "TSM",
  "META",
  "AVGO",
  "BRK-B",
  "JPM",
] as const;

type GlobalQuoteState = {
  symbol: string;
  quote: MarketQuote | null;
};

/**
 * Market cap in US compact form ("$3.78T", "$860.00B"). The shared
 * formatCompact helper uses the en-IN locale, which renders trillions
 * as "$3.78LCr" — wrong units for a US ranking — so this panel formats
 * locally. Null, non-finite or non-positive caps are absent data,
 * never zero: they render "–".
 */
export function formatMarketCapUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return "–";
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  return `$${value.toFixed(0)}`;
}

function liveMarketCap(quote: MarketQuote | null): number | null {
  const cap = quote?.marketCap;
  return cap != null && Number.isFinite(cap) && cap > 0 ? cap : null;
}

/**
 * Render order: rows WITH a live market cap sort by it, largest
 * first; rows WITHOUT one keep the fixed 2 Dec 2026 order among
 * themselves and sort after every capped row. Equal caps also fall
 * back to the fixed order, so the sort is deterministic. When no row
 * has a cap (e.g. guest mode) the fixed order comes back unchanged.
 */
export function sortGlobalTop10(rows: GlobalQuoteState[]): GlobalQuoteState[] {
  const fixedOrder = new Map<string, number>(
    GLOBAL_TOP10_SYMBOLS.map((symbol, index) => [symbol, index]),
  );
  const rank = (symbol: string) =>
    fixedOrder.get(symbol) ?? Number.MAX_SAFE_INTEGER;
  return [...rows].sort((a, b) => {
    const aCap = liveMarketCap(a.quote);
    const bCap = liveMarketCap(b.quote);
    if (aCap !== null && bCap !== null) {
      if (aCap !== bCap) return bCap - aCap;
    } else if (aCap !== null) {
      return -1;
    } else if (bCap !== null) {
      return 1;
    }
    return rank(a.symbol) - rank(b.symbol);
  });
}

/** One row: name + symbol, market cap, live price in $, today's $ and % move. */
function GlobalTop10Row({ symbol, quote }: GlobalQuoteState) {
  if (!quote || quote.price === null) {
    return (
      <li>
        <span className="global-top10-name">
          <strong>{symbol}</strong>
          <small>Quote unavailable</small>
        </span>
        <span className="text-dash-muted">–</span>
      </li>
    );
  }
  return (
    <li
      className="stock-card"
      tabIndex={0}
      onClick={stockCardClick}
      onKeyDown={stockCardKeyDown}
    >
      <Link
        href={`/market/stock/${encodeURIComponent(symbol)}`}
        className="global-top10-name"
      >
        <strong>{symbol}</strong>
        <small>{quote.name ?? symbol}</small>
      </Link>
      <span className="global-top10-cap">
        {formatMarketCapUsd(quote.marketCap)}
      </span>
      <div className="ranking-metric">
        <span className="global-top10-price">
          {formatPrice(quote.price, quote.currency)}
        </span>
        <Change value={quote.changePercent} />
      </div>
      <small>
        {quote.change !== null &&
          `${quote.change > 0 ? "+" : quote.change < 0 ? "-" : ""}$${Math.abs(quote.change).toFixed(2)} today`}
        {quote.stale && " · last known"}
      </small>
    </li>
  );
}

/**
 * Global top 10 — the world's largest stocks by market cap, with each
 * one's 24-hour (vs previous close) move. Fetches the 10 quotes in
 * parallel through the existing /api/market/quote/:symbol route; a
 * failed or unpriced quote renders as unavailable, never a made-up
 * price. Rows re-sort by the live market cap from the quote route;
 * quotes without one (guest seeded quotes carry none) keep the fixed
 * 2 Dec 2026 order and show "–" for market cap. Signed-in users get
 * live Yahoo quotes; the guest demo shows its seeded 2 Dec 2026
 * levels (see GUEST_QUOTES in lib/guest.ts).
 */
export function GlobalTop10() {
  const demo = useMarketDemo();
  const [quotes, setQuotes] = useState<GlobalQuoteState[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.allSettled(
      GLOBAL_TOP10_SYMBOLS.map((symbol) =>
        activityRequest<MarketQuote>(
          `/api/market/quote/${encodeURIComponent(symbol)}`,
        ),
      ),
    )
      .then((results) => {
        if (!active) return;
        const next = GLOBAL_TOP10_SYMBOLS.map((symbol, index) => {
          const result = results[index];
          return {
            symbol,
            quote: result?.status === "fulfilled" ? result.value : null,
          };
        });
        setQuotes(next);
        setFailed(next.every((row) => row.quote === null));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const checkedAt = quotes?.find((row) => row.quote?.fetchedAt)?.quote
    ?.fetchedAt;
  // Live-cap order; the fixed 2 Dec 2026 order only survives for
  // rows whose quote carries no market cap.
  const sortedQuotes = quotes === null ? null : sortGlobalTop10(quotes);

  return (
    <section
      id="market-global-top10"
      data-fv-card="Global top 10"
      className="dash-panel"
    >
      <h3>Global top 10</h3>
      <p className="desk-muted">
        The world&apos;s largest stocks by market cap · 24h day move in $.
      </p>
      {quotes === null && !failed ? (
        <ul
          className="market-ranking global-top10-list"
          aria-label="Global top 10 stocks"
        >
          {GLOBAL_TOP10_SYMBOLS.map((symbol) => (
            <li key={symbol}>
              <span className="fv-skeleton fv-skeleton-text" />
            </li>
          ))}
        </ul>
      ) : failed ? (
        <p className="desk-muted">
          Global quotes are unavailable right now — check back in a bit.
        </p>
      ) : (
        <>
          <div className="global-top10-head" aria-hidden="true">
            <span>Stock</span>
            <span>Market cap</span>
            <span>Price · 24h</span>
          </div>
          <ul
            className="market-ranking global-top10-list"
            aria-label="Global top 10 stocks"
          >
            {(sortedQuotes ?? []).map((row) => (
              <GlobalTop10Row
                key={row.symbol}
                symbol={row.symbol}
                quote={row.quote}
              />
            ))}
          </ul>
          <p className="desk-muted global-top10-foot">
            {priceSourceLabel(
              demo,
              "Yahoo · 15-min delayed · 24h move vs previous close",
            )}
            {checkedAt ? ` · Checked ${formatFetchedAt(checkedAt)}` : ""}
          </p>
        </>
      )}
    </section>
  );
}
