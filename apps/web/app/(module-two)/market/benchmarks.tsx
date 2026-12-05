import Link from "next/link";
import {
  formatFetchedAt,
  formatPrice,
  type HistoryResponse,
  type MarketQuote,
} from "../../../lib/market";
import { Money } from "../../../lib/money";
import { stockCardClick, stockCardKeyDown } from "../../../lib/stock-card";
import { Change } from "./market-board";
import { RangeBar, Sparkline } from "./overview-panels";

const indexCards = [
  { symbol: "^NSEI", name: "NIFTY 50", unit: "NSE · Index points" },
  { symbol: "^BSESN", name: "SENSEX", unit: "BSE · Index points" },
  { symbol: "^NSEBANK", name: "NIFTY Bank", unit: "NSE · Index points" },
  { symbol: "^INDIAVIX", name: "India VIX", unit: "NSE · Volatility index" },
  // Groww Phase 3 (G11): the backend overviewIndices array already
  // serves these three — the cards just map the array, no symbol is
  // hard-coded to a price here. GIFT NIFTY is deliberately absent:
  // Yahoo carries no symbol for it.
  { symbol: "^NSEMDCP50", name: "NIFTY MIDCAP 50", unit: "NSE · Index points" },
  { symbol: "^NSMIDCP", name: "NIFTY NEXT 50", unit: "NSE · Index points" },
  { symbol: "^IXIC", name: "NASDAQ", unit: "NASDAQ · Index points" },
];

const commodities = [
  {
    symbol: "GC=F",
    name: "Gold",
    unit: "₹ per 10g",
    perUnit: (usdPerOz: number, fx: number) => (usdPerOz * fx * 10) / 31.1035,
  },
  {
    symbol: "SI=F",
    name: "Silver",
    unit: "₹ per 1kg",
    perUnit: (usdPerOz: number, fx: number) => (usdPerOz * fx * 1000) / 31.1035,
  },
];

/**
 * Index hero strip (item 35): four uniform cards — price, day change,
 * intraday sparkline, 1-month range bar, open/closed state. Commodities
 * (item 40) are INR-first: gold per 10g and silver per 1kg at the live
 * USD-INR rate, with the conversion shown; when the FX rate is
 * unavailable the USD price is shown honestly instead of a dead line.
 */
export function Benchmarks({
  quotes,
  histories,
  loading,
  fx,
}: {
  quotes: MarketQuote[];
  histories: Map<string, HistoryResponse>;
  loading: boolean;
  fx?: MarketQuote | null;
}) {
  const fxRate = fx?.price ?? null;
  return (
    <section aria-label="Indices and commodities">
      <div className="benchmark-grid">
        {indexCards.map((card) => {
          const quote = quotes.find((q) => q.symbol === card.symbol);
          const history = histories.get(card.symbol);
          const closes = history?.bars.map((bar) => bar.close) ?? [];
          const low = closes.length ? Math.min(...closes) : null;
          const high = closes.length ? Math.max(...closes) : null;
          return (
            <article
              className="benchmark fv4-index-card stock-card"
              key={card.symbol}
              tabIndex={0}
              onClick={stockCardClick}
              onKeyDown={stockCardKeyDown}
            >
              <span className="fv4-mono-label">{card.unit}</span>
              <h3>
                <Link href={`/market/stock/${encodeURIComponent(card.symbol)}`}>
                  {card.name}
                </Link>
              </h3>
              <p className="benchmark-price fv4-index-price">
                {quote?.price == null ? (
                  <small role={loading ? "status" : undefined}>
                    {loading ? "Loading quote…" : "Quote unavailable"}
                  </small>
                ) : (
                  quote.price.toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })
                )}
              </p>
              <div className="benchmark-change">
                <Change value={quote?.changePercent ?? null} />
                {quote?.price != null && (
                  <small>
                    {quote.stale ? "Last known" : "Fetched"} ·{" "}
                    {formatFetchedAt(quote.fetchedAt)}
                  </small>
                )}
              </div>
              <Sparkline
                values={closes}
                label={`${card.name} closes over the last month`}
              />
              <RangeBar
                low={low}
                high={high}
                value={quote?.price ?? null}
                label={`${card.name} position in its 1-month range`}
                format={(v) =>
                  v.toLocaleString("en-IN", { maximumFractionDigits: 2 })
                }
              />
              <small className="desk-muted">1-month range</small>
            </article>
          );
        })}
      </div>
      <div className="benchmark-grid commodity-grid">
        {commodities.map((commodity) => {
          const quote = quotes.find((q) => q.symbol === commodity.symbol);
          const price = quote?.price ?? null;
          const inRupees =
            price !== null && fxRate !== null
              ? commodity.perUnit(price, fxRate)
              : null;
          return (
            <article
              className="benchmark fv4-index-card stock-card"
              key={commodity.symbol}
              tabIndex={0}
              onClick={stockCardClick}
              onKeyDown={stockCardKeyDown}
            >
              <span className="fv4-mono-label">{commodity.unit}</span>
              <h3>
                <Link
                  href={`/market/stock/${encodeURIComponent(commodity.symbol)}`}
                >
                  {commodity.name}
                </Link>
              </h3>
              <p className="benchmark-price fv4-index-price">
                {inRupees !== null ? (
                  <Money value={inRupees} />
                ) : price !== null ? (
                  formatPrice(price, quote?.currency)
                ) : (
                  <small role={loading ? "status" : undefined}>
                    {loading ? "Loading quote…" : "Quote unavailable"}
                  </small>
                )}
              </p>
              <p className="desk-muted">
                {inRupees !== null && fx
                  ? `${formatPrice(price!, quote?.currency)} × ₹${fxRate!.toFixed(2)} per $1${fx.stale ? " · Last known exchange rate" : ""}`
                  : price !== null
                    ? "USD/INR rate unavailable — showing the USD price"
                    : ""}
              </p>
              <div className="benchmark-change">
                <Change value={quote?.changePercent ?? null} />
                {quote?.price != null && (
                  <small>
                    {quote.stale ? "Last known" : "Fetched"} ·{" "}
                    {formatFetchedAt(quote.fetchedAt)}
                  </small>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
