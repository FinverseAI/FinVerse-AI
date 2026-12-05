"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  formatFetchedAt,
  formatPrice,
  todayIst,
  type OverviewResponse,
  type SearchResult,
} from "../../../lib/market";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";
import { notifyChanged } from "../../../lib/activity-sync";
import { PanelHeading } from "../../(module-one)/dashboard/ui";
import {
  alertReviewFacts,
  ReviewReceipt,
  ReviewStep,
} from "../../(module-one)/dashboard/review-step";

type Watched = OverviewResponse["watchlist"][number];

/**
 * Price alerts manager (item 52). Alerts are evaluated when the
 * overview loads and when "Evaluate now" is pressed; a scheduled
 * check also runs from the cron endpoint (item 12) once an external
 * cron trigger is configured, and the page says so.
 */
export function AlertsManager({
  overview,
  loading,
  error,
  onChanged,
  initialSymbol = null,
}: {
  overview: OverviewResponse | null;
  loading: boolean;
  error: string;
  onChanged: () => void;
  /** Prefilled from ?symbol= — the stock table's "Set alert" link. */
  initialSymbol?: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [evaluateResult, setEvaluateResult] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDirection, setEditDirection] = useState("above");
  const [editPrice, setEditPrice] = useState("");
  const [query, setQuery] = useState(initialSymbol ?? "");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [newSymbol, setNewSymbol] = useState(initialSymbol ?? "");
  const [newName, setNewName] = useState<string | null>(null);
  const [newDirection, setNewDirection] = useState("above");
  const [newPrice, setNewPrice] = useState("");
  // Phase 4: Create alert opens the review step; only Confirm saves.
  const [pendingAlert, setPendingAlert] = useState<{
    symbol: string;
    name: string | null;
    direction: string;
    price: string;
  } | null>(null);
  const [alertReceipt, setAlertReceipt] = useState<{
    reference?: string;
    summary: string;
  } | null>(null);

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
        if (active) setSearchError(activityError(caught));
      } finally {
        if (active) setSearching(false);
      }
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const watched = overview?.watchlist ?? [];
  const active = watched.filter(
    (item) =>
      item.alertDirection && item.alertPrice != null && !item.alertFiredAt,
  );
  const triggered = watched.filter((item) => item.alertFiredAt);
  // Triggered today, by the IST date the alert fired — never UTC.
  const triggeredToday = triggered.filter(
    (item) =>
      item.alertFiredAt && todayIst(new Date(item.alertFiredAt)) === todayIst(),
  ).length;
  // Last checked: the latest quote fetch on this overview load — the
  // load is when alerts are evaluated — derived, never set in an
  // effect. Evaluate now refetches the overview, so it refreshes too.
  const lastChecked = useMemo(() => {
    if (!overview) return null;
    const stamps = overview.watchlist
      .map((item) => item.quote?.fetchedAt)
      .filter((stamp): stamp is string => Boolean(stamp));
    return stamps.length > 0 ? ([...stamps].sort().reverse()[0] ?? null) : null;
  }, [overview]);
  const noAlert = watched.filter(
    (item) => !item.alertDirection || item.alertPrice == null,
  );

  async function saveAlert(item: Watched, direction: string, price: string) {
    setActionError("");
    setBusy(true);
    try {
      await activityRequest(`/api/watchlist/${encodeURIComponent(item.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          note: item.note ?? "",
          alertDirection: direction || null,
          alertPrice: direction ? price : null,
          groupName: item.groupName ?? null,
        }),
      });
      notifyChanged(["watchlist", "market"]);
      onChanged();
    } catch (caught) {
      setActionError(activityError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function evaluateNow() {
    setActionError("");
    setEvaluateResult("");
    setBusy(true);
    try {
      const data = await activityRequest<{
        fired: unknown[];
        evaluatedAt: string;
        note: string;
      }>("/api/market/alerts/evaluate", { method: "POST" });
      const count = Array.isArray(data.fired) ? data.fired.length : 0;
      setEvaluateResult(
        `Evaluated ${formatFetchedAt(data.evaluatedAt)}. ${count} alert${count === 1 ? "" : "s"} fired. ${data.note ?? ""}`,
      );
      notifyChanged(["watchlist", "market"]);
      onChanged();
    } catch (caught) {
      setActionError(activityError(caught));
    } finally {
      setBusy(false);
    }
  }

  function stageAlert() {
    if (!newSymbol || !newPrice) return;
    setActionError("");
    setPendingAlert({
      symbol: newSymbol,
      name: newName,
      direction: newDirection,
      price: newPrice,
    });
  }

  async function createAlert() {
    if (!pendingAlert) return;
    const { symbol, name, direction, price } = pendingAlert;
    setActionError("");
    setBusy(true);
    try {
      let reference: string;
      const existing = watched.find((item) => item.symbol === symbol);
      if (existing) {
        await saveAlert(existing, direction, price);
        reference = existing.id;
      } else {
        // Create the watch entry first, then attach the alert — the
        // create endpoint only takes symbol and name.
        const created = await activityRequest<{ id: string }>(
          "/api/watchlist",
          {
            method: "POST",
            body: JSON.stringify({
              symbol,
              name: name ?? undefined,
            }),
          },
        );
        await activityRequest(
          `/api/watchlist/${encodeURIComponent(created.id)}`,
          {
            method: "PUT",
            body: JSON.stringify({
              note: "",
              alertDirection: direction,
              alertPrice: price,
              groupName: null,
            }),
          },
        );
        notifyChanged(["watchlist", "market"]);
        onChanged();
        reference = created.id;
      }
      setAlertReceipt({
        reference,
        summary: `Alert created for ${symbol}: ${direction === "above" ? "at or above" : "at or below"} ${price}.`,
      });
      setPendingAlert(null);
      setNewSymbol("");
      setNewName(null);
      setNewPrice("");
      setQuery("");
    } catch (caught) {
      setActionError(activityError(caught));
    } finally {
      setBusy(false);
    }
  }

  function distance(item: Watched): string {
    if (
      item.quote?.price == null ||
      item.alertPrice == null ||
      item.alertDirection == null
    )
      return "Awaiting quote";
    const pct = ((item.quote.price - item.alertPrice) / item.alertPrice) * 100;
    const away = Math.abs(pct);
    return item.alertDirection === "above"
      ? pct >= 0
        ? "Target reached"
        : `${away.toFixed(1)}% below target`
      : pct <= 0
        ? "Target reached"
        : `${away.toFixed(1)}% above target`;
  }

  return (
    <div className="space-y-5">
      <section className="dash-panel">
        <div className="desk-heading">
          <div>
            <h3>Price alerts</h3>
            <p className="desk-muted">
              Alerts are checked when the market overview loads and when you
              press Evaluate now. A scheduled check also runs on a cron trigger
              once it is configured — until then, an alert fires on the next
              load after the price crosses.
            </p>
          </div>
          <button
            type="button"
            className="dash-primary px-3 py-2"
            onClick={evaluateNow}
            disabled={busy || loading}
          >
            {busy ? "Evaluating…" : "Evaluate now"}
          </button>
        </div>
        {evaluateResult && (
          <p role="status" className="mt-3 text-sm text-dash-muted">
            {evaluateResult}
          </p>
        )}
        <div
          className="mt-4 grid grid-cols-3 gap-3"
          role="status"
          aria-label="Alert summary"
        >
          <div>
            <p className="fv4-mono-label">Active alerts</p>
            <p className="mt-1 font-fv-serif text-3xl leading-none tabular-nums text-fv-ink">
              {active.length}
            </p>
          </div>
          <div>
            <p className="fv4-mono-label">Triggered today</p>
            <p className="mt-1 font-fv-serif text-3xl leading-none tabular-nums text-fv-ink">
              {triggeredToday}
            </p>
          </div>
          <div>
            <p className="fv4-mono-label">Last checked</p>
            <p className="mt-2 text-sm leading-5 text-fv-muted">
              {lastChecked ? formatFetchedAt(lastChecked) : "Not checked yet"}
            </p>
          </div>
        </div>
        {actionError && (
          <p role="alert" className="mt-3 text-sm text-dash-red">
            {actionError}
          </p>
        )}
        {loading ? (
          <p role="status" className="desk-muted mt-4">
            Loading alerts…
          </p>
        ) : error ? (
          <p role="alert" className="market-negative mt-4">
            {error}
          </p>
        ) : (
          <>
            <h4 className="mt-6 text-base font-semibold">
              Active ({active.length})
            </h4>
            {active.length === 0 ? (
              <p className="desk-empty mt-2">
                No active alerts. Create one below — it watches the price and
                fires on the next overview load after a cross.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-dash-border">
                {active.map((item) => (
                  <li key={item.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Link
                        className="font-medium text-dash-text hover:text-dash-accent"
                        href={`/market/stock/${encodeURIComponent(item.symbol)}`}
                      >
                        {item.symbol}
                      </Link>
                      <span className="text-sm text-dash-muted">
                        {item.alertDirection === "above" ? "≥" : "≤"}{" "}
                        {item.quote
                          ? formatPrice(item.alertPrice!, item.quote.currency)
                          : item.alertPrice}
                      </span>
                      <span className="text-sm text-dash-muted">
                        {item.quote?.price != null
                          ? `now ${formatPrice(item.quote.price, item.quote.currency)} — `
                          : ""}
                        {distance(item)}
                      </span>
                      <span className="ml-auto flex gap-2">
                        <button
                          type="button"
                          className="dash-small-button"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditDirection(item.alertDirection ?? "above");
                            setEditPrice(String(item.alertPrice ?? ""));
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="dash-small-button"
                          disabled={busy}
                          onClick={() => saveAlert(item, "", "")}
                        >
                          Delete
                        </button>
                      </span>
                    </div>
                    {editingId === item.id && (
                      <form
                        className="mt-3 flex flex-wrap items-end gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          setEditingId(null);
                          void saveAlert(item, editDirection, editPrice);
                        }}
                      >
                        <label className="text-sm">
                          Direction
                          <select
                            className="dash-input mt-1 block"
                            value={editDirection}
                            onChange={(e) => setEditDirection(e.target.value)}
                          >
                            <option value="above">At or above</option>
                            <option value="below">At or below</option>
                          </select>
                        </label>
                        <label className="text-sm">
                          Target
                          <input
                            className="dash-input mt-1 block"
                            type="number"
                            min="0.01"
                            step="0.01"
                            required
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value)}
                          />
                        </label>
                        <button
                          className="dash-primary px-3 py-2"
                          disabled={busy}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="dash-small-button"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <h4 className="mt-6 text-base font-semibold">
              Triggered ({triggered.length})
            </h4>
            {triggered.length === 0 ? (
              <p className="desk-muted mt-2 text-sm">
                Nothing has fired. Triggered alerts stay here until the price
                moves back across the target and the alert re-arms.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-dash-border">
                {triggered.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center gap-x-3 py-3"
                  >
                    <Link
                      className="font-medium text-dash-text hover:text-dash-accent"
                      href={`/market/stock/${encodeURIComponent(item.symbol)}`}
                    >
                      {item.symbol}
                    </Link>
                    <span className="text-sm text-dash-muted">
                      {/* The price shown is the alert target, not the
                        price it fired at — the quote crossed the target,
                        it did not necessarily land on it. */}
                      {item.alertDirection === "above"
                        ? "rose above target"
                        : "fell below target"}{" "}
                      {item.quote
                        ? formatPrice(item.alertPrice!, item.quote.currency)
                        : item.alertPrice}{" "}
                      · fired{" "}
                      {item.alertFiredAt
                        ? formatFetchedAt(item.alertFiredAt)
                        : ""}
                    </span>
                    <span className="ml-auto flex gap-2">
                      <button
                        type="button"
                        className="dash-small-button"
                        onClick={() =>
                          saveAlert(
                            item,
                            item.alertDirection ?? "above",
                            String(item.alertPrice ?? ""),
                          )
                        }
                        disabled={busy}
                      >
                        Re-arm
                      </button>
                      <button
                        type="button"
                        className="dash-small-button"
                        onClick={() => saveAlert(item, "", "")}
                        disabled={busy}
                      >
                        Delete
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <section className="dash-panel">
        <PanelHeading icon="bell" title="Create an alert" />
        {alertReceipt ? (
          <div className="mt-4">
            <ReviewReceipt
              reference={alertReceipt.reference}
              summary={alertReceipt.summary}
              onDone={() => setAlertReceipt(null)}
            />
          </div>
        ) : pendingAlert ? (
          <div className="mt-4">
            <ReviewStep
              title="Review this alert"
              intro="Check every detail before saving. Change anything that is wrong."
              facts={alertReviewFacts({
                symbol: pendingAlert.symbol,
                name: pendingAlert.name,
                direction: pendingAlert.direction,
                price: pendingAlert.price,
                currency:
                  watched.find((item) => item.symbol === pendingAlert.symbol)
                    ?.quote?.currency ?? null,
                currentPrice:
                  watched.find((item) => item.symbol === pendingAlert.symbol)
                    ?.quote?.price ?? null,
              }).map((fact) => ({
                ...fact,
                onChange: () => {
                  setActionError("");
                  setPendingAlert(null);
                },
              }))}
              confirmLabel="Create alert"
              onConfirm={() => void createAlert()}
              onBack={() => {
                setActionError("");
                setPendingAlert(null);
              }}
              saving={busy}
              error={actionError}
            />
          </div>
        ) : (
          <>
            <label className="mt-4 block text-sm">
              Stock
              <input
                className="dash-input mt-2 w-full"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setNewSymbol("");
                  setNewName(null);
                  setSearchError("");
                  setSearching(e.target.value.trim().length >= 2);
                }}
                placeholder="Search companies or symbols"
                autoComplete="off"
              />
            </label>
            {searching && query.trim().length >= 2 && (
              <p role="status" className="mt-2 text-sm text-dash-muted">
                Searching…
              </p>
            )}
            {searchError && (
              <p role="alert" className="mt-2 text-sm text-dash-red">
                {searchError}
              </p>
            )}
            {results.length > 0 && query.trim().length >= 2 && !newSymbol && (
              <ul className="mt-3 divide-y divide-dash-border">
                {results.map((result) => (
                  <li
                    key={result.symbol}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <button
                      type="button"
                      className="text-left text-sm font-medium text-dash-text hover:text-dash-accent"
                      onClick={() => {
                        setNewSymbol(result.symbol);
                        setNewName(result.name ?? null);
                        setQuery(result.name ?? result.symbol);
                      }}
                    >
                      {result.name ?? result.symbol}
                      <span className="block font-mono text-xs text-dash-muted">
                        {result.symbol}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {newSymbol && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <label className="block text-sm">
                  Direction
                  <select
                    className="dash-input mt-2 w-full"
                    value={newDirection}
                    onChange={(e) => setNewDirection(e.target.value)}
                  >
                    <option value="above">At or above</option>
                    <option value="below">At or below</option>
                  </select>
                </label>
                <label className="block text-sm">
                  Target price
                  <input
                    className="dash-input mt-2 w-full"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                  />
                </label>
              </div>
            )}
            {noAlert.length > 0 && (
              <p className="desk-muted mt-4">
                Watched without an alert:{" "}
                {noAlert.map((item) => item.symbol).join(", ")}. Pick one above
                to add an alert to it.
              </p>
            )}
            <button
              type="button"
              className="dash-primary mt-4 px-4 py-2"
              disabled={busy || !newSymbol || !newPrice}
              onClick={() => stageAlert()}
            >
              {busy ? "Saving…" : "Create alert"}
            </button>
          </>
        )}
      </section>
    </div>
  );
}
