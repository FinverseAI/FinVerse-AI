"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearDeepLinkParams } from "../../../lib/deep-link";
import {
  buildDigest,
  formatFetchedAt,
  formatPrice,
  readLastSeen,
  writeLastSeen,
  type DigestItem,
  type HistoryResponse,
  type OverviewResponse,
  type SearchResult,
} from "../../../lib/market";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";
import { notifyChanged } from "../../../lib/activity-sync";
import { stockCardClick, stockCardKeyDown } from "../../../lib/stock-card";
import { Icon, PanelHeading } from "../../(module-one)/dashboard/ui";
import { Modal } from "../../(module-one)/dashboard/modal";
import { Change } from "./market-board";
import { RangeBar, Sparkline } from "./overview-panels";

type Watched = OverviewResponse["watchlist"][number];

const DEFAULT_GROUP = "Watchlist";
const GROUPS_KEY = "finverse-watchlist-groups-v1";

function groupOf(item: Watched): string {
  return item.groupName?.trim() ? item.groupName.trim() : DEFAULT_GROUP;
}

function readStoredGroups(): string[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(GROUPS_KEY) ?? "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter(
          (g): g is string => typeof g === "string" && g.trim() !== "",
        )
      : [];
  } catch {
    return [];
  }
}

function storeGroups(groups: string[]) {
  try {
    localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
  } catch {
    // Private mode: groups still work for this visit.
  }
}

function alertStatus(item: Watched) {
  if (!item.alertDirection || item.alertPrice == null) return "No alert";
  // A recorded firing outranks the live quote: the target WAS reached,
  // even if the current quote is stale or missing. The state clears
  // when the price moves back and the alert re-arms.
  if (item.alertFiredAt) return "Target reached";
  if (item.quote?.price == null || item.quote.stale) return "Awaiting quote";
  const reached =
    item.alertDirection === "above"
      ? item.quote.price >= item.alertPrice
      : item.quote.price <= item.alertPrice;
  return reached ? "Target reached" : "Watching";
}

/** 1-month sparkline for one watched symbol; fails open to a dash. */
function WatchSparkline({ symbol }: { symbol: string }) {
  const [closes, setCloses] = useState<number[] | null>(null);
  useEffect(() => {
    let active = true;
    activityRequest<HistoryResponse>(
      `/api/market/history/${encodeURIComponent(symbol)}?range=1mo`,
    )
      .then((data) => {
        if (active)
          setCloses(data.bars.map((bar) => bar.close).filter((v) => v > 0));
      })
      .catch(() => {
        // No sparkline is fine — the price column still shows.
      });
    return () => {
      active = false;
    };
  }, [symbol]);
  if (!closes || closes.length < 2)
    return <span className="text-dash-muted">–</span>;
  return (
    <Sparkline
      values={closes}
      width={96}
      height={28}
      tone="sage"
      label={`${symbol} closes over the last month`}
    />
  );
}

/** 1-month range bar for one watched symbol; fails open to a dash. */
function WatchRange({
  symbol,
  currency,
}: {
  symbol: string;
  currency: string;
}) {
  const [bars, setBars] = useState<HistoryResponse["bars"] | null>(null);
  useEffect(() => {
    let active = true;
    activityRequest<HistoryResponse>(
      `/api/market/history/${encodeURIComponent(symbol)}?range=1mo`,
    )
      .then((data) => {
        if (active) setBars(data.bars);
      })
      .catch(() => {
        // No range bar is fine — the price column still shows.
      });
    return () => {
      active = false;
    };
  }, [symbol]);
  if (!bars || bars.length < 2)
    return <span className="text-dash-muted">–</span>;
  const closes = bars.map((bar) => bar.close);
  const low = Math.min(...closes);
  const high = Math.max(...closes);
  return (
    <RangeBar
      low={low}
      high={high}
      value={closes[closes.length - 1] ?? null}
      label={`${symbol} position in its 1-month range`}
      format={(v) => formatPrice(v, currency)}
    />
  );
}

function WatchSettings({
  item,
  groups,
  onClose,
  onChanged,
}: {
  item: Watched;
  groups: string[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [note, setNote] = useState(item.note ?? "");
  const [direction, setDirection] = useState(item.alertDirection ?? "");
  const [price, setPrice] = useState(item.alertPrice?.toString() ?? "");
  const [group, setGroup] = useState(groupOf(item));
  const [newGroup, setNewGroup] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      title={`Watch settings · ${item.symbol}`}
      onClose={onClose}
      busy={busy}
    >
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            const targetGroup = (newGroup.trim() || group).trim();
            await activityRequest(
              `/api/watchlist/${encodeURIComponent(item.id)}`,
              {
                method: "PUT",
                body: JSON.stringify({
                  note,
                  alertDirection: direction || null,
                  alertPrice: direction ? price : null,
                  groupName: targetGroup === DEFAULT_GROUP ? null : targetGroup,
                }),
              },
            );
            onChanged();
            notifyChanged(["watchlist", "market"]);
            onClose();
          } catch (caught) {
            setError(activityError(caught));
            setBusy(false);
          }
        }}
      >
        <label className="block text-sm">
          Group
          <select
            className="dash-input mt-2 w-full"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              setNewGroup("");
            }}
          >
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Or a new group name
          <input
            className="dash-input mt-2 w-full"
            maxLength={40}
            value={newGroup}
            onChange={(e) => setNewGroup(e.target.value)}
            placeholder="e.g. Banking"
          />
        </label>
        <label className="block text-sm">
          Research note
          <textarea
            className="dash-input mt-2 w-full"
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            Price alert
            <select
              className="dash-input mt-2 w-full"
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
            >
              <option value="">No alert</option>
              <option value="above">At or above</option>
              <option value="below">At or below</option>
            </select>
          </label>
          <label className="block text-sm">
            Target {item.quote?.currency && `(${item.quote.currency})`}
            <input
              className="dash-input mt-2 w-full"
              type="number"
              min="0.01"
              max="100000000"
              step="0.01"
              required={!!direction}
              disabled={!direction}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
        </div>
        <p className="desk-muted">
          The status updates here when a quote refreshes. Changing the target
          re-arms a fired alert.
        </p>
        {error && (
          <p role="alert" className="market-negative">
            {error}
          </p>
        )}
        <button className="dash-primary px-4 py-2" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </button>
      </form>
    </Modal>
  );
}

export function Watchlist({
  overview,
  loading,
  error,
  onChanged,
  /** Item 6 (command palette deep-link): open the alert editor for this watched symbol once the overview loads. */
  initialAlertSymbol = null,
}: {
  overview: OverviewResponse | null;
  loading: boolean;
  error: string;
  onChanged: () => void;
  initialAlertSymbol?: string | null;
}) {
  const [editing, setEditing] = useState<Watched | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  // Item 6 — open the alert editor once, when the overview (and its
  // watchlist) has loaded. An unwatched symbol is a no-op: the page
  // just shows the watchlist. Same render-phase adjustment as the
  // dashboard deep-links (no setState in an effect): the guard resets
  // when the trigger clears (closing the editor strips ?alert=), so
  // the action reopens.
  const [alertLinked, setAlertLinked] = useState(false);
  if (initialAlertSymbol) {
    if (!alertLinked && !loading) {
      setAlertLinked(true);
      const found = (overview?.watchlist ?? []).find(
        (item) => item.symbol === initialAlertSymbol,
      );
      if (found) setEditing(found);
    }
  } else if (alertLinked) {
    setAlertLinked(false);
  }
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [watchBusy, setWatchBusy] = useState<string | null>(null);
  const [watchError, setWatchError] = useState("");
  const [storedGroups, setStoredGroups] = useState<string[]>(() =>
    readStoredGroups(),
  );
  const [newGroupName, setNewGroupName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  const groups = useMemo(() => {
    const fromItems = new Set(
      (overview?.watchlist ?? []).map((item) => groupOf(item)),
    );
    const all = [DEFAULT_GROUP, ...storedGroups, ...fromItems];
    return [...new Set(all)];
  }, [overview, storedGroups]);

  // "What changed" digest (item 57): computed once per overview load
  // against the last-seen prices, then dismissed or marked seen.
  const digest = useMemo<DigestItem[]>(() => {
    if (!overview) return [];
    const quotes = overview.watchlist
      .filter((item) => item.quote)
      .map((item) => ({
        symbol: item.symbol,
        price: item.quote!.price,
        changePercent: item.quote!.changePercent,
      }));
    const fired = new Set(overview.alerts.map((alert) => alert.symbol));
    return buildDigest(quotes, readLastSeen(), fired);
  }, [overview]);
  const visibleDigest = digest.filter((item) => !dismissed.has(item.id));

  function markAllSeen() {
    if (!overview) return;
    writeLastSeen(
      overview.watchlist
        .filter((item) => item.quote)
        .map((item) => ({
          symbol: item.symbol,
          price: item.quote!.price,
        })),
    );
    setDismissed(new Set(digest.map((item) => item.id)));
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await activityRequest<SearchResult[]>(
          `/api/market/search?q=${encodeURIComponent(trimmed)}`,
        );
        if (!active) return;
        setResults(Array.isArray(data) ? data : []);
        setSearchError("");
      } catch (caught) {
        if (!active) return;
        // Keep the previous results on a failed search; only the error
        // is new.
        setSearchError(activityError(caught));
      } finally {
        if (active) setSearching(false);
      }
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  // A short query hides previous results without clearing them: derived
  // during render instead of synchronised in the effect.
  const showResults = query.trim().length >= 2;
  const visibleResults = showResults ? results : [];

  const watchedSymbols = new Set(
    overview?.watchlist.map((item) => item.symbol) ?? [],
  );

  async function addToWatchlist(result: SearchResult) {
    setWatchError("");
    setWatchBusy(result.symbol);
    try {
      await activityRequest("/api/watchlist", {
        method: "POST",
        body: JSON.stringify({
          symbol: result.symbol,
          name: result.name ?? undefined,
        }),
      });
      notifyChanged(["watchlist", "market"]);
      onChanged();
    } catch (caught) {
      setWatchError(activityError(caught));
    } finally {
      setWatchBusy(null);
    }
  }

  async function removeFromWatchlist(id: string) {
    setWatchError("");
    setWatchBusy(id);
    try {
      await activityRequest(`/api/watchlist/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      notifyChanged(["watchlist", "market"]);
      onChanged();
    } catch (caught) {
      setWatchError(activityError(caught));
    } finally {
      setWatchBusy(null);
    }
  }

  async function moveItemToGroup(item: Watched, group: string) {
    setWatchError("");
    try {
      await activityRequest(`/api/watchlist/${encodeURIComponent(item.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          note: item.note ?? "",
          alertDirection: item.alertDirection,
          alertPrice: item.alertPrice,
          groupName: group === DEFAULT_GROUP ? null : group,
        }),
      });
      notifyChanged(["watchlist", "market"]);
      onChanged();
    } catch (caught) {
      setWatchError(activityError(caught));
    }
  }

  async function deleteGroup(group: string) {
    // Deleting a group moves its items back to the default list —
    // nothing is un-watched by accident.
    const items = (overview?.watchlist ?? []).filter(
      (item) => groupOf(item) === group,
    );
    setWatchError("");
    try {
      await Promise.all(
        items.map((item) =>
          activityRequest(`/api/watchlist/${encodeURIComponent(item.id)}`, {
            method: "PUT",
            body: JSON.stringify({
              note: item.note ?? "",
              alertDirection: item.alertDirection,
              alertPrice: item.alertPrice,
              groupName: null,
            }),
          }),
        ),
      );
      const next = storedGroups.filter((g) => g !== group);
      setStoredGroups(next);
      storeGroups(next);
      notifyChanged(["watchlist", "market"]);
      onChanged();
    } catch (caught) {
      setWatchError(activityError(caught));
    }
  }

  function createGroup() {
    const name = newGroupName.trim();
    if (!name || groups.includes(name)) return;
    const next = [...storedGroups, name];
    setStoredGroups(next);
    storeGroups(next);
    setNewGroupName("");
  }

  return (
    <div className="space-y-5">
      {visibleDigest.length > 0 && (
        <section
          className="dash-panel"
          aria-label="What changed since your last visit"
          role="status"
        >
          <div className="desk-heading">
            <h3>What changed since your last visit</h3>
            <button className="dash-small-button" onClick={markAllSeen}>
              Mark all seen
            </button>
          </div>
          <ul className="mt-3 space-y-2">
            {visibleDigest.map((item) => (
              <li
                key={item.id}
                className="surface-inset flex items-center gap-2 border px-3 py-2 text-sm"
              >
                <Link
                  className="font-medium text-dash-text hover:text-dash-accent"
                  href={`/market/stock/${encodeURIComponent(item.symbol)}`}
                >
                  {item.symbol}
                </Link>
                <span className="text-dash-muted">{item.text}</span>
                <button
                  type="button"
                  className="dash-small-button ml-auto"
                  onClick={() =>
                    setDismissed((prev) => new Set(prev).add(item.id))
                  }
                  aria-label={`Dismiss update for ${item.symbol}`}
                >
                  Dismiss
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(overview?.alerts?.length ?? 0) > 0 && (
        <section
          className="dash-panel"
          aria-label="Price alerts fired"
          role="status"
        >
          <PanelHeading icon="bell" title="Price alerts fired" />
          <ul className="mt-3 space-y-2">
            {overview!.alerts.map((alert) => (
              <li
                key={alert.id}
                className="surface-inset flex flex-wrap items-center gap-x-2 gap-y-1 border px-3 py-2 text-sm"
              >
                <Link
                  className="font-medium text-dash-text hover:text-dash-accent"
                  href={`/market/stock/${encodeURIComponent(alert.symbol)}`}
                >
                  {alert.symbol}
                </Link>
                <span className="text-dash-muted">
                  {alert.alertDirection === "above" ? "rose to" : "fell to"}{" "}
                  {formatPrice(alert.price, alert.currency)}, target{" "}
                  {alert.alertDirection === "above" ? "≥" : "≤"}{" "}
                  {formatPrice(alert.alertPrice, alert.currency)}
                </span>
                <span className="ml-auto font-mono text-xs text-dash-muted">
                  {formatFetchedAt(alert.firedAt)}
                </span>
              </li>
            ))}
          </ul>
          <p className="desk-muted mt-3">
            These fired on this load. They stay in your notifications until the
            price moves back across the target.
          </p>
        </section>
      )}

      <section className="dash-panel">
        <div className="desk-heading">
          <div>
            <h3>Watchlist groups</h3>
            {/* §7 #3: the count is derived from the same list the rows
                render — it can never disagree with them again. */}
            <p className="desk-muted">
              {overview ? (
                <>
                  <span className="font-fv-serif text-xl tabular-nums text-fv-ink">
                    {overview.watchlist.length}
                  </span>{" "}
                  saved {overview.watchlist.length === 1 ? "symbol" : "symbols"}{" "}
                  in {groups.length} {groups.length === 1 ? "group" : "groups"}
                </>
              ) : (
                "Your saved symbols, grouped"
              )}
            </p>
          </div>
          <button className="dash-small-button" onClick={onChanged}>
            Refresh quotes
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="new-group">
            New group name
          </label>
          <input
            id="new-group"
            className="dash-input"
            maxLength={40}
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") createGroup();
            }}
            placeholder="New group name"
          />
          <button
            type="button"
            className="dash-small-button"
            onClick={createGroup}
            disabled={!newGroupName.trim()}
          >
            Create group
          </button>
          <Link className="dash-small-button" href="/market/alerts">
            Manage alerts →
          </Link>
        </div>
        {loading ? (
          <p role="status" className="desk-muted mt-4">
            Loading watchlist…
          </p>
        ) : error ? (
          <p role="alert" className="market-negative mt-4">
            {error}
          </p>
        ) : !overview?.watchlist.length ? (
          <p className="desk-empty mt-4">
            No symbols watched yet. Find a stock below to start your watchlist.
          </p>
        ) : (
          groups.map((group) => {
            const items = (overview?.watchlist ?? []).filter(
              (item) => groupOf(item) === group,
            );
            if (items.length === 0 && group !== DEFAULT_GROUP) {
              return (
                <div key={group} className="mt-6">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold">{group}</h4>
                    <button
                      type="button"
                      className="dash-small-button"
                      onClick={() => {
                        setRenaming(group);
                        setRenameValue(group);
                      }}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className="dash-small-button"
                      onClick={() => deleteGroup(group)}
                    >
                      Delete group
                    </button>
                  </div>
                  <p className="desk-muted mt-2">
                    Empty — move a symbol here from its settings.
                  </p>
                </div>
              );
            }
            if (items.length === 0) return null;
            return (
              <div key={group} className="mt-6">
                <div className="flex flex-wrap items-center gap-2">
                  {renaming === group ? (
                    <>
                      <input
                        className="dash-input"
                        maxLength={40}
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        aria-label={`Rename group ${group}`}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="dash-small-button"
                        disabled={!renameValue.trim()}
                        onClick={() => {
                          const next = renameValue.trim();
                          void Promise.all(
                            items.map((item) => moveItemToGroup(item, next)),
                          );
                          setStoredGroups((prev) => {
                            const updated = prev
                              .filter((g) => g !== group)
                              .concat(next);
                            storeGroups(updated);
                            return updated;
                          });
                          setRenaming(null);
                        }}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="dash-small-button"
                        onClick={() => setRenaming(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <h4 className="text-sm font-semibold">{group}</h4>
                      <span className="text-xs text-dash-muted">
                        {items.length}{" "}
                        {items.length === 1 ? "symbol" : "symbols"}
                      </span>
                      {group !== DEFAULT_GROUP && (
                        <>
                          <button
                            type="button"
                            className="dash-small-button"
                            onClick={() => {
                              setRenaming(group);
                              setRenameValue(group);
                            }}
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            className="dash-small-button"
                            onClick={() => deleteGroup(group)}
                          >
                            Delete group
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
                <div
                  className="stock-table-scroll mt-3"
                  tabIndex={0}
                  role="region"
                  aria-label={`${group} watchlist table, scrollable`}
                >
                  <table className="stock-table watch-table">
                    <thead>
                      <tr>
                        {[
                          "Stock",
                          "Price / day",
                          "1-month trend",
                          "1-month range",
                          "Price alert",
                          "Status",
                          "Actions",
                        ].map((label) => (
                          <th key={label} scope="col">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr
                          key={item.id}
                          tabIndex={0}
                          className="stock-card"
                          onClick={stockCardClick}
                          onKeyDown={stockCardKeyDown}
                        >
                          <td>
                            <Link
                              className="stock-identity"
                              href={`/market/stock/${encodeURIComponent(item.symbol)}`}
                            >
                              <strong>{item.symbol}</strong>
                              <small>{item.name ?? item.quote?.name}</small>
                            </Link>
                          </td>
                          <td>
                            {item.quote?.price != null ? (
                              <>
                                {formatPrice(
                                  item.quote.price,
                                  item.quote.currency,
                                )}{" "}
                                <Change value={item.quote.changePercent} />
                                <small>
                                  {item.quote.stale && "Last known · "}
                                  {formatFetchedAt(item.quote.fetchedAt)}
                                </small>
                              </>
                            ) : (
                              ""
                            )}
                          </td>
                          <td>
                            <WatchSparkline symbol={item.symbol} />
                          </td>
                          <td>
                            {item.quote ? (
                              <WatchRange
                                symbol={item.symbol}
                                currency={item.quote.currency}
                              />
                            ) : (
                              "–"
                            )}
                          </td>
                          <td>
                            {item.alertPrice != null
                              ? `${item.alertDirection === "above" ? "≥" : "≤"} ${item.quote ? formatPrice(item.alertPrice, item.quote.currency) : item.alertPrice}`
                              : ""}
                          </td>
                          <td>
                            <span
                              className="watch-status"
                              data-hit={alertStatus(item) === "Target reached"}
                            >
                              {alertStatus(item)}
                            </span>
                          </td>
                          <td>
                            <div className="flex items-center justify-end gap-3">
                              <button
                                className="dash-small-button"
                                onClick={() => setEditing(item)}
                              >
                                Edit
                              </button>
                              <button
                                aria-label={`Remove ${item.symbol}`}
                                disabled={watchBusy === item.id}
                                onClick={() => removeFromWatchlist(item.id)}
                              >
                                <Icon name="trash" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
        {watchError && (
          <p role="alert" className="mt-4 text-sm text-dash-red">
            {watchError}
          </p>
        )}
      </section>

      <section aria-label="Search stocks" className="dash-panel">
        <PanelHeading icon="search" title="Add to watchlist" />
        <label className="relative mt-4 block">
          <span className="sr-only">Search stocks by name or symbol</span>
          <input
            className="dash-input w-full py-3 pl-10"
            value={query}
            onChange={(event) => {
              // Do not clear the previous results here: they stay on
              // screen until the debounced fetch returns, so typing
              // does not flicker the list away on every keystroke.
              setQuery(event.target.value);
              setSearchError("");
              setSearching(event.target.value.trim().length >= 2);
            }}
            placeholder="Search companies or symbols"
            aria-describedby="stock-search-help"
            autoComplete="off"
          />
          <Icon
            name="search"
            className="pointer-events-none absolute top-3 left-3 size-5 text-dash-muted"
          />
        </label>
        <p id="stock-search-help" className="mt-2 text-xs text-dash-muted">
          NSE symbols end in .NS and BSE symbols in .BO. Results come from Yahoo
          Finance.
        </p>
        {searching && showResults && (
          <p role="status" className="mt-4 text-sm text-dash-muted">
            Searching…
          </p>
        )}
        {searchError && showResults && (
          <p role="alert" className="mt-4 text-sm text-dash-red">
            {searchError}
          </p>
        )}
        {!searching &&
          showResults &&
          visibleResults.length === 0 &&
          !searchError && (
            <p className="mt-4 text-sm text-dash-muted">
              No matches for “{query.trim()}”. Check the spelling or try the
              symbol directly.
            </p>
          )}
        {visibleResults.length > 0 && (
          <ul className="mt-4 divide-y divide-dash-border">
            {visibleResults.map((result) => {
              const watched = watchedSymbols.has(result.symbol);
              return (
                <li
                  key={result.symbol}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/market/stock/${encodeURIComponent(result.symbol)}`}
                      className="text-sm font-medium text-dash-text hover:text-dash-accent"
                    >
                      {result.name ?? result.symbol}
                    </Link>
                    <p className="mt-0.5 font-mono text-xs text-dash-muted">
                      {result.symbol}
                      {result.exchange ? ` · ${result.exchange}` : ""}
                      {result.type ? ` · ${result.type}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="dash-small-button"
                    disabled={watched || watchBusy === result.symbol}
                    onClick={() => addToWatchlist(result)}
                  >
                    {watched
                      ? "Watching"
                      : watchBusy === result.symbol
                        ? "Adding…"
                        : "Add to watchlist"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {editing && (
        <WatchSettings
          item={editing}
          groups={groups}
          onClose={() => {
            setEditing(null);
            // Item 6 — the alert editor consumed its ?alert= trigger;
            // strip it so the palette action can reopen the editor.
            clearDeepLinkParams(router, pathname, ["alert"]);
          }}
          onChanged={onChanged}
        />
      )}
    </div>
  );
}
