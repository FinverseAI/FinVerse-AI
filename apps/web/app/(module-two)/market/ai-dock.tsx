"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  aiErrorMessage,
  aiRequest,
  AI_TIMEOUT_MS,
} from "../../(module-one)/dashboard/ai-chat";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";
import { notifyChanged } from "../../../lib/activity-sync";
import { idempotencyHeaders, useSubmitKey } from "../../../lib/idempotency.ts";
import {
  AI_DISCLAIMER_TEXT,
  claimToolLabel,
  formatClaimValues,
  isAiChatResponse,
  isExpenseExtraction,
  parseChatStreamEvent,
  suggestedQuestions,
  type AiChatResponse,
  type AiCitation,
  type ExpenseExtraction,
} from "../../../lib/ai";
import {
  extractionToTransaction,
  getSpeechRecognitionConstructor,
  speechRecognitionSupported,
  startListening,
} from "../../../lib/expense-entry";
import { todayIst } from "../../../lib/market";
import { GUEST_COOKIE_NAME } from "../../../lib/guest-client";

const HISTORY_KEY = "finverse-ai-history-v1";

type ChatMessage = {
  role: "user" | "ai";
  text: string;
  citations?: AiCitation[];
  claims?: { text: string; tool: string; values: Record<string, unknown> }[];
  fallback?: boolean;
  fallbackReason?: string | null;
  metrics?: Record<string, unknown> | null;
  verificationStatus?: string;
  /** The "not advice" line for this answer (server copy on POST,
   * shared client copy on the stream, which carries none). */
  disclaimer?: string;
  error?: string;
};

/** The stock page's context, dispatched as `finverse:ask-context`. */
type StockContext = { line: string; prefill: string };

function loadHistory(): ChatMessage[] {
  try {
    const raw = sessionStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatMessage[]) : [];
  } catch {
    return [];
  }
}

/** The guest cookie, read client-side as a fallback — the dock
 * prefers the server-known `guest` prop (see AskFinverseDock). */
function hasGuestCookie(): boolean {
  try {
    return document.cookie
      .split(";")
      .some((part) => part.trim().startsWith(`${GUEST_COOKIE_NAME}=`));
  } catch {
    return false;
  }
}

/**
 * Persistent Ask FinVerse dock (items 67–72): a floating button and
 * slide-over panel on every market page, with conversation history
 * across pages (session storage), verified-number citation chips in
 * every answer, contextual suggested questions, structured
 * explain-my-score / explain-this-stock answers, streaming with retry
 * and a numbers-only fallback when the LLM is down — and a plain-words
 * expense entry flow with review-before-save.
 *
 * Phase 6: the guest banner reads the server-known `guest` prop —
 * the guest cookie is httpOnly, so the client cannot read it, and the
 * old cookie check was blind for real guests (the banner never
 * showed, though the server still served canned replies). The
 * market pages plumb the flag from getGuestSession(), the way Phase 5
 * did for the dashboard Ask panel. When the prop is omitted, the
 * cookie is read after mount as a best-effort fallback.
 */
export function AskFinverseDock({ guest }: { guest?: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // Phase 4: on a stock page the volt card asks about that stock; on
  // every other market page it keeps the general label.
  const onStockPage = pathname?.startsWith("/market/stock/") ?? false;
  const closedLabel = onStockPage
    ? "Ask AI about this stock →"
    : "Ask FinVerse";
  const [tab, setTab] = useState<"ask" | "expense">("ask");
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadHistory());
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>(() =>
    suggestedQuestions({}),
  );
  // Phase 5: the stock page's context (symbol, price, delay label) —
  // shown under the header and pre-filled into the input, so the
  // question that goes through the AI route carries the page's facts.
  const [stockContext, setStockContext] = useState<StockContext | null>(null);
  const [guestDetected, setGuestDetected] = useState(false);
  // The server flag wins when provided; the cookie fallback only
  // runs when the dock is rendered without the prop.
  const isGuest = guest ?? guestDetected;
  const listRef = useRef<HTMLDivElement>(null);
  const askedRef = useRef(false);

  useEffect(() => {
    if (guest !== undefined) return;
    // The cookie is read after paint (deferred via rAF — never a
    // render-time document.cookie read).
    const raf = requestAnimationFrame(() => setGuestDetected(hasGuestCookie()));
    return () => cancelAnimationFrame(raf);
  }, [guest]);

  useEffect(() => {
    try {
      sessionStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      // Session storage unavailable — history just doesn't persist.
    }
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  // Contextual suggestions from the current page (stock pages dispatch
  // "finverse:ask-context" with real questions, the pre-filled question
  // and the stock's context line); ?q= opens the dock with a prefilled
  // question (news rail "Ask about this news").
  useEffect(() => {
    const onContext = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          questions?: string[];
          prefill?: string;
          contextLine?: string;
        }>
      ).detail;
      if (detail?.questions?.length) setSuggestions(detail.questions);
      const prefill = detail?.prefill;
      const contextLine = detail?.contextLine;
      if (prefill && contextLine) {
        setStockContext({ line: contextLine, prefill });
        // Pre-fill only an untouched input — never clobber a question
        // the user already typed while the profile was loading.
        setInput((current) => (current ? current : prefill));
      }
    };
    window.addEventListener("finverse:ask-context", onContext);
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q && !askedRef.current) {
      askedRef.current = true;
      setOpen(true);
      setInput(q);
    }
    return () => window.removeEventListener("finverse:ask-context", onContext);
  }, []);

  const push = useCallback((message: ChatMessage) => {
    setMessages((current) => [...current, message]);
  }, []);

  async function sendWithPost(question: string) {
    const data = await aiRequest<unknown>("/api/ai/chat", {
      message: question,
    });
    if (!isAiChatResponse(data)) {
      throw new Error("The AI service returned an unexpected response.");
    }
    return data;
  }

  function applyResponse(data: AiChatResponse) {
    if (data.fallback) {
      push({
        role: "ai",
        text:
          data.fallbackReason ??
          "AI is unavailable right now — here are your numbers.",
        fallback: true,
        fallbackReason: data.fallbackReason,
        metrics: data.metrics,
        citations: data.citations ?? [],
        verificationStatus: data.verification.status,
        disclaimer: data.disclaimer,
      });
      return;
    }
    push({
      role: "ai",
      text: data.answer ?? "No answer was produced.",
      citations: data.citations ?? [],
      claims: data.claims.map((claim) => ({
        text: claim.text,
        tool: claim.source.tool,
        values: claim.source.values,
      })),
      verificationStatus: data.verification.status,
      disclaimer: data.disclaimer,
    });
  }

  async function send(question: string) {
    const trimmed = question.trim();
    if (!trimmed || streaming) return;
    push({ role: "user", text: trimmed });
    setInput("");
    setStreaming(true);
    // Streaming first (SSE from the Nest backend); any stream failure
    // falls back to the plain POST, and a failed POST shows Retry.
    try {
      const streamed = await streamChat(trimmed);
      if (streamed) {
        setStreaming(false);
        return;
      }
    } catch {
      // Fall through to POST.
    }
    try {
      const data = await sendWithPost(trimmed);
      applyResponse(data);
    } catch (caught) {
      push({
        role: "ai",
        text: "",
        error: aiErrorMessage(caught),
      });
    } finally {
      setStreaming(false);
    }
  }

  /** True SSE streaming (item 19): chunks arrive as the backend
   * releases verified text; the first chunk waits on the guardrail,
   * so the timeout matches POST (150s) — the old 10s timer would
   * have killed every real stream. Resolves true when the stream
   * delivered an answer. */
  function streamChat(question: string): Promise<boolean> {
    return new Promise((resolve, reject) => {
      if (typeof EventSource === "undefined") {
        resolve(false);
        return;
      }
      const source = new EventSource(
        `/api/ai/chat/stream?q=${encodeURIComponent(question)}`,
      );
      let text = "";
      let done = false;
      let sawChunk = false;
      const timer = window.setTimeout(() => {
        source.close();
        resolve(false);
      }, AI_TIMEOUT_MS);
      source.onmessage = (event) => {
        const parsed = parseChatStreamEvent(event.data);
        if (!parsed) {
          // Malformed event — let the timeout fall back to POST.
          return;
        }
        if (parsed.type === "chunk") {
          sawChunk = true;
          text += parsed.text;
        }
        if (parsed.type === "done") {
          done = true;
          window.clearTimeout(timer);
          source.close();
          push({
            role: "ai",
            text: text || parsed.fallbackReason || "No answer was produced.",
            citations: parsed.citations ?? [],
            fallback: parsed.fallback,
            fallbackReason: parsed.fallbackReason ?? null,
            metrics: parsed.metrics ?? null,
            verificationStatus: parsed.verification?.status,
            // The stream carries no disclaimer — the shared client
            // copy, verbatim the backend's, keeps the "not advice"
            // line on streamed answers too.
            disclaimer: AI_DISCLAIMER_TEXT,
          });
          resolve(true);
        }
        if (parsed.type === "error") {
          window.clearTimeout(timer);
          source.close();
          resolve(false);
        }
      };
      source.onerror = () => {
        window.clearTimeout(timer);
        source.close();
        if (done) resolve(true);
        else if (sawChunk) {
          push({
            role: "ai",
            text,
            disclaimer: AI_DISCLAIMER_TEXT,
          });
          resolve(true);
        } else {
          reject(new Error("Stream failed."));
        }
      };
    });
  }

  function retryLast() {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    setMessages((current) => {
      const index = current.findIndex(
        (m) => m.role === "ai" && m.error !== undefined,
      );
      return index === -1 ? current : current.slice(0, index);
    });
    void send(lastUser.text);
  }

  return (
    <>
      <button
        type="button"
        className="ai-dock-button fv4-ask-card"
        aria-label={open ? "Close Ask FinVerse" : "Ask FinVerse"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Close" : closedLabel}
      </button>
      {open && (
        <section
          className="ai-dock"
          role="dialog"
          aria-label="Ask FinVerse"
          aria-modal="false"
        >
          <header className="ai-dock-header">
            <div>
              <h2>Ask FinVerse</h2>
              <p className="desk-muted">
                Answers cite verified numbers — or say so.
              </p>
              {onStockPage && stockContext && (
                <p className="ai-dock-context">{stockContext.line}</p>
              )}
            </div>
            <button
              type="button"
              aria-label="Close Ask FinVerse"
              onClick={() => setOpen(false)}
            >
              ✕
            </button>
          </header>
          <div
            className="ai-dock-tabs"
            role="tablist"
            aria-label="Ask FinVerse sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ask"}
              onClick={() => setTab("ask")}
            >
              Ask
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "expense"}
              onClick={() => setTab("expense")}
            >
              Add expense
            </button>
          </div>
          {isGuest && (
            <p className="ai-dock-guest">
              Guest demo: answers use sample data. Sign in with Google to ask
              about your real money.
            </p>
          )}
          {tab === "ask" ? (
            <>
              <div className="ai-dock-messages" ref={listRef}>
                {messages.length === 0 && (
                  <div>
                    <p className="desk-muted">
                      Ask about your money, a stock, or your readiness score.
                      Every figure in an answer carries its source.
                    </p>
                    <ul className="ai-suggestions">
                      {suggestions.map((suggestion) => (
                        <li key={suggestion}>
                          <button
                            type="button"
                            onClick={() => void send(suggestion)}
                            disabled={streaming}
                          >
                            {suggestion}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {messages.map((message, i) => (
                  <article
                    key={i}
                    className={`ai-message ai-message-${message.role}`}
                  >
                    {message.error ? (
                      <>
                        <p role="alert" className="text-sm text-dash-red">
                          {message.error}
                        </p>
                        <button
                          type="button"
                          className="dash-small-button mt-2"
                          onClick={retryLast}
                        >
                          Retry
                        </button>
                      </>
                    ) : (
                      <>
                        {message.fallback && (
                          <p className="ai-fallback-note" role="note">
                            AI is unavailable right now — here are your numbers.
                          </p>
                        )}
                        <p className="text-sm leading-6">{message.text}</p>
                        {message.metrics && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-xs text-dash-muted">
                              Your numbers (no AI narrative)
                            </summary>
                            <pre className="ai-metrics">
                              {JSON.stringify(message.metrics, null, 2)}
                            </pre>
                          </details>
                        )}
                        {message.claims && message.claims.length > 0 && (
                          <ul className="ai-claims">
                            {message.claims.map((claim, j) => (
                              <li key={j}>
                                <details>
                                  <summary>{claim.text}</summary>
                                  <p className="desk-muted">
                                    {claimToolLabel(claim.tool)} ·{" "}
                                    {formatClaimValues(claim.values)}
                                  </p>
                                </details>
                              </li>
                            ))}
                          </ul>
                        )}
                        {message.citations && message.citations.length > 0 && (
                          <ul className="ai-citations">
                            {message.citations.map((citation, j) => (
                              <li key={j} title={citation.text}>
                                <span className="ai-citation-chip">
                                  {citation.label}
                                </span>
                                <span className="desk-muted">
                                  {formatClaimValues(citation.values)}
                                </span>
                                {!citation.verified && (
                                  <span className="ai-unverified">
                                    Unverified — check before acting
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {message.citations?.length === 0 &&
                          !message.fallback && (
                            <p className="ai-unverified">
                              Unverified — check before acting
                            </p>
                          )}
                        {message.verificationStatus &&
                          message.verificationStatus !== "verified" && (
                            <p className="desk-muted">
                              Verification: {message.verificationStatus}
                            </p>
                          )}
                        {message.role === "ai" && (
                          <p className="ai-disclaimer">
                            {message.disclaimer ?? AI_DISCLAIMER_TEXT}
                          </p>
                        )}
                      </>
                    )}
                  </article>
                ))}
                {streaming && (
                  <p role="status" className="desk-muted">
                    FinVerse is thinking…
                  </p>
                )}
              </div>
              <form
                className="ai-dock-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send(input);
                }}
              >
                <label className="sr-only" htmlFor="ai-dock-input">
                  Ask FinVerse
                </label>
                <input
                  id="ai-dock-input"
                  className="fv-input"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Ask about your money…"
                  maxLength={500}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="fv-on-volt inline-flex min-h-11 items-center justify-center rounded-full bg-fv-volt px-5 py-2.5 text-sm font-bold transition-colors hover:brightness-95"
                  disabled={!input.trim() || streaming}
                >
                  {streaming ? "…" : "Send"}
                </button>
              </form>
              <div className="ai-dock-quick">
                <button
                  type="button"
                  onClick={() => void send("Explain my readiness score.")}
                  disabled={streaming}
                >
                  Explain my score
                </button>
                <button
                  type="button"
                  onClick={() => void send("How is my portfolio doing?")}
                  disabled={streaming}
                >
                  Portfolio summary
                </button>
              </div>
            </>
          ) : (
            <ExpenseEntryFlow onSaved={() => setTab("ask")} />
          )}
        </section>
      )}
    </>
  );
}

/**
 * Plain-words expense entry (item 72): type, speak, or photograph a
 * receipt — then a review-before-save screen with editable parsed
 * fields. Voice and OCR stay on-device; the flow says so before asking
 * for input.
 */
function ExpenseEntryFlow({ onSaved }: { onSaved: () => void }) {
  const [text, setText] = useState("");
  const [extraction, setExtraction] = useState<ExpenseExtraction | null>(null);
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState(todayIst());
  const [merchant, setMerchant] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  // B44 — one idempotency key per expense save: minted on the first
  // save, reused on retry, reset when a new extraction starts.
  const saveKey = useSubmitKey();

  async function extract() {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await aiRequest<unknown>("/api/ai/extract-expense", {
        text: trimmed,
      });
      if (!isExpenseExtraction(data)) {
        throw new Error(
          "Could not understand that expense. Try an amount and a category, for example “₹450 Zomato”.",
        );
      }
      setExtraction(data);
      // B44 — a new extraction is a new intent; the old save key must
      // not be reused for different content.
      saveKey.reset();
      setAmount(String(data.amount));
      setCategory(data.category);
      setDate(data.date ?? todayIst());
      setMerchant(data.merchant ?? "");
    } catch (caught) {
      setError(aiErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function listen() {
    const Constructor = getSpeechRecognitionConstructor();
    if (!Constructor) return;
    try {
      setListening(true);
      const stop = startListening(Constructor, {
        onTranscript: (transcript) =>
          setText((current) => `${current} ${transcript}`.trim()),
        onError: () => {
          setListening(false);
          setError("Voice input failed. Type the expense instead.");
        },
        onEnd: () => setListening(false),
      });
      void stop;
    } catch {
      setListening(false);
      setError("Voice input is not available in this browser.");
    }
  }

  async function save() {
    if (!extraction) return;
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (!category.trim()) {
      setError("Choose a category.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const transaction = extractionToTransaction(
        {
          ...extraction,
          amount: parsedAmount,
          category,
          date,
          merchant: merchant || null,
        },
        todayIst(),
      );
      await activityRequest("/api/transactions", {
        method: "POST",
        headers: idempotencyHeaders(saveKey.key()),
        body: JSON.stringify(transaction),
      });
      notifyChanged(["transactions", "dashboard"]);
      setSaved(true);
      saveKey.reset();
      onSaved();
    } catch (caught) {
      setError(activityError(caught));
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <p role="status" className="p-4 text-sm">
        Expense saved. It will appear in your transactions and spending
        analysis.
      </p>
    );
  }
  return (
    <div className="p-4">
      {!extraction ? (
        <>
          <p className="text-sm leading-6 text-dash-muted">
            Type it in plain words — “₹450 Zomato yesterday” — or speak it.
            Voice recognition runs on your device; nothing is uploaded before
            you review it.
          </p>
          <label className="mt-3 block text-sm">
            Expense in plain words
            <textarea
              className="dash-input mt-2 w-full"
              rows={3}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="₹450 Zomato yesterday"
              maxLength={500}
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="dash-primary px-4 py-2"
              onClick={() => void extract()}
              disabled={!text.trim() || busy}
            >
              {busy ? "Reading…" : "Review expense"}
            </button>
            {speechRecognitionSupported() && (
              <button
                type="button"
                className="dash-small-button"
                onClick={listen}
                disabled={listening}
              >
                {listening ? "Listening…" : "Speak it"}
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="text-sm font-medium">Review before saving</p>
          <p className="desk-muted">
            Parsed{" "}
            {extraction.source === "ai" ? "by FinVerse AI" : "on your device"}.
            Edit anything that looks wrong.
          </p>
          <div className="mt-3 space-y-3">
            <label className="block text-sm">
              Amount (₹)
              <input
                className="dash-input mt-1 w-full"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(event) => {
                  // B44 — editing after a failed save starts a new
                  // intent; the old key must not be reused.
                  saveKey.reset();
                  setAmount(event.target.value);
                }}
              />
            </label>
            <label className="block text-sm">
              Category
              <input
                className="dash-input mt-1 w-full"
                value={category}
                onChange={(event) => {
                  saveKey.reset();
                  setCategory(event.target.value);
                }}
              />
            </label>
            <label className="block text-sm">
              Merchant
              <input
                className="dash-input mt-1 w-full"
                value={merchant}
                onChange={(event) => {
                  saveKey.reset();
                  setMerchant(event.target.value);
                }}
              />
            </label>
            <label className="block text-sm">
              Date
              <input
                className="dash-input mt-1 w-full"
                type="date"
                value={date}
                onChange={(event) => {
                  saveKey.reset();
                  setDate(event.target.value);
                }}
              />
            </label>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className="dash-primary px-4 py-2"
              onClick={() => void save()}
              disabled={busy}
            >
              {busy ? "Saving…" : "Save expense"}
            </button>
            <button
              type="button"
              className="dash-small-button"
              onClick={() => {
                setExtraction(null);
                setError("");
              }}
            >
              Start over
            </button>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-dash-red">
          {error}
        </p>
      )}
    </div>
  );
}
