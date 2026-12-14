"use client";

import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import { PanelHeading, ProgressBar } from "./ui";
import { Money, formatINR } from "../../../lib/money";
import styles from "./dashboard.module.css";
import { formatMoney, formatPrice } from "../../../lib/market";
import {
  activityRequest,
  activityError,
  ActivityApiError,
} from "./use-activity";
import {
  AI_DISCLAIMER_TEXT,
  AI_FAQ,
  claimToolLabel,
  formatClaimValues,
  formatEvidenceValue,
  isAiChatResponse,
  parseChatStreamEvent,
  type AiChatResponse,
  type AiCitation,
  type AiStatus,
} from "../../../lib/ai";
import { GUEST_COOKIE_NAME } from "../../../lib/guest-client";

/**
 * Ask FinVerse AI: the chat UI for Phase 1's two bounded features —
 * finance insights (Ask mode) and stock explanations (Explain mode).
 *
 * The answer always shows its evidence: every claim cites the tool and
 * values it came from. When the model is unavailable or its answer could
 * not be verified, the backend falls back to raw computed metrics
 * (strategy doc §4.7) and this UI renders those instead — the feature
 * never fails outright.
 */

const SUGGESTIONS = [
  "Why did I overspend on food this month?",
  "How is my budget looking this month?",
  "How are my savings goals progressing?",
  "Where did my money go this month?",
  "How much did I spend on food?",
  "Compare this month with last month.",
  "How much can I save next month?",
];

/** The forwarder allows 120s; the client waits a little longer.
 * Shared by the market dock's stream, which waits the same budget. */
export const AI_TIMEOUT_MS = 150000;

/**
 * POST to an AI route with the long timeout the reasoning model needs.
 * Shared by the screener and stock-news components (Phase 2).
 * Pass a signal to let the caller cancel the wait; the 150s timeout
 * still applies on top of it.
 */
export async function aiRequest<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const timeoutSignal = AbortSignal.timeout(AI_TIMEOUT_MS);
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: signal ? AbortSignal.any([timeoutSignal, signal]) : timeoutSignal,
  });
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ActivityApiError(
      "The server returned an invalid response. Please try again.",
      response.status,
    );
  }
  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      typeof (data as { message?: unknown }).message === "string"
        ? (data as { message: string }).message
        : "Unable to reach FinVerse AI. Please try again.";
    throw new ActivityApiError(message, response.status);
  }
  return data as T;
}

/** Shared by the readiness card (Phase 4), which explains through the same AI routes. */
export function aiErrorMessage(error: unknown): string {
  if (error instanceof ActivityApiError && error.status === 429) {
    return "You are asking too quickly. Please wait a moment and try again.";
  }
  if (error instanceof Error && error.name === "AbortError") {
    return "The request was cancelled.";
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return "FinVerse AI took too long to answer. Please try again.";
  }
  return activityError(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function signedMoney(value: number, currency: string | null = "INR"): string {
  return `${value < 0 ? "−" : value > 0 ? "+" : ""}${formatMoney(Math.abs(value), currency)}`;
}

function BudgetFallback({ data }: { data: Record<string, unknown> }) {
  if (data.available === false) {
    return <p className="text-sm text-fv-muted">No budget set up yet.</p>;
  }
  const categories = Array.isArray(data.categories)
    ? data.categories.filter(isRecord)
    : [];
  if (categories.length === 0) {
    return <p className="text-sm text-fv-muted">No budget categories yet.</p>;
  }
  const totalSpent = asNumber(data.totalSpent);
  const totalBudgeted = asNumber(data.totalBudgeted);
  return (
    <div>
      <ul className="space-y-2">
        {categories.map((category) => {
          const name = asString(category.name) ?? "Category";
          const budgeted = asNumber(category.budgeted);
          const spent = asNumber(category.spent);
          const remaining = asNumber(category.remaining);
          const overBudget = category.overBudget === true;
          return (
            <li
              key={name}
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm"
            >
              <span className="text-fv-ink">{name}</span>
              <span className="text-fv-muted">
                {spent !== null ? <Money value={spent} /> : "–"} spent
                {budgeted !== null ? ` of ${formatINR(budgeted)}` : ""}
                {remaining !== null && (
                  <span className={overBudget ? "text-fv-loss" : ""}>
                    {" "}
                    · {overBudget ? "over by " : ""}
                    {<Money value={Math.abs(remaining)} />}{" "}
                    {overBudget ? "" : "left"}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {totalSpent !== null && totalBudgeted !== null && (
        <p className="mt-3 border-t border-fv-hairline pt-2 text-sm font-medium text-fv-ink">
          {<Money value={totalSpent} />} spent of{" "}
          {<Money value={totalBudgeted} />} budgeted
        </p>
      )}
    </div>
  );
}

function GoalsFallback({ data }: { data: Record<string, unknown> }) {
  const goals = Array.isArray(data.goals) ? data.goals.filter(isRecord) : [];
  if (goals.length === 0) {
    return <p className="text-sm text-fv-muted">No savings goals yet.</p>;
  }
  return (
    <ul className="space-y-3">
      {goals.map((goal) => {
        const name = asString(goal.name) ?? "Goal";
        const saved = asNumber(goal.saved);
        const target = asNumber(goal.target);
        const progress = asNumber(goal.progressPercent);
        const targetDate = asString(goal.targetDate);
        return (
          <li key={name}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="text-fv-ink">{name}</span>
              <span className="text-fv-muted">
                {saved !== null ? <Money value={saved} /> : "–"} saved
                {target !== null ? ` of ${formatINR(target)}` : ""}
                {targetDate ? ` · by ${targetDate}` : ""}
              </span>
            </div>
            {progress !== null && (
              <ProgressBar
                value={progress}
                label={`${name} progress`}
                tone="accent"
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function PortfolioFallback({ data }: { data: Record<string, unknown> }) {
  const holdings = Array.isArray(data.holdings)
    ? data.holdings.filter(isRecord)
    : [];
  if (holdings.length === 0) {
    return <p className="text-sm text-fv-muted">No holdings yet.</p>;
  }
  // Per-currency totals, like the portfolio hero: the summed `totals`
  // mix currencies and must never render as one ₹ figure. The backend
  // serves `totalsByCurrency` alongside `totals`; when it is absent,
  // group the priced holdings themselves by currency instead.
  const servedGroups = Array.isArray(data.totalsByCurrency)
    ? data.totalsByCurrency.filter(isRecord)
    : [];
  const groups: {
    currency: string | null;
    totalValue: number;
    totalGainLoss: number;
    totalGainLossPercent: number;
  }[] =
    servedGroups.length > 0
      ? servedGroups.map((group) => ({
          currency: asString(group.currency),
          totalValue: asNumber(group.totalValue) ?? 0,
          totalGainLoss: asNumber(group.totalGainLoss) ?? 0,
          totalGainLossPercent: asNumber(group.totalGainLossPercent) ?? 0,
        }))
      : (() => {
          const byCurrency = new Map<
            string | null,
            { totalValue: number; totalGainLoss: number; totalInvested: number }
          >();
          for (const holding of holdings) {
            const currentValue = asNumber(holding.currentValue);
            if (currentValue === null) continue;
            const currency = asString(holding.currency);
            const entry = byCurrency.get(currency) ?? {
              totalValue: 0,
              totalGainLoss: 0,
              totalInvested: 0,
            };
            entry.totalValue += currentValue;
            entry.totalGainLoss += asNumber(holding.gainLoss) ?? 0;
            entry.totalInvested += asNumber(holding.investedValue) ?? 0;
            byCurrency.set(currency, entry);
          }
          return [...byCurrency.entries()].map(([currency, entry]) => ({
            currency,
            totalValue: entry.totalValue,
            totalGainLoss: entry.totalGainLoss,
            totalGainLossPercent:
              entry.totalInvested === 0
                ? 0
                : (entry.totalGainLoss / entry.totalInvested) * 100,
          }));
        })();
  return (
    <div>
      <ul className="space-y-2">
        {holdings.map((holding) => {
          const symbol = asString(holding.symbol) ?? "Holding";
          const currentValue = asNumber(holding.currentValue);
          const gainLoss = asNumber(holding.gainLoss);
          // Each holding renders in its own currency, never ₹ by
          // default — a USD holding is not rupees.
          const currency = asString(holding.currency);
          return (
            <li
              key={symbol}
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm"
            >
              <span className="text-fv-ink">{symbol}</span>
              <span className="text-fv-muted">
                {currentValue !== null
                  ? formatMoney(currentValue, currency)
                  : "price unavailable"}
                {gainLoss !== null && (
                  <span
                    className={gainLoss < 0 ? "text-fv-loss" : "text-fv-gain"}
                  >
                    {" "}
                    · {signedMoney(gainLoss, currency)}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {groups.length > 0 && (
        <p className="mt-3 border-t border-fv-hairline pt-2 text-sm font-medium text-fv-ink">
          {groups.map((group) => (
            <span key={group.currency ?? "unknown"} className="block">
              Total value {formatMoney(group.totalValue, group.currency)}
              {" · "}
              {signedMoney(group.totalGainLoss, group.currency)}
              {` (${group.totalGainLossPercent.toFixed(1)}%)`}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

const FUNDAMENTAL_FIELDS: Array<{ key: string; label: string }> = [
  { key: "sector", label: "Sector" },
  { key: "marketCap", label: "Market cap" },
  { key: "peRatio", label: "P/E ratio" },
  { key: "dividendYield", label: "Dividend yield" },
  { key: "fiftyTwoWeekHigh", label: "52-week high" },
  { key: "fiftyTwoWeekLow", label: "52-week low" },
];

function FundamentalsFallback({ data }: { data: Record<string, unknown> }) {
  const quote = isRecord(data.quote) ? data.quote : null;
  const fundamentals = isRecord(data.fundamentals) ? data.fundamentals : null;
  const technicals = isRecord(data.technicals) ? data.technicals : null;
  const price = quote ? asNumber(quote.price) : null;
  const changePercent = quote ? asNumber(quote.changePercent) : null;
  const previousClose = quote ? asNumber(quote.previousClose) : null;
  const name = quote ? asString(quote.name) : null;
  const technicalRows: Array<{ label: string; value: string }> = [];
  if (technicals) {
    const rsi = asNumber(technicals.rsi14);
    const sma20 = asNumber(technicals.sma20);
    const sma50 = asNumber(technicals.sma50);
    const change1mo = asNumber(technicals.change1moPercent);
    const change3mo = asNumber(technicals.change3moPercent);
    const macd = isRecord(technicals.macd) ? technicals.macd : null;
    if (rsi !== null)
      technicalRows.push({ label: "RSI (14)", value: String(rsi) });
    if (sma20 !== null)
      technicalRows.push({
        label: "20-day average",
        value: formatPrice(sma20),
      });
    if (sma50 !== null)
      technicalRows.push({
        label: "50-day average",
        value: formatPrice(sma50),
      });
    if (macd) {
      const histogram = asNumber(macd.histogram);
      if (histogram !== null)
        technicalRows.push({
          label: "MACD histogram",
          value: histogram.toFixed(2),
        });
    }
    if (change1mo !== null)
      technicalRows.push({
        label: "1-month change",
        value: `${change1mo.toFixed(1)}%`,
      });
    if (change3mo !== null)
      technicalRows.push({
        label: "3-month change",
        value: `${change3mo.toFixed(1)}%`,
      });
  }
  const note = technicals ? asString(technicals.note) : null;
  return (
    <div>
      <p className="text-sm text-fv-ink">
        {name ? `${name}: ` : ""}
        {price !== null ? formatPrice(price) : "price unavailable"}
        {changePercent !== null && (
          <span className={changePercent < 0 ? "text-fv-loss" : "text-fv-gain"}>
            {" "}
            · {changePercent > 0 ? "+" : ""}
            {changePercent.toFixed(2)}%
          </span>
        )}
        {previousClose !== null && (
          <span className="text-fv-muted">
            {" "}
            · previous close {formatPrice(previousClose)}
          </span>
        )}
      </p>
      {fundamentals && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
          {FUNDAMENTAL_FIELDS.map(({ key, label }) => {
            const value = fundamentals[key];
            if (value === null || value === undefined) return null;
            return (
              <div key={key} className="text-sm">
                <dt className="text-fv-muted">{label}</dt>
                <dd className="text-fv-ink">
                  {formatEvidenceValue(key, value)}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {technicalRows.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
          {technicalRows.map(({ label, value }) => (
            <div key={label} className="text-sm">
              <dt className="text-fv-muted">{label}</dt>
              <dd className="text-fv-ink">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {note && <p className="mt-3 text-sm text-fv-muted">{note}</p>}
    </div>
  );
}

/** The raw computed metrics, shown when the narrative is unavailable. */
function FallbackMetrics({ metrics }: { metrics: Record<string, unknown> }) {
  const budget = isRecord(metrics.getBudgetStatus)
    ? metrics.getBudgetStatus
    : null;
  const goals = isRecord(metrics.getGoalProgress)
    ? metrics.getGoalProgress
    : null;
  const portfolio = isRecord(metrics.getPortfolioSummary)
    ? metrics.getPortfolioSummary
    : null;
  const fundamentals = isRecord(metrics.fundamentals)
    ? metrics.fundamentals
    : null;
  const symbol = asString(metrics.symbol);
  return (
    <div className="space-y-5">
      {budget && (
        <section aria-label="Budget">
          <h4 className="mb-2 text-sm font-medium text-fv-ink">Your budget</h4>
          <BudgetFallback data={budget} />
        </section>
      )}
      {goals && (
        <section aria-label="Savings goals">
          <h4 className="mb-2 text-sm font-medium text-fv-ink">
            Your savings goals
          </h4>
          <GoalsFallback data={goals} />
        </section>
      )}
      {portfolio && (
        <section aria-label="Portfolio">
          <h4 className="mb-2 text-sm font-medium text-fv-ink">
            Your portfolio
          </h4>
          <PortfolioFallback data={portfolio} />
        </section>
      )}
      {fundamentals && (
        <section
          aria-label={symbol ? `Figures for ${symbol}` : "Stock figures"}
        >
          <h4 className="mb-2 text-sm font-medium text-fv-ink">
            {symbol ?? "Stock"} (computed figures)
          </h4>
          <FundamentalsFallback data={fundamentals} />
        </section>
      )}
    </div>
  );
}

/**
 * Phase 3: how this answer was verified. Verified answers show their
 * check count; template answers say plainly that the AI's text did not
 * pass verification and the summary below was built from the verified
 * numbers instead. Refusals and raw-metrics fallbacks need no note.
 */
export function VerificationNote({
  verification,
}: {
  verification: AiChatResponse["verification"];
}) {
  if (verification.status === "verified") {
    return (
      <p className="mt-2 text-xs text-fv-gain">
        Verified against your data ({verification.checksPassed}{" "}
        {verification.checksPassed === 1 ? "check" : "checks"} passed)
      </p>
    );
  }
  if (verification.status === "template") {
    return (
      <p
        role="note"
        className="mt-2 rounded-lg border border-fv-hairline bg-fv-canvas px-3 py-2 text-xs text-fv-muted"
      >
        The AI&rsquo;s explanation didn&rsquo;t pass verification, so this
        summary was generated from your verified numbers instead.
      </p>
    );
  }
  return null;
}

export function ReasoningIndicator() {
  return (
    <p role="status" className="text-sm text-fv-muted">
      FinVerse AI is checking your numbers…
    </p>
  );
}

/** One question/answer turn in the chat history. `streaming` holds the
 * answer text while it streams in, before the verified response lands. */
type ChatTurn = {
  id: number;
  prompt: string;
  response: AiChatResponse | null;
  error: string;
  cancelled: boolean;
  streaming?: string;
};

/** The guest cookie, read client-side as a fallback — the panel
 * prefers the server-known `guest` prop, exactly like the market
 * dock (Phase 6). */
function hasGuestCookie(): boolean {
  try {
    return document.cookie
      .split(";")
      .some((part) => part.trim().startsWith(`${GUEST_COOKIE_NAME}=`));
  } catch {
    return false;
  }
}

function isVerificationState(
  value: unknown,
): value is AiChatResponse["verification"] {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    (record.status === "verified" ||
      record.status === "template" ||
      record.status === "refused" ||
      record.status === "unavailable") &&
    typeof record.checksPassed === "number" &&
    typeof record.checksFailed === "number"
  );
}

/**
 * One answer: the narrative (or the raw computed metrics when the
 * narrative is unavailable), its evidence, its sources, and the
 * disclaimer. Phase 5: sources are a first-class list with a verified
 * flag per citation — an answer with no sources says so instead of
 * looking verified.
 */
export function ResponseContent({ response }: { response: AiChatResponse }) {
  return (
    <div className="space-y-4">
      {response.fallback ? (
        <div>
          <p className="text-sm text-fv-muted">{response.fallbackReason}</p>
          {response.metrics && (
            <div className="mt-4">
              <FallbackMetrics metrics={response.metrics} />
            </div>
          )}
        </div>
      ) : (
        <div>
          {response.refused && (
            <p className="text-sm font-medium text-fv-ink">
              FinVerse AI can&rsquo;t answer that one.
            </p>
          )}
          {response.answer && (
            <p className="mt-1 text-sm leading-6 text-fv-ink">
              {response.answer}
            </p>
          )}
          <VerificationNote verification={response.verification} />
          {response.claims.length > 0 && (
            <div className="mt-4">
              <h4 className="text-xs font-medium text-fv-muted">Evidence</h4>
              <ul className="mt-2 space-y-2">
                {response.claims.map((claim, index) => (
                  <li
                    key={`${claim.source.tool}-${index}`}
                    className="rounded-lg border border-fv-hairline px-3 py-2 text-sm"
                  >
                    <p className="text-fv-ink">{claim.text}</p>
                    <p className="mt-1 text-xs text-fv-muted">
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
          {response.citations && response.citations.length > 0 && (
            <div className="mt-4">
              <h4 className="text-xs font-medium text-fv-muted">Sources</h4>
              <ul className="mt-2 space-y-2">
                {response.citations.map((citation, index) => (
                  <li
                    key={`${citation.label}-${index}`}
                    className="rounded-lg border border-fv-hairline px-3 py-2 text-sm"
                  >
                    <p className="text-fv-ink">
                      <span className="mr-2 inline-block rounded-full border border-fv-hairline px-2 py-0.5 text-xs font-medium">
                        {citation.label}
                      </span>
                      {citation.text}
                    </p>
                    <p className="mt-1 text-xs text-fv-muted">
                      {formatClaimValues(citation.values)}
                    </p>
                    {citation.verified ? (
                      <p className="mt-1 text-xs text-fv-gain">
                        ✓ Verified against the source
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-fv-loss">
                        Unverified — check before acting
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!response.fallback &&
            (!response.citations || response.citations.length === 0) && (
              <p className="mt-2 text-xs text-fv-loss">
                Unverified — check before acting
              </p>
            )}
        </div>
      )}
      <p className="border-t border-fv-hairline pt-3 text-xs text-fv-muted">
        {response.disclaimer}
        {response.model && (
          <>
            {" "}
            · Answered by <span className="font-mono">{response.model}</span>
          </>
        )}
      </p>
    </div>
  );
}

/**
 * Phase 5 — the FAQ-accordion fallback. Common questions answered
 * from the product's own deterministic data (lib/ai.ts AI_FAQ), never
 * a fake AI answer. Shown when the AI cannot answer: guest demo,
 * unconfigured model, or after a fallback response.
 */
export function AiFaq() {
  return (
    <section
      aria-label="Common questions"
      className="mt-5 border-t border-fv-hairline pt-4"
    >
      <h3 className="text-sm font-semibold text-fv-ink">Common questions</h3>
      <p className="mt-1 text-xs text-fv-muted">
        Answered from FinVerse&rsquo;s own data — no AI needed.
      </p>
      <div className="mt-3 space-y-2">
        {AI_FAQ.map((item) => (
          <details
            key={item.question}
            className="rounded-xl border border-fv-hairline px-3 py-2"
          >
            <summary className="cursor-pointer text-sm font-medium text-fv-ink">
              {item.question}
            </summary>
            <p className="mt-2 text-sm leading-6 text-fv-muted">
              {item.answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

export type AiChatHandle = { prepareQuestion: (question: string) => void };

/**
 * Phase 5 — the volt panel's chat (plan §5, §06 ASK FINVERSE). One
 * input, suggestion chips that ask on click, a forest "Ask" pill, and
 * answers that stream in via the SSE route with sources + the "not
 * advice" line on every answer. Guest demo: the chat is disabled with
 * the honest banner (the demo cannot call FinVerse AI) and the FAQ
 * accordion answers from the product's own data instead.
 */
export default function AiChat({
  ref,
  suggestions,
  guest,
  prefill,
}: {
  ref?: Ref<AiChatHandle>;
  /** Contextual chips from the dashboard's real data; the static list
   * below is the fallback when the caller passes none. */
  suggestions?: string[];
  /** Guest mode. The dashboard passes the server-known session fact —
   * the guest cookie is httpOnly, so the client cannot read it. When
   * omitted, the cookie is read after mount as a best-effort fallback
   * (it can only see a non-httpOnly cookie, so a real guest session
   * must come through this prop). */
  guest?: boolean;
  /**
   * Fix 7 — the global sidebar's context-carrying question (the
   * dock's prefill, e.g. a stock's price + the question about it).
   * Applied to the input when it arrives — never auto-sent, and
   * never over text the user already typed.
   */
  prefill?: string;
} = {}) {
  const [mode, setMode] = useState<"ask" | "explain">("ask");
  const [message, setMessage] = useState("");
  const [symbol, setSymbol] = useState("");
  const [question, setQuestion] = useState("");
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [abortController, setAbortController] =
    useState<AbortController | null>(null);
  const [guestDetected, setGuestDetected] = useState(false);
  const streamSourceRef = useRef<EventSource | null>(null);
  const nextTurnId = useRef(0);
  const questionInputRef = useRef<HTMLTextAreaElement | null>(null);
  const chipSuggestions = suggestions ?? SUGGESTIONS;
  const isGuest = guest ?? guestDetected;

  useEffect(() => {
    if (guest !== undefined) return;
    // The cookie is read after paint (deferred via rAF — never a
    // synchronous setState in the effect body, per the rail's pattern)
    // so the server render stays honest and hydration agrees.
    const raf = requestAnimationFrame(() => setGuestDetected(hasGuestCookie()));
    return () => cancelAnimationFrame(raf);
  }, [guest]);

  // Fix 7 — the sidebar's prefill: the dock's rule, in the chat's own
  // state — only an untouched input is pre-filled, never a question
  // the user already typed. Deferred via rAF, like the cookie read
  // above, so the effect body never sets state synchronously. A new
  // prefill (navigating to another page) applies the same way, as
  // long as the input is still empty.
  const appliedPrefillRef = useRef<string | null>(null);
  useEffect(() => {
    if (!prefill || appliedPrefillRef.current === prefill) return;
    appliedPrefillRef.current = prefill;
    const raf = requestAnimationFrame(() => {
      setMessage((current) => (current === "" ? prefill : current));
    });
    return () => cancelAnimationFrame(raf);
  }, [prefill]);
  useImperativeHandle(
    ref,
    () => ({
      prepareQuestion(questionText) {
        setMode("ask");
        setMessage(questionText);
        requestAnimationFrame(() => questionInputRef.current?.focus());
      },
    }),
    [],
  );

  useEffect(() => {
    let active = true;
    activityRequest<AiStatus>("/api/ai/status")
      .then((data) => {
        if (active) {
          setStatus(data);
          setStatusError(false);
        }
      })
      .catch(() => {
        // A failed check is its own state: the chat still works (the
        // backend falls back to raw metrics), but the user is told the
        // setup could not be checked instead of hearing nothing.
        if (active) setStatusError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  function cancel() {
    streamSourceRef.current?.close();
    streamSourceRef.current = null;
    abortController?.abort();
  }

  function finishTurn(
    turnId: number,
    patch: Partial<
      Pick<ChatTurn, "response" | "error" | "cancelled" | "streaming">
    >,
  ) {
    setTurns((previous) =>
      previous.map((turn) =>
        turn.id === turnId ? { ...turn, ...patch } : turn,
      ),
    );
  }

  /**
   * The streamed answer as a full chat response. The SSE `done` event
   * carries citations, fallback state, verification, metrics and model
   * — but no disclaimer or claims, so those stay empty and the
   * disclaimer is the shared client copy (lib/ai.ts), verbatim the
   * backend's. A stream that dies mid-answer keeps the text it
   * already delivered rather than dropping it. A fallback stream
   * carries no chunks, so the answer is the fallback reason and the
   * metrics render as the computed figures, labelled as fallback.
   */
  function streamResponse(
    text: string,
    payload: {
      citations?: AiCitation[];
      fallback?: boolean;
      fallbackReason?: string | null;
      verification?: unknown;
      metrics?: Record<string, unknown> | null;
      model?: string | null;
    },
  ): AiChatResponse {
    return {
      answer: text || payload.fallbackReason || "No answer was produced.",
      claims: [],
      refused: false,
      refusalReason: null,
      fallback: payload.fallback ?? false,
      fallbackReason: payload.fallbackReason ?? null,
      metrics: payload.metrics ?? null,
      model: payload.model ?? null,
      toolsUsed: [],
      disclaimer: AI_DISCLAIMER_TEXT,
      verification: isVerificationState(payload.verification)
        ? payload.verification
        : { status: "unavailable", checksPassed: 0, checksFailed: 0 },
      citations: payload.citations ?? [],
    };
  }

  /**
   * True SSE streaming (item 19): the backend streams the model's
   * tokens and emits each verified chunk as it is released, so the
   * answer grows live in the turn. The first chunk only arrives after
   * the answer passes the guardrail, so the wait uses the same 150s
   * budget as POST — the old 10s timer would have killed every real
   * stream and fallen back to POST. Resolves false when the stream
   * never delivered — the caller then falls back to POST, which
   * returns the full response (claims, metrics, model).
   */
  function streamAsk(question: string, turnId: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof EventSource === "undefined") {
        resolve(false);
        return;
      }
      const source = new EventSource(
        `/api/ai/chat/stream?q=${encodeURIComponent(question)}`,
      );
      streamSourceRef.current = source;
      let text = "";
      let done = false;
      let sawChunk = false;
      const timer = window.setTimeout(() => {
        source.close();
        streamSourceRef.current = null;
        resolve(false);
      }, AI_TIMEOUT_MS);
      source.onmessage = (event) => {
        const parsed = parseChatStreamEvent(event.data);
        if (!parsed) {
          // Malformed event — the timeout falls back to POST.
          return;
        }
        if (parsed.type === "chunk") {
          sawChunk = true;
          text += parsed.text;
          finishTurn(turnId, { streaming: text });
        }
        if (parsed.type === "done") {
          done = true;
          window.clearTimeout(timer);
          source.close();
          streamSourceRef.current = null;
          finishTurn(turnId, {
            response: streamResponse(text, parsed),
            streaming: undefined,
          });
          resolve(true);
        }
        if (parsed.type === "error") {
          window.clearTimeout(timer);
          source.close();
          streamSourceRef.current = null;
          resolve(false);
        }
      };
      source.onerror = () => {
        window.clearTimeout(timer);
        source.close();
        streamSourceRef.current = null;
        if (done) resolve(true);
        else if (sawChunk) {
          finishTurn(turnId, {
            response: streamResponse(text, {}),
            streaming: undefined,
          });
          resolve(true);
        } else {
          resolve(false);
        }
      };
    });
  }

  async function ask(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || loading || isGuest) return;
    const turnId = nextTurnId.current;
    nextTurnId.current += 1;
    setTurns((previous) => [
      ...previous,
      {
        id: turnId,
        prompt: trimmed,
        response: null,
        error: "",
        cancelled: false,
      },
    ]);
    setMessage("");
    setLoading(true);
    // Streaming first; any stream failure falls back to the plain
    // POST, and a failed POST shows the error on the turn.
    if (await streamAsk(trimmed, turnId)) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setAbortController(controller);
    try {
      const data = await aiRequest<unknown>(
        "/api/ai/chat",
        { message: trimmed },
        controller.signal,
      );
      if (!isAiChatResponse(data)) {
        throw new Error(
          "The AI service returned an unexpected response. Please try again.",
        );
      }
      finishTurn(turnId, { response: data, streaming: undefined });
    } catch (caught: unknown) {
      if (controller.signal.aborted) {
        finishTurn(turnId, { cancelled: true });
      } else {
        finishTurn(turnId, { error: aiErrorMessage(caught) });
      }
    } finally {
      setLoading(false);
      setAbortController(null);
    }
  }

  async function explain(symbolText: string, questionText: string) {
    const trimmedSymbol = symbolText.trim();
    if (!trimmedSymbol || loading || isGuest) return;
    const controller = new AbortController();
    const turnId = nextTurnId.current;
    nextTurnId.current += 1;
    const prompt = questionText.trim()
      ? `Explain ${trimmedSymbol.toUpperCase()}: ${questionText.trim()}`
      : `Explain ${trimmedSymbol.toUpperCase()}`;
    setTurns((previous) => [
      ...previous,
      {
        id: turnId,
        prompt,
        response: null,
        error: "",
        cancelled: false,
      },
    ]);
    setQuestion("");
    setAbortController(controller);
    setLoading(true);
    try {
      const data = await aiRequest<unknown>(
        "/api/ai/explain-stock",
        {
          symbol: trimmedSymbol,
          question: questionText.trim() || undefined,
        },
        controller.signal,
      );
      if (!isAiChatResponse(data)) {
        throw new Error(
          "The AI service returned an unexpected response. Please try again.",
        );
      }
      finishTurn(turnId, { response: data });
    } catch (caught: unknown) {
      if (controller.signal.aborted) {
        finishTurn(turnId, { cancelled: true });
      } else {
        finishTurn(turnId, { error: aiErrorMessage(caught) });
      }
    } finally {
      setLoading(false);
      setAbortController(null);
    }
  }

  const canAsk = message.trim().length > 0 && !loading && !isGuest;
  const canExplain = symbol.trim().length > 0 && !loading && !isGuest;
  // The FAQ accordion is the fallback whenever the AI cannot answer:
  // guest demo, a model that is not ready (no key, $0 balance, or a
  // balance that could not be verified — see AiStatus.ready), a failed
  // status check, or any turn that came back as raw computed metrics.
  const showFaq =
    isGuest ||
    statusError ||
    (status !== null && !status.ready) ||
    turns.some((turn) => turn.response?.fallback);
  const streamingActive = turns.some((turn) => turn.streaming !== undefined);

  return (
    <section
      className="overflow-hidden rounded-[22px] border border-fv-hairline bg-fv-paper"
      aria-label="Ask FinVerse AI"
      aria-busy={loading}
    >
      <div className="p-5">
        <PanelHeading icon="bulb" title="Ask FinVerse AI">
          <div className={styles.seg} role="group" aria-label="AI mode">
            <button
              type="button"
              aria-pressed={mode === "ask"}
              onClick={() => setMode("ask")}
            >
              Ask about money
            </button>
            <button
              type="button"
              aria-pressed={mode === "explain"}
              onClick={() => setMode("explain")}
            >
              Explain a stock
            </button>
          </div>
        </PanelHeading>

        {isGuest && (
          <p
            role="note"
            className="mt-4 rounded-xl border border-fv-hairline bg-fv-canvas px-3 py-2 text-sm text-fv-muted"
          >
            Guest demo: AI chat is disabled — the demo can&rsquo;t call FinVerse
            AI. Create an account or sign in to ask about your real money.
          </p>
        )}

        {statusError && (
          <p
            role="note"
            className="mt-4 rounded-lg border border-fv-hairline bg-fv-canvas px-3 py-2 text-sm text-fv-muted"
          >
            Couldn&rsquo;t check whether AI is set up. The status check itself
            failed. Answers may still show your numbers without the narrative;
            try asking and see.
          </p>
        )}

        {status !== null && !status.ready && (
          <p
            role="note"
            className="mt-4 rounded-lg border border-fv-hairline bg-fv-canvas px-3 py-2 text-sm text-fv-muted"
          >
            {status.reason ??
              "Budget, spending and savings questions can use your recorded figures. Longer AI explanations are unavailable right now."}
          </p>
        )}

        {mode === "ask" ? (
          <form
            className="mt-4"
            onSubmit={(event) => {
              event.preventDefault();
              void ask(message);
            }}
          >
            <label
              htmlFor="ai-question"
              className="text-sm font-medium text-fv-ink"
            >
              What would you like to understand?
            </label>
            <textarea
              id="ai-question"
              ref={questionInputRef}
              className="fv-input mt-2 min-h-20 w-full resize-y"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Why did I overspend on food this month?"
              maxLength={2000}
              rows={2}
              disabled={isGuest}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {chipSuggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="rounded-full border border-fv-hairline px-3 py-1.5 text-xs font-medium text-fv-ink transition-colors hover:border-transparent hover:bg-fv-volt hover:text-[#122d28]"
                  disabled={loading || isGuest}
                  onClick={() => void ask(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="fv-on-volt mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-fv-volt px-5 py-2.5 text-xs font-bold transition-colors hover:brightness-95"
              disabled={!canAsk}
            >
              {loading ? "Asking…" : "Ask"}
            </button>
          </form>
        ) : (
          <form
            className="mt-4"
            onSubmit={(event) => {
              event.preventDefault();
              void explain(symbol, question);
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ai-symbol"
                  className="text-sm font-medium text-fv-ink"
                >
                  Stock symbol
                </label>
                <input
                  id="ai-symbol"
                  className="fv-input mt-2 w-full uppercase"
                  value={symbol}
                  onChange={(event) => setSymbol(event.target.value)}
                  placeholder="RELIANCE"
                  maxLength={20}
                  autoComplete="off"
                  disabled={isGuest}
                />
              </div>
              <div>
                <label
                  htmlFor="ai-stock-question"
                  className="text-sm font-medium text-fv-ink"
                >
                  Your question (optional)
                </label>
                <input
                  id="ai-stock-question"
                  className="fv-input mt-2 w-full"
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder="Why is it down this month?"
                  maxLength={500}
                  disabled={isGuest}
                />
              </div>
            </div>
            <p className="mt-2 text-xs text-fv-muted">
              NSE stocks work without a suffix (RELIANCE). Explanations come
              from computed figures only, never predictions or buy/sell advice.
            </p>
            <button
              type="submit"
              className="fv-on-volt mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-fv-volt px-5 py-2.5 text-xs font-bold transition-colors hover:brightness-95"
              disabled={!canExplain}
            >
              {loading ? "Explaining…" : "Explain this stock"}
            </button>
          </form>
        )}

        <div className="mt-5" aria-live="polite">
          {turns.length === 0 && !loading && !isGuest && (
            <p className="text-sm text-fv-muted">
              No questions yet. Ask about your spending, or explain a stock
              above.
            </p>
          )}
          {turns.length > 0 && (
            <div
              aria-label="Chat history"
              className="max-h-96 space-y-5 overflow-y-auto pr-1"
            >
              {turns.map((turn) => (
                <article
                  key={turn.id}
                  className="space-y-2 border-t border-fv-hairline pt-4 first:border-t-0 first:pt-0"
                >
                  <p>
                    <span className="fv-on-volt inline-block rounded-2xl rounded-bl-md bg-fv-volt/60 px-3 py-2 text-sm font-medium">
                      {turn.prompt}
                    </span>
                  </p>
                  {turn.cancelled && (
                    <p className="text-sm text-fv-muted">Request cancelled.</p>
                  )}
                  {turn.error && (
                    <p role="alert" className="text-sm text-fv-loss">
                      {turn.error}
                    </p>
                  )}
                  {turn.streaming !== undefined && !turn.response && (
                    <p className="mt-1 text-sm leading-6 text-fv-ink">
                      {turn.streaming}
                      <span
                        aria-hidden="true"
                        className="ml-1 inline-block h-4 w-[2px] animate-pulse bg-fv-ink align-middle"
                      />
                    </p>
                  )}
                  {turn.response && (
                    <ResponseContent response={turn.response} />
                  )}
                </article>
              ))}
            </div>
          )}
          {loading && !streamingActive && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <ReasoningIndicator />
              <button
                type="button"
                className="dash-small-button"
                onClick={cancel}
              >
                Cancel
              </button>
            </div>
          )}
          {loading && streamingActive && (
            <div className="mt-4">
              <button
                type="button"
                className="dash-small-button"
                onClick={cancel}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
        {showFaq && <AiFaq />}
      </div>
    </section>
  );
}
