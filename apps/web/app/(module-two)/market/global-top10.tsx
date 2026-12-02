"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatFetchedAt,
  formatPrice,
  type MarketQuote,
} from "../../../lib/market";
import { activityRequest } from "../../(module-one)/dashboard/use-activity";
import { Change } from "./market-board";

/**
 * The world's 10 largest listed stocks by market capitalisation,
 * largest first. The quote route carries no market cap, so the order
 * below is the known 2 Dec 2026 ranking (Apple $5.10T, NVIDIA $3.78T,
 * Alphabet $3.69T, Microsoft $3.53T, Amazon $2.84T, TSMC ~$1.9T, Meta
 * $1.66T, Broadcom $1.63T, Berkshire $1.22T, JPMorgan $0.86T) — no
 * market-cap numbers are invented or displayed.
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

/** One row: name + symbol, live price in $, today's $ and % move. */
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
    <li>
      <Link
        href={`/market/stock/${encodeURIComponent(symbol)}`}
        className="global-top10-name"
      >
        <strong>{symbol}</strong>
        <small>{quote.name ?? symbol}</small>
      </Link>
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
 * price. Signed-in users get live Yahoo quotes; the guest demo shows
 * its seeded 2 Dec 2026 levels (see GUEST_QUOTES in lib/guest.ts).
 */
export function GlobalTop10() {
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
          <ul
            className="market-ranking global-top10-list"
            aria-label="Global top 10 stocks"
          >
            {(quotes ?? []).map((row) => (
              <GlobalTop10Row
                key={row.symbol}
                symbol={row.symbol}
                quote={row.quote}
              />
            ))}
          </ul>
          <p className="desk-muted global-top10-foot">
            Yahoo · 15-min delayed · 24h move vs previous close
            {checkedAt ? ` · Checked ${formatFetchedAt(checkedAt)}` : ""}
          </p>
        </>
      )}
    </section>
  );
}
