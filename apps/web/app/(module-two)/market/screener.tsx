"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Change, StockTable } from "./market-board";
import { aiRequest } from "../../(module-one)/dashboard/ai-chat";
import {
  activityError,
  ActivityApiError,
} from "../../(module-one)/dashboard/use-activity";
import { PanelHeading } from "../../(module-one)/dashboard/ui";
import {
  formatFetchedAt,
  formatPercent,
  formatPrice,
} from "../../../lib/market";
import {
  claimToolLabel,
  formatClaimValues,
  isAiChatResponse,
  type AiChatResponse,
} from "../../../lib/ai";
import {
  buildScreenFilters,
  EMPTY_SCREENER_FORM,
  explainMatch,
  filterSnapshot,
  isScreenResponse,
  SCREENER_PRESETS,
  TREND_OPTIONS,
  type ScreenFilters,
  type ScreenedStock,
  type ScreenResponse,
  type ScreenerFormState,
} from "../../../lib/rag";

/**
 * Smart Stock Screener (Phase 2): deterministic filters over the Phase 0
 * market layer, plus an "Ask in words" mode where the LLM translates a
 * plain-English criterion into those same filters and summarises the
 * screened results. The screen itself is always computed, never guessed:
 * a stock with a missing metric cannot pass a filter that constrains it.
 */

const NUMBER_FIELDS: Array<{
  key: Exclude<keyof ScreenerFormState, "trend" | "sector">;
  label: string;
}> = [
  { key: "minPrice", label: "Min price (₹)" },
  { key: "maxPrice", label: "Max price (₹)" },
  {
    key: "minMarketCapCr",
    label: "Min market cap (₹ crore)",
  },
  {
    key: "maxMarketCapCr",
    label: "Max market cap (₹ crore)",
  },
  { key: "minRsi", label: "Min RSI (0–100)" },
  { key: "maxRsi", label: "Max RSI (0–100)" },
  { key: "minPe", label: "Min P/E" },
  { key: "maxPe", label: "Max P/E" },
  {
    key: "minDividendYield",
    label: "Min dividend yield (%)",
  },
  {
    key: "maxDividendYield",
    label: "Max dividend yield (%)",
  },
  {
    key: "minChange1mo",
    label: "Min 1-month change (%)",
  },
  {
    key: "maxChange1mo",
    label: "Max 1-month change (%)",
  },
];

const advancedFields = new Set([
  "minPe",
  "maxMarketCapCr",
  "minChange1mo",
  "maxChange1mo",
]);

const NL_SUGGESTIONS = [
  "Overbought stocks",
  "Large caps that fell this month",
  "Stocks above their 50-day average",
];

const SAVED_SCREENS_KEY = "finverse-saved-screens-v1";

type SavedScreen = {
  name: string;
  form: ScreenerFormState;
  sectors: string[];
};

const FORM_KEYS = Object.keys(
  EMPTY_SCREENER_FORM,
) as (keyof ScreenerFormState)[];

function formFromParams(params: URLSearchParams): ScreenerFormState {
  const form = { ...EMPTY_SCREENER_FORM };
  for (const key of FORM_KEYS) {
    const value = params.get(key);
    if (value !== null) form[key] = value;
  }
  return form;
}

function sectorsFromParams(params: URLSearchParams): string[] {
  const raw = params.get("sectors");
  return raw
    ? raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
}

function filtersToForm(filters: ScreenFilters): ScreenerFormState {
  const form = { ...EMPTY_SCREENER_FORM };
  const numeric: (keyof ScreenFilters)[] = [
    "minPrice",
    "maxPrice",
    "minMarketCapCr",
    "maxMarketCapCr",
    "minRsi",
    "maxRsi",
    "minPe",
    "maxPe",
    "minDividendYield",
    "maxDividendYield",
    "minChange1mo",
    "maxChange1mo",
    "limit",
  ];
  for (const key of numeric) {
    const value = filters[key];
    if (typeof value === "number")
      form[key as keyof ScreenerFormState] = String(value);
  }
  if (filters.trend) form.trend = filters.trend;
  return form;
}

function readSavedScreens(): SavedScreen[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(SAVED_SCREENS_KEY) ?? "[]",
    );
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is SavedScreen =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as SavedScreen).name === "string" &&
        typeof (entry as SavedScreen).form === "object",
    );
  } catch {
    return [];
  }
}

/**
 * One matched stock as a card: serif price, sector tag pill, the
 * "why it matched" reasons. Tag pills derive only from the stock
 * record — its sector and its moving-average trend — never guessed.
 */
function ScreenResultCard({
  stock,
  reasons,
}: {
  stock: ScreenedStock;
  reasons: string[];
}) {
  const tags: string[] = [];
  if (stock.sector) tags.push(`#${stock.sector.replace(/\s+/g, "")}`);
  const trendText =
    stock.sma20 === null || stock.price === null
      ? null
      : stock.price > stock.sma20
        ? "Above SMA-20"
        : stock.price < stock.sma20
          ? "Below SMA-20"
          : "At SMA-20";
  return (
    <article className="dash-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-fv-serif text-xl tabular-nums">
          <Link
            href={`/market/stock/${encodeURIComponent(stock.symbol)}`}
            className="hover:text-dash-accent"
          >
            {stock.symbol.replace(/\.(NS|BO)$/, "")}
          </Link>
        </h4>
        <Change value={stock.changePercent} />
      </div>
      <p className="mt-1 text-sm text-dash-muted">
        {stock.name ?? stock.symbol}
      </p>
      <p className="mt-3 font-fv-serif text-2xl tabular-nums">
        {stock.price === null
          ? "No price today"
          : formatPrice(stock.price, stock.currency)}
      </p>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-dash-muted">P/E</dt>
          <dd className="mt-0.5 font-mono text-sm">
            {stock.trailingPE?.toFixed(2) ?? "–"}
          </dd>
        </div>
        <div>
          <dt className="text-dash-muted">RSI 14</dt>
          <dd className="mt-0.5 font-mono text-sm">
            {stock.rsi14?.toFixed(1) ?? "–"}
          </dd>
        </div>
        <div>
          <dt className="text-dash-muted">1 month</dt>
          <dd className="mt-0.5 font-mono text-sm">
            {stock.change1moPercent === null
              ? "–"
              : formatPercent(stock.change1moPercent)}
          </dd>
        </div>
      </dl>
      {(tags.length > 0 || trendText) && (
        <p className="mt-3 flex flex-wrap gap-1">
          {tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-fv-hairline bg-fv-sage px-2 py-0.5 text-xs text-[#122d28]"
            >
              {tag}
            </span>
          ))}
          {trendText && (
            <span className="rounded-full border border-fv-hairline px-2 py-0.5 text-xs text-dash-muted">
              {trendText}
            </span>
          )}
        </p>
      )}
      {reasons.length > 0 && (
        <p className="mt-2 text-xs leading-5 text-dash-muted">
          {reasons.join(" · ")}
        </p>
      )}
    </article>
  );
}

function ScreenTable({ screen }: { screen: ScreenResponse }) {
  // Results render as cards first (Phase 4); the full table stays one
  // switch away. The switch is an instant state change.
  const [resultsView, setResultsView] = useState<"cards" | "table">("cards");
  return (
    <div>
      <p className="text-sm text-dash-muted">
        {screen.matches.length} of {screen.universe.length} stocks matched ·
        checked {formatFetchedAt(screen.evaluatedAt)}
      </p>
      {screen.matches.length === 0 ? (
        <div className="fv4-empty mt-4" role="status">
          <p className="font-medium text-fv-ink">
            {screen.unavailable.length === screen.universe.length &&
            screen.universe.length > 0
              ? "Stock quotes are unavailable for this screen."
              : "No stocks match these filters — loosen one rule"}
          </p>
          <p className="mt-1 text-sm">
            Try widening a price or RSI range, or clearing one sector.
          </p>
        </div>
      ) : (
        <>
          <div
            className="mt-4 flex flex-wrap gap-1 rounded-full border border-fv-hairline bg-fv-paper p-1"
            role="group"
            aria-label="Results view"
          >
            {(
              [
                ["cards", "Cards"],
                ["table", "Table"],
              ] as ["cards" | "table", string][]
            ).map(([option, label]) => (
              <button
                key={option}
                type="button"
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  resultsView === option
                    ? "bg-fv-volt fv-on-volt"
                    : "text-fv-muted"
                }`}
                aria-pressed={resultsView === option}
                onClick={() => setResultsView(option)}
              >
                {label}
              </button>
            ))}
          </div>
          {resultsView === "cards" ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {screen.matches.map((stock) => (
                <ScreenResultCard
                  key={stock.symbol}
                  stock={stock}
                  reasons={explainMatch(stock, screen.filters)}
                />
              ))}
            </div>
          ) : (
            <div className="mt-4">
              <StockTable
                stocks={screen.matches}
                screening
                reasons={(stock) => explainMatch(stock, screen.filters)}
              />
            </div>
          )}
        </>
      )}
      {screen.unavailable.length > 0 && (
        <p className="mt-4 text-xs text-dash-muted">
          Quotes unavailable for {screen.unavailable.join(", ")}.
        </p>
      )}
    </div>
  );
}

function screenErrorMessage(error: unknown): string {
  if (error instanceof ActivityApiError && error.status === 429) {
    return "You are asking too quickly. Please wait a moment and try again.";
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return "The screen took too long. Please try again.";
  }
  return activityError(error);
}

export function ScreenerSection({
  snapshot,
  snapshotError,
  onRetry,
}: {
  snapshot: ScreenResponse | null;
  snapshotError: string;
  onRetry: () => void;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [mode, setMode] = useState<"filters" | "nl">("filters");
  const [form, setForm] = useState<ScreenerFormState>(() =>
    formFromParams(searchParams),
  );
  const [selectedSectors, setSelectedSectors] = useState<string[]>(() =>
    sectorsFromParams(searchParams),
  );
  const [savedScreens, setSavedScreens] = useState<SavedScreen[]>(() =>
    readSavedScreens(),
  );
  const [saveName, setSaveName] = useState("");
  const [query, setQuery] = useState("");
  const [screen, setScreen] = useState<ScreenResponse | null>(null);
  const [aiResponse, setAiResponse] = useState<AiChatResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // The last results from valid bounds, kept on screen while the user is
  // mid-edit on invalid bounds instead of hiding everything.
  const [lastValidManual, setLastValidManual] = useState<ScreenResponse | null>(
    null,
  );
  const lastValidKey = useRef("");

  function setField(key: keyof ScreenerFormState, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function numericField(field: (typeof NUMBER_FIELDS)[number]) {
    return (
      <label key={field.key}>
        {field.label}
        <input
          className="dash-input"
          value={form[field.key]}
          type="number"
          step="any"
          onChange={(event) => setField(field.key, event.target.value)}
          placeholder="Any"
        />
      </label>
    );
  }

  const filters: ScreenFilters = {
    ...buildScreenFilters(form),
    ...(selectedSectors.length > 0 ? { sectors: selectedSectors } : {}),
  };
  const manual = snapshot ? filterSnapshot(snapshot, filters) : null;
  const sectors = [
    ...new Set([
      "Financial Services",
      "Information Technology",
      "Energy",
      "Consumer Goods",
      "Automobile",
      "Healthcare",
      "Metals & Mining",
      "Construction",
      "Telecommunication",
      "Chemicals",
      ...(snapshot?.matches.flatMap((stock) =>
        stock.sector ? [stock.sector] : [],
      ) ?? []),
    ]),
  ].sort();

  // Filters in the URL (item 53): shareable, and the back button
  // restores them. Debounced so typing does not spam history.
  useEffect(() => {
    const params = new URLSearchParams();
    for (const key of FORM_KEYS) {
      const value = form[key].trim();
      if (value !== "") params.set(key, value);
    }
    if (selectedSectors.length > 0)
      params.set("sectors", selectedSectors.join(","));
    const next = params.toString();
    if (next === searchParams.toString()) return;
    const timer = setTimeout(() => {
      router.replace(next ? `${pathname}?${next}` : pathname, {
        scroll: false,
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [form, selectedSectors, pathname, router, searchParams]);

  function applyPreset(preset: { name: string; filters: ScreenFilters }) {
    setForm(filtersToForm(preset.filters));
    setSelectedSectors(preset.filters.sectors ?? []);
    setError("");
  }

  function saveCurrentScreen() {
    const name = saveName.trim();
    if (!name) return;
    const next = [
      ...savedScreens.filter((saved) => saved.name !== name),
      { name, form, sectors: selectedSectors },
    ];
    setSavedScreens(next);
    try {
      localStorage.setItem(SAVED_SCREENS_KEY, JSON.stringify(next));
    } catch {
      // Private mode: the screen still works for this visit.
    }
    setSaveName("");
  }

  function deleteSavedScreen(name: string) {
    const next = savedScreens.filter((saved) => saved.name !== name);
    setSavedScreens(next);
    try {
      localStorage.setItem(SAVED_SCREENS_KEY, JSON.stringify(next));
    } catch {
      // See above.
    }
  }
  const invalid =
    [
      [filters.minPrice, filters.maxPrice],
      [filters.minMarketCapCr, filters.maxMarketCapCr],
      [filters.minRsi, filters.maxRsi],
      [filters.minPe, filters.maxPe],
      [filters.minDividendYield, filters.maxDividendYield],
      [filters.minChange1mo, filters.maxChange1mo],
    ].some(
      ([min, max]) => min !== undefined && max !== undefined && min > max,
    ) ||
    [filters.minRsi, filters.maxRsi].some(
      (value) => value !== undefined && (value < 0 || value > 100),
    ) ||
    [
      filters.minPrice,
      filters.maxPrice,
      filters.minMarketCapCr,
      filters.maxMarketCapCr,
      filters.minPe,
      filters.maxPe,
    ].some((value) => value !== undefined && value < 0) ||
    [filters.minChange1mo, filters.maxChange1mo].some(
      (value) => value !== undefined && (value < -100 || value > 1000),
    ) ||
    (filters.limit !== undefined &&
      (!Number.isInteger(filters.limit) ||
        filters.limit < 1 ||
        filters.limit > 50));
  useEffect(() => {
    if (invalid || !manual) return;
    // `manual` is a fresh object every render, so only store it when the
    // matched symbols actually change — otherwise this would set state
    // on every render.
    const key = manual.matches.map((stock) => stock.symbol).join(",");
    if (key !== lastValidKey.current) {
      lastValidKey.current = key;
      setLastValidManual(manual);
    }
  }, [invalid, manual]);
  function reset() {
    setForm(EMPTY_SCREENER_FORM);
    setSelectedSectors([]);
    setQuery("");
    setScreen(null);
    setAiResponse(null);
    setLastValidManual(null);
    lastValidKey.current = "";
    setError("");
  }

  async function runQuery(queryText: string) {
    const trimmed = queryText.trim();
    if (!trimmed || loading) return;
    setError("");
    setScreen(null);
    setAiResponse(null);
    setLoading(true);
    try {
      const data = await aiRequest<unknown>("/api/ai/screen", {
        query: trimmed,
      });
      if (!isAiChatResponse(data)) {
        throw new Error(
          "The AI service returned an unexpected response. Please try again.",
        );
      }
      setAiResponse(data);
      const screened =
        data.metrics !== null &&
        typeof data.metrics === "object" &&
        "screen" in data.metrics
          ? data.metrics.screen
          : null;
      if (isScreenResponse(screened)) setScreen(screened);
    } catch (caught: unknown) {
      setError(screenErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  const note =
    aiResponse?.metrics !== null &&
    typeof aiResponse?.metrics === "object" &&
    typeof (aiResponse.metrics as Record<string, unknown>).note === "string"
      ? ((aiResponse.metrics as Record<string, unknown>).note as string)
      : null;

  return (
    <section
      id="screener"
      aria-label="Smart stock screener"
      aria-busy={loading}
      className="dash-panel scroll-mt-24"
    >
      <PanelHeading icon="filter" title="Screening rules">
        <div
          className="flex gap-1 rounded-full border border-fv-hairline bg-fv-paper p-1"
          role="group"
          aria-label="Screener mode"
        >
          <button
            type="button"
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              mode === "filters" ? "bg-fv-volt fv-on-volt" : "text-fv-muted"
            }`}
            aria-pressed={mode === "filters"}
            onClick={() => setMode("filters")}
          >
            Filters
          </button>
          <button
            type="button"
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              mode === "nl" ? "bg-fv-volt fv-on-volt" : "text-fv-muted"
            }`}
            aria-pressed={mode === "nl"}
            onClick={() => setMode("nl")}
          >
            Ask in words
          </button>
        </div>
      </PanelHeading>
      <p className="mt-3 text-sm leading-6 text-dash-muted">
        Screen active Indian equities plus the symbols in your portfolio and
        watchlist.
      </p>

      {mode === "filters" ? (
        <div className="mt-4">
          <div>
            <p className="text-xs font-medium text-dash-muted">Presets</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {SCREENER_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  className="rounded-full border border-fv-hairline px-3 py-1.5 text-xs text-fv-muted hover:text-fv-ink"
                  onClick={() => applyPreset(preset)}
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </div>
          {savedScreens.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-dash-muted">
                Saved screens
              </p>
              <ul className="mt-2 space-y-1">
                {savedScreens.map((saved) => (
                  <li
                    key={saved.name}
                    className="flex items-center gap-2 text-sm"
                  >
                    <button
                      type="button"
                      className="desk-link"
                      onClick={() => {
                        setForm(saved.form);
                        setSelectedSectors(saved.sectors);
                      }}
                    >
                      {saved.name}
                    </button>
                    <button
                      type="button"
                      className="dash-small-button"
                      onClick={() => deleteSavedScreen(saved.name)}
                      aria-label={`Delete saved screen ${saved.name}`}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="save-screen-name">
              Name for this screen
            </label>
            <input
              id="save-screen-name"
              className="dash-input"
              maxLength={60}
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="Name this screen"
            />
            <button
              type="button"
              className="dash-small-button"
              onClick={saveCurrentScreen}
              disabled={!saveName.trim()}
            >
              Save screen
            </button>
            <span className="text-xs text-dash-muted">
              Filters also live in the URL — copy the address bar to share this
              screen.
            </span>
          </div>
          <div className="screen-fields mt-4">
            {NUMBER_FIELDS.filter(
              (field) => !advancedFields.has(field.key),
            ).map(numericField)}
            <fieldset>
              <legend className="text-sm">Sectors</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {sectors.map((sector) => {
                  const checked = selectedSectors.includes(sector);
                  return (
                    <label
                      key={sector}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                        checked
                          ? "border-dash-accent text-dash-text"
                          : "border-dash-border text-dash-muted"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() =>
                          setSelectedSectors((current) =>
                            checked
                              ? current.filter((s) => s !== sector)
                              : [...current, sector],
                          )
                        }
                      />
                      {sector}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <label>
              Moving-average trend
              <select
                className="dash-input"
                value={form.trend}
                onChange={(event) => setField("trend", event.target.value)}
              >
                <option value="">Any trend</option>
                {TREND_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <details className="advanced-screen mt-4">
            <summary>Additional rules</summary>
            <div className="screen-fields mt-4">
              {NUMBER_FIELDS.filter((field) =>
                advancedFields.has(field.key),
              ).map(numericField)}
              <label>
                Maximum results
                <input
                  className="dash-input"
                  type="number"
                  min="1"
                  max="50"
                  step="1"
                  placeholder="All"
                  value={form.limit}
                  onChange={(event) => setField("limit", event.target.value)}
                />
              </label>
            </div>
          </details>
          {invalid && (
            <p className="market-negative mt-3" role="alert">
              Check your bounds. RSI ranges from 0 to 100 and result limits from
              1 to 50. Minimums must be at or below maximums.
            </p>
          )}
          <button
            type="button"
            className="dash-small-button mt-4"
            onClick={reset}
            disabled={loading}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void runQuery(query);
          }}
        >
          <label
            htmlFor="screen-query"
            className="text-sm font-medium text-dash-text"
          >
            Describe the stocks you want
          </label>
          <p className="mt-2 text-xs leading-5 text-dash-muted">
            Ask in words isn&apos;t available in the guest demo — it needs your
            real holdings and watchlist. Sign in with Google to screen stocks
            with FinVerse AI. Use Filters mode instead.
          </p>
          <input
            id="screen-query"
            className="dash-input mt-2 w-full"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Overbought stocks"
            maxLength={500}
            autoComplete="off"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {NL_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="rounded-lg border border-dash-border px-3 py-1 text-xs text-dash-muted hover:text-dash-text"
                disabled={loading}
                onClick={() => {
                  setQuery(suggestion);
                  void runQuery(suggestion);
                }}
              >
                {suggestion}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-dash-muted">
            The AI turns your words into exact filters, the screen runs on
            computed figures, and the summary explains the results. If your
            words can&rsquo;t be turned into exact filters, the whole universe
            is shown instead, and it says so.
          </p>
          <button
            type="submit"
            className="dash-small-button mt-3"
            disabled={query.trim().length === 0 || loading}
          >
            {loading ? "Screening…" : "Screen with AI"}
          </button>
        </form>
      )}

      <div className="screen-results" aria-live="polite">
        <h3>Results</h3>
        {loading && mode === "nl" && (
          <p role="status" className="text-sm text-dash-muted">
            Screening stocks…
          </p>
        )}
        {mode === "nl" && error && (
          <p role="alert" className="text-sm text-dash-red">
            {error}
          </p>
        )}
        {mode === "nl" && aiResponse && !loading && (
          <div className="mb-5 space-y-4">
            {note && (
              <p
                role="note"
                className="rounded-lg border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-muted"
              >
                {note}
              </p>
            )}
            {aiResponse.fallback ? (
              <p className="text-sm text-dash-muted">
                {aiResponse.fallbackReason}
              </p>
            ) : (
              <div>
                {aiResponse.answer && (
                  <p className="text-sm leading-6 text-dash-text">
                    {aiResponse.answer}
                  </p>
                )}
                {aiResponse.claims.length > 0 && (
                  <div className="mt-4">
                    <h4 className="text-xs font-medium text-dash-muted">
                      Evidence
                    </h4>
                    <ul className="mt-2 space-y-2">
                      {aiResponse.claims.map((claim, index) => (
                        <li
                          key={`${claim.source.tool}-${index}`}
                          className="rounded-lg border border-dash-border px-3 py-2 text-sm"
                        >
                          <p className="text-dash-text">{claim.text}</p>
                          <p className="mt-1 text-xs text-dash-muted">
                            <span className="font-medium">
                              {claimToolLabel(claim.source.tool)}
                            </span>
                            {" · "}
                            {formatClaimValues(claim.source.values)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            <p className="border-t border-dash-border pt-3 text-xs text-dash-muted">
              {aiResponse.disclaimer}
              {aiResponse.model && (
                <>
                  {" "}
                  · Answered by{" "}
                  <span className="font-mono">{aiResponse.model}</span>
                </>
              )}
            </p>
          </div>
        )}
        {mode === "nl" && screen && !loading && <ScreenTable screen={screen} />}
        {mode === "filters" &&
          !invalid &&
          (manual ? (
            <ScreenTable screen={manual} />
          ) : (
            !snapshotError && (
              <p role="status" className="desk-muted">
                Loading the stock universe…
              </p>
            )
          ))}
        {mode === "filters" && invalid && lastValidManual && (
          <>
            <p role="note" className="text-sm text-dash-muted">
              Showing your previous results. The bounds above are invalid, so
              these are from the last valid filters.
            </p>
            <ScreenTable screen={lastValidManual} />
          </>
        )}
        {mode === "filters" && snapshotError && (
          <p role="alert" className="desk-muted">
            {snapshotError}{" "}
            <button className="desk-link" onClick={onRetry}>
              Retry
            </button>
          </p>
        )}
      </div>
    </section>
  );
}
