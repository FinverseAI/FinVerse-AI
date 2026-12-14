"use client";

/**
 * Persistent marketwatch rail (revamp item 17). Lives on market pages
 * as the left column: symbol, LTP, day change; click a row to navigate,
 * hover reveals Chart / Alert / Remove. Data comes from the existing
 * watchlist API via /api/market/overview; agent C owns the data wiring
 * on the market pages — this component is the rail itself.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  formatPercent,
  formatPrice,
  type OverviewResponse,
} from "../lib/market";
import { useToast } from "../lib/toast";
import { Icon } from "../app/(module-one)/dashboard/ui";
import { EmptyState, ErrorState, TableSkeleton } from "./states";

type RailRow = OverviewResponse["watchlist"][number];

export function MarketwatchRail({ activeSymbol }: { activeSymbol?: string }) {
  const [rows, setRows] = useState<RailRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [expanded, setExpanded] = useState(false);
  const { toast, toastUndo } = useToast();

  // Mount fetch: plain function (not a useCallback) so the effect can
  // run once on mount.
  const load = async () => {
    setState("loading");
    try {
      const response = await fetch("/api/market/overview", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`Overview returned ${response.status}`);
      const data = (await response.json()) as OverviewResponse;
      setRows(data.watchlist ?? []);
      setState("ready");
    } catch {
      setState("error");
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, []);

  async function remove(item: RailRow) {
    const previous = rows;
    setRows((current) => current.filter((row) => row.id !== item.id));
    try {
      const response = await fetch(`/api/watchlist/${item.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      // Guest mode is read-only: the forwarder refuses the delete with
      // 403 and the same message — say so instead of blaming the
      // connection (other gated actions use this wording too).
      if (response.status === 403) {
        setRows(previous);
        toast({
          message:
            "Guest demo is read-only. Create an account or sign in to make changes.",
          tone: "error",
        });
        return;
      }
      if (!response.ok) throw new Error("Remove failed");
      toastUndo(`${item.symbol} removed from your watchlist.`, () => {
        setRows(previous);
        void fetch("/api/watchlist", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ symbol: item.symbol }),
        }).catch(() => {});
      });
    } catch {
      setRows(previous);
      toast({
        message: `Couldn't remove ${item.symbol} — check your connection and retry.`,
        tone: "error",
      });
    }
  }

  return (
    <aside
      id="market-watchlist"
      data-fv-card="Watchlist"
      aria-label="Watchlist"
      className="dash-panel flex min-w-0 flex-col overflow-hidden"
    >
      <div className="flex items-center gap-2 border-b border-dash-border px-3 py-2.5">
        <h2 className="fv-section-title text-fv-ink">Watchlist</h2>
      </div>
      {state === "loading" && (
        <div className="p-3">
          <TableSkeleton rows={5} />
        </div>
      )}
      {state === "error" && (
        <div className="p-3">
          <ErrorState
            title="Couldn't load your watchlist"
            cause="The market service didn't respond. Your watchlist is unchanged."
            onRetry={() => void load()}
          />
        </div>
      )}
      {state === "ready" && rows.length === 0 && (
        <div className="p-3">
          <EmptyState
            title="No stocks in your watchlist yet"
            body="Add a stock to follow its price here on every market page."
            actionLabel="Open the market"
            actionHref="/market"
          />
        </div>
      )}
      {state === "ready" && rows.length > 0 && (
        <>
          <ul className="min-w-0 divide-y divide-dash-border">
            {(expanded ? rows : rows.slice(0, 5)).map((item) => {
              const quote = item.quote;
              const change = quote?.changePercent ?? null;
              const up = change != null && change >= 0;
              return (
                <li key={item.id} className="group relative">
                  <Link
                    href={`/market/stock/${encodeURIComponent(item.symbol)}`}
                    aria-current={
                      activeSymbol === item.symbol ? "true" : undefined
                    }
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 text-sm ${
                      activeSymbol === item.symbol
                        ? "border-l-2 border-dash-accent bg-dash-raised"
                        : "border-l-2 border-transparent hover:bg-dash-raised"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {item.symbol}
                      </span>
                      <span className="block truncate text-xs text-dash-muted">
                        {item.name ?? "—"}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="fv-money block font-medium">
                        {quote?.price != null
                          ? formatPrice(quote.price, quote.currency)
                          : "—"}
                      </span>
                      <span
                        className={`flex items-center justify-end gap-1 text-xs ${
                          change == null
                            ? "text-dash-muted"
                            : up
                              ? "text-dash-green"
                              : "text-dash-red"
                        }`}
                      >
                        {change != null && (
                          <>
                            {up ? "▲" : "▼"} {formatPercent(change)}
                          </>
                        )}
                        {item.alertPrice != null && (
                          <Icon name="bell" className="size-3" />
                        )}
                      </span>
                    </span>
                  </Link>
                  <span className="absolute top-1/2 right-2 hidden -translate-y-1/2 gap-1 group-hover:flex">
                    <Link
                      href={`/market/stock/${encodeURIComponent(item.symbol)}`}
                      aria-label={`Chart for ${item.symbol}`}
                      className="dash-icon-button !size-7 !min-w-7"
                    >
                      <Icon name="chart" className="size-3.5" />
                    </Link>
                    <Link
                      href={`/market/alerts?symbol=${encodeURIComponent(item.symbol)}`}
                      aria-label={`Set a price alert for ${item.symbol}`}
                      title={`Set a price alert for ${item.symbol}`}
                      className="dash-icon-button !size-7 !min-w-7"
                    >
                      <Icon name="bell" className="size-3.5" />
                    </Link>
                    <button
                      type="button"
                      aria-label={`Remove ${item.symbol} from watchlist`}
                      onClick={() => void remove(item)}
                      className="dash-icon-button !size-7 !min-w-7"
                    >
                      <Icon name="close" className="size-3.5" />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          {rows.length > 5 && (
            <button
              type="button"
              className="desk-link px-3 py-2 text-left"
              aria-expanded={expanded}
              onClick={() => setExpanded((current) => !current)}
            >
              {expanded ? "Less" : `More (${rows.length - 5} more)`}
            </button>
          )}
        </>
      )}
    </aside>
  );
}
