"use client";

import Link from "next/link";
import type { WorkspaceTheme } from "../../../../lib/workspace-theme";
import {
  formatFetchedAt,
  type SectorDetailResponse,
} from "../../../../lib/market";
import type { ScreenedStock } from "../../../../lib/rag";
import { MarketShell } from "../market-shell";
import { Change, StockTable } from "../market-board";
import { Sparkline } from "../overview-panels";
import { useMarketData } from "../market-data";

/**
 * Groww Phase 4 (G17) — sector detail page. Plain `dash-panel`
 * sections under MarketShell: the audit's layout rule says other
 * pages get a new `dash-panel` section and adding a band wrapper
 * here would be a new pattern, so there is deliberately no
 * `.fv-band` on this page.
 */
export function SectorPage({
  slug,
  initialTheme,
  isGuest,
}: {
  slug: string;
  initialTheme?: WorkspaceTheme;
  isGuest?: boolean;
}) {
  const sector = useMarketData<SectorDetailResponse>(
    `/api/market/sector/${encodeURIComponent(slug)}`,
    true,
    ["market"],
  );
  const data = sector.data;
  return (
    <MarketShell
      initialTheme={initialTheme}
      isGuest={isGuest}
      eyebrow="FinVerse / Investment desk / Sectors"
      title={data?.name ?? "Sector"}
      description={
        data
          ? `${data.stockCount} ${data.stockCount === 1 ? "stock" : "stocks"} in the NIFTY 50 universe · sector detail from Yahoo Finance quotes.`
          : "Sector detail from the NIFTY 50 universe."
      }
    >
      <p>
        <Link className="desk-link" href="/market">
          ← Back to market overview
        </Link>
      </p>
      {sector.loading && (
        <p role="status" className="dash-panel">
          Loading sector…
        </p>
      )}
      {sector.error && (
        <p role="alert" className="dash-panel">
          {sector.error}{" "}
          <button className="desk-link" onClick={sector.refresh}>
            Retry
          </button>
        </p>
      )}
      {data && (
        <>
          <section className="dash-panel" aria-label="Sector summary">
            <div className="desk-heading">
              <div>
                <h3>{data.name}</h3>
                <p className="desk-muted">
                  {data.stockCount} {data.stockCount === 1 ? "stock" : "stocks"}{" "}
                  · {data.advancing} advancing · {data.declining} declining ·{" "}
                  {data.unchanged} unchanged
                </p>
              </div>
            </div>
            <dl className="grid gap-3 sm:grid-cols-3">
              <div>
                <dt className="fv4-mono-label">Avg day change</dt>
                <dd className="mt-1">
                  <Change value={data.avgDayChange} />
                </dd>
              </div>
              <div>
                <dt className="fv4-mono-label">Avg P/E</dt>
                <dd className="mt-1 text-xl font-semibold">
                  {data.avgPe === null ? "–" : data.avgPe.toFixed(2)}
                </dd>
              </div>
              <div>
                <dt className="fv4-mono-label">Breadth</dt>
                <dd className="mt-1 text-sm leading-6">
                  {data.advancing} advancing · {data.declining} declining ·{" "}
                  {data.unchanged} unchanged
                </dd>
              </div>
            </dl>
            <p className="desk-muted mt-3">
              Averages cover the priced constituents only; the average P/E
              covers only the constituents Yahoo reports a trailing P/E for.
              Checked {formatFetchedAt(data.fetchedAt)}
            </p>
          </section>
          <section className="dash-panel" aria-label="Sector trend">
            <h3>One-month trend</h3>
            {data.trendUnavailable || data.trend.length < 2 ? (
              <p className="desk-muted">
                Sector trend unavailable — no cached history covers this sector
                yet, so there is no trend line to show.
              </p>
            ) : (
              <>
                <Sparkline
                  values={data.trend.map((point) => point.value)}
                  width={560}
                  height={96}
                  label={`${data.name} equal-weighted mean constituent close over the last month`}
                />
                <p className="desk-muted mt-2">
                  Equal-weighted mean constituent close (₹), last 30 days — a
                  mean price, not an index level. A day counts only when at
                  least half the constituents have a bar for it.
                </p>
              </>
            )}
          </section>
          <section className="dash-panel" aria-label="Sector constituents">
            <h3>Constituents</h3>
            {data.constituents.length === 0 ? (
              <p className="desk-muted">
                No constituents listed for this sector.
              </p>
            ) : (
              <StockTable
                stocks={data.constituents.map((constituent): ScreenedStock => ({
                  symbol: constituent.symbol,
                  name: constituent.name,
                  price: constituent.price,
                  changePercent: constituent.dayChange,
                  marketCap: constituent.marketCap,
                  trailingPE: constituent.pe,
                  sector: data.name,
                  rsi14: null,
                  sma20: null,
                  sma50: null,
                  change1moPercent: null,
                  stale: false,
                  currency: "INR",
                  fetchedAt: data.fetchedAt,
                }))}
              />
            )}
            <p className="desk-muted mt-3">
              Source: {data.source}. Prices 15-min delayed · Yahoo Finance.
            </p>
          </section>
        </>
      )}
    </MarketShell>
  );
}

export default SectorPage;
