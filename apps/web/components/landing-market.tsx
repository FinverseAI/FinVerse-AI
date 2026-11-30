"use client";

/**
 * Landing market sections (revamp items 8, 12): live ticker tape under
 * the nav and a "Market today" section, both fed by the existing market
 * overview API. Real Yahoo prices, stale-marked; a failed fetch shows
 * an error state with Retry, never invented prices.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  formatFetchedAt,
  formatPercent,
  formatPrice,
  type MarketQuote,
  type OverviewResponse,
} from "../lib/market";
import { fetchJsonWithRetry, marketFetchStatus } from "../lib/market-fetch";
import { ErrorState } from "./states";
import { SyncStrip } from "./sync-screen";

type TapeItem = {
  symbol: string;
  label: string;
  quote: MarketQuote | null;
};

function Change({ value }: { value: number | null }) {
  if (value == null) return <span className="text-dash-muted">—</span>;
  const up = value >= 0;
  return (
    <span className={up ? "text-dash-green" : "text-dash-red"}>
      {up ? "▲" : "▼"} {formatPercent(value)}
    </span>
  );
}

export function TickerTape() {
  const [items, setItems] = useState<TapeItem[]>([]);
  const [stamp, setStamp] = useState<string>("");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  // True once an attempt has failed and a retry is in flight — the
  // loading copy says so instead of flipping to "unavailable" (L1).
  const [retrying, setRetrying] = useState(false);
  // True when the overview endpoint answered 401: live prices need a
  // signed-in account, so the tape says so instead of claiming the
  // service didn't respond.
  const [needsAuth, setNeedsAuth] = useState(false);

  const load = useCallback(async () => {
    setState("loading");
    setRetrying(false);
    setNeedsAuth(false);
    try {
      const data = await fetchJsonWithRetry<OverviewResponse>(
        "/api/market/overview",
        { onRetry: () => setRetrying(true) },
      );
      const bySymbol = new Map(
        data.indices.map((quote) => [quote.symbol, quote]),
      );
      const picks: [string, string][] = [
        ["^NSEI", "NIFTY 50"],
        ["^BSESN", "SENSEX"],
        ["^NSEBANK", "NIFTY Bank"],
      ];
      setItems(
        picks.map(([symbol, label]) => ({
          symbol,
          label,
          quote: bySymbol.get(symbol) ?? null,
        })),
      );
      const first = data.indices[0];
      setStamp(
        first?.fetchedAt
          ? `Delayed 15 min · as of ${formatFetchedAt(first.fetchedAt)}`
          : "Delayed 15 min",
      );
      setState("ready");
    } catch (caught) {
      setNeedsAuth(marketFetchStatus(caught) === 401);
      setState("error");
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  if (state === "error") {
    if (needsAuth) {
      return (
        <div className="border-b border-dash-border px-4 py-2 text-xs text-dash-muted">
          Live prices need a sign-in.{" "}
          <Link
            href="/auth/login"
            className="font-medium text-dash-accent hover:underline"
          >
            Sign in to see live market prices
          </Link>
        </div>
      );
    }
    return (
      <div className="border-b border-dash-border px-4 py-2 text-xs text-dash-muted">
        Live prices are unavailable right now — the market service didn&apos;t
        respond after several tries.{" "}
        <button
          type="button"
          onClick={() => void load()}
          className="font-medium text-dash-accent hover:underline"
        >
          Retry
        </button>
      </div>
    );
  }
  if (state === "loading" || items.length === 0) {
    // Phase 1 — the shell's sync pattern (thin bar + 000–100 counter +
    // line-art ₹ coin) replaces the "Still loading…" banner. The L1
    // retry logic underneath is untouched: `retrying` still drives the
    // copy, only the presentation changed.
    return (
      <div className="hidden sm:block" aria-label="Loading market prices">
        <SyncStrip
          label="Live prices"
          detail={
            retrying
              ? "the market service is warming up, retrying…"
              : "loading…"
          }
        />
      </div>
    );
  }
  const strip = [...items, ...items];
  return (
    <div
      className="fv-ticker hidden border-b border-dash-border sm:block"
      aria-label="Live market ticker"
    >
      <div className="fv-ticker-track items-center gap-8 px-4 py-2 text-xs">
        {strip.map((item, index) => (
          <span
            key={`${item.symbol}-${index}`}
            aria-hidden={index >= items.length}
            className="flex shrink-0 items-center gap-2"
          >
            <span className="font-medium">{item.label}</span>
            <span className="fv-money">
              {item.quote?.price != null
                ? formatPrice(item.quote.price, item.quote.currency)
                : "—"}
            </span>
            <Change value={item.quote?.changePercent ?? null} />
            {item.quote?.stale && <span className="fv-stale-badge">Stale</span>}
          </span>
        ))}
        <span className="shrink-0 text-dash-muted">{stamp}</span>
      </div>
    </div>
  );
}

function marketStatusLabel(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const weekday = get("weekday");
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  const tradingDay = !["Sat", "Sun"].includes(weekday);
  const open = tradingDay && minutes >= 9 * 60 + 15 && minutes < 15 * 60 + 30;
  return open
    ? "Market open · closes 3:30 PM IST"
    : "Market closed · NSE hours 9:15 AM–3:30 PM IST, Mon–Fri";
}

export function FooterStatus() {
  const [label] = useState(marketStatusLabel);
  return <span>{label}</span>;
}

function MoverList({ title, rows }: { title: string; rows: MarketQuote[] }) {
  return (
    <div className="dash-panel p-4">
      <h3 className="fv-section-title">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-dash-muted">
          No {title.toLowerCase()} in the tracked stocks at this quote.
        </p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {rows.map((quote) => (
            <li key={quote.symbol}>
              <Link
                href={`/market/stock/${encodeURIComponent(quote.symbol)}`}
                className="flex items-center justify-between gap-2 text-sm hover:underline"
              >
                <span className="font-medium">{quote.symbol}</span>
                <span className="fv-money">
                  {quote.price != null
                    ? formatPrice(quote.price, quote.currency)
                    : "—"}
                </span>
                <Change value={quote.changePercent} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function MarketToday() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  // True once an attempt has failed and a retry is in flight — the
  // loading copy says so instead of flipping to "unavailable" (L1).
  const [retrying, setRetrying] = useState(false);
  // True when the overview endpoint answered 401: live prices need a
  // signed-in account, so the section says so instead of claiming
  // the service didn't respond.
  const [needsAuth, setNeedsAuth] = useState(false);

  const load = useCallback(async () => {
    setState("loading");
    setRetrying(false);
    setNeedsAuth(false);
    try {
      const data = await fetchJsonWithRetry<OverviewResponse>(
        "/api/market/overview",
        { onRetry: () => setRetrying(true) },
      );
      setData(data);
      setState("ready");
    } catch (caught) {
      setNeedsAuth(marketFetchStatus(caught) === 401);
      setState("error");
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  if (state === "error") {
    if (needsAuth) {
      return (
        <div role="alert" className="dash-panel grid gap-2 px-4 py-6">
          <p className="text-sm font-medium">
            Sign in to see live market prices
          </p>
          <p className="text-sm leading-6 text-dash-muted">
            Live market prices need a signed-in account — the market service
            only serves prices to signed-in users. Nothing is guessed.
          </p>
          <div>
            <Link href="/auth/login" className="dash-small-button mt-1">
              Sign in
            </Link>
          </div>
        </div>
      );
    }
    return (
      <ErrorState
        title="Market today is unavailable"
        cause="The market service didn't respond after several tries, so no prices are shown here. Nothing is guessed."
        onRetry={() => void load()}
      />
    );
  }
  if (state === "loading" || !data) {
    return (
      <div
        className="grid gap-3 sm:grid-cols-3"
        aria-label="Loading market today"
      >
        {[0, 1, 2].map((i) => (
          <div key={i} className="fv-skeleton h-24" aria-hidden="true" />
        ))}
        <span className="sr-only">Loading market data…</span>
        {retrying && (
          <p role="status" className="text-sm text-dash-muted sm:col-span-3">
            Still loading — the market service is warming up, retrying…
          </p>
        )}
      </div>
    );
  }

  const quotes = data.watchlist
    .map((item) => item.quote)
    .filter((quote): quote is MarketQuote => quote != null);
  const priced = quotes.filter((quote) => quote.changePercent != null);
  const gainers = [...priced]
    .filter((quote) => (quote.changePercent ?? 0) > 0)
    .sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0))
    .slice(0, 3);
  const losers = [...priced]
    .filter((quote) => (quote.changePercent ?? 0) < 0)
    .sort((a, b) => (a.changePercent ?? 0) - (b.changePercent ?? 0))
    .slice(0, 3);
  const advancing = priced.filter((q) => (q.changePercent ?? 0) > 0).length;
  const declining = priced.filter((q) => (q.changePercent ?? 0) < 0).length;
  // Breadth denominators (L3): `priced` counts the tracked stocks
  // that actually have a day change; `tracked` counts the whole
  // watchlist. The old copy said "of {total} tracked stocks" while
  // total was the priced count — the two only agree when every
  // tracked stock is priced.
  const pricedCount = priced.length;
  const tracked = data.watchlist.length;
  const stamp = data.indices[0]?.fetchedAt
    ? formatFetchedAt(data.indices[0].fetchedAt)
    : "Unknown";

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-3">
        <MoverList title="Top gainers" rows={gainers} />
        <MoverList title="Top losers" rows={losers} />
        <div className="dash-panel p-4">
          <h3 className="fv-section-title">Market breadth</h3>
          <p className="mt-3 text-sm text-dash-muted">
            {advancing} advancing · {declining} declining · {pricedCount} of{" "}
            {tracked} tracked stocks priced
          </p>
          <div
            className="mt-3 flex h-2 overflow-hidden rounded-full bg-dash-track"
            role="img"
            aria-label={`${advancing} advancing, ${declining} declining, ${pricedCount} of ${tracked} tracked stocks priced`}
          >
            <span
              className="bg-dash-green"
              style={{
                width: `${pricedCount ? (advancing / pricedCount) * 100 : 0}%`,
              }}
            />
            <span
              className="bg-dash-red"
              style={{
                width: `${pricedCount ? (declining / pricedCount) * 100 : 0}%`,
              }}
            />
          </div>
          <p className="fv-freshness mt-3">
            Breadth over the tracked stocks only — the full NSE universe is not
            available yet.
          </p>
        </div>
      </div>
      <p className="fv-freshness mt-3">
        Updated {stamp} · Yahoo · 15-min delayed ·{" "}
        <Link href="/market" className="text-dash-accent hover:underline">
          Open the full market page
        </Link>
      </p>
    </div>
  );
}
