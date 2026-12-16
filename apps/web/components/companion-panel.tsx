"use client";

/**
 * AI companion panel (16 Dec 2026), inside the global AI sidebar.
 *
 * Three tabs:
 * - Chat: one ongoing conversation that the backend saves, answered by
 *   the companion model (NVIDIA Nemotron by default) through the same
 *   tools and guardrail as every FinVerse AI answer. Any of your own
 *   messages can be saved to memory with "Remember".
 * - Updates: what the companion noticed today (briefing, bills, goals,
 *   spending, market moves). Opening the tab marks them read.
 * - Memory: exactly what the companion remembers, all of it written or
 *   approved by you, each deletable.
 *
 * Guests see the demo updates; chat and memory need an account, and
 * the server refuses them for guests anyway.
 */
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ReasoningIndicator,
  ResponseContent,
  aiErrorMessage,
  aiRequest,
} from "../app/(module-one)/dashboard/ai-chat";
import type { AiChatResponse } from "../lib/ai";
import {
  COMPANION_KIND_LABEL,
  companionMutation,
  type CompanionMemory,
  type CompanionMessage,
  type CompanionUpdate,
  type CompanionUpdatesResponse,
} from "../lib/companion";

type Tab = "chat" | "updates" | "memory";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "chat", label: "Chat" },
  { id: "updates", label: "Updates" },
  { id: "memory", label: "Memory" },
];

const SOURCE_NOTE: Record<string, string> = {
  model: "Checked against your data",
  template: "Built from your verified numbers",
  fallback: "Your numbers, without a written answer",
};

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as T;
}

const tabButton =
  "flex-1 rounded-full px-3 py-1.5 text-sm font-medium transition-colors";

export function CompanionPanel({
  guest,
  suggestions,
  prefill,
}: {
  guest: boolean;
  suggestions: string[];
  prefill?: string;
}) {
  const [tab, setTab] = useState<Tab>("chat");
  const [updates, setUpdates] = useState<CompanionUpdate[] | null>(null);
  const [updatesFailed, setUpdatesFailed] = useState(false);
  const unread = updates?.filter((u) => !u.read).length ?? 0;

  const loadUpdates = useCallback(async () => {
    try {
      const data = await getJson<CompanionUpdatesResponse>(
        "/api/companion/updates",
      );
      setUpdates(Array.isArray(data.updates) ? data.updates : []);
      setUpdatesFailed(false);
    } catch {
      setUpdatesFailed(true);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadUpdates(), 0);
    return () => window.clearTimeout(timer);
  }, [loadUpdates]);

  // Opening the Updates tab is reading them.
  function openTab(id: Tab) {
    setTab(id);
    if (id !== "updates" || unread === 0) return;
    setUpdates((list) => list?.map((u) => ({ ...u, read: true })) ?? list);
    if (!guest) {
      void companionMutation("/api/companion/updates/read-all", "POST").catch(
        () => undefined,
      );
    }
  }

  return (
    <div className="flex h-full flex-col gap-3">
      <div
        role="tablist"
        aria-label="Companion"
        className="flex gap-1 rounded-full border border-fv-hairline p-1"
      >
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`companion-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`companion-panel-${id}`}
            onClick={() => openTab(id)}
            className={`${tabButton} ${
              tab === id
                ? "bg-fv-ink text-fv-canvas"
                : "text-fv-muted hover:text-fv-ink"
            }`}
          >
            {label}
            {id === "updates" && unread > 0 && (
              <span className="ml-1.5 inline-grid min-w-5 place-items-center rounded-full bg-fv-volt px-1 text-[11px] leading-5 font-semibold text-[#122d28]">
                {unread}
                <span className="sr-only"> new</span>
              </span>
            )}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`companion-panel-${tab}`}
        aria-labelledby={`companion-tab-${tab}`}
        className="min-h-0 flex-1"
      >
        {tab === "chat" && (
          <CompanionChat
            guest={guest}
            suggestions={suggestions}
            prefill={prefill}
          />
        )}
        {tab === "updates" && (
          <UpdatesList
            guest={guest}
            updates={updates}
            failed={updatesFailed}
            onDismiss={(id) =>
              setUpdates((list) => list?.filter((u) => u.id !== id) ?? list)
            }
          />
        )}
        {tab === "memory" && <MemoryList guest={guest} />}
      </div>
    </div>
  );
}

function UpdatesList({
  guest,
  updates,
  failed,
  onDismiss,
}: {
  guest: boolean;
  updates: CompanionUpdate[] | null;
  failed: boolean;
  onDismiss: (id: string) => void;
}) {
  const [error, setError] = useState("");
  if (updates === null) {
    return (
      <p role="status" className="text-sm text-fv-muted">
        {failed
          ? "Couldn't load updates. Please try again later."
          : "Looking at your money…"}
      </p>
    );
  }
  if (updates.length === 0) {
    return (
      <p className="text-sm text-fv-muted">
        Nothing new today. The companion checks your bills, goals, spending and
        market moves each day and tells you here when something needs you.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {guest && (
        <p className="text-xs text-fv-muted">
          Demo updates, built from the demo data.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-dash-red">
          {error}
        </p>
      )}
      <ul className="space-y-2">
        {updates.map((update) => (
          <li
            key={update.id}
            className="rounded-2xl border border-fv-hairline bg-fv-paper p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-fv-muted uppercase">
                {COMPANION_KIND_LABEL[update.kind] ?? "Update"}
              </p>
              {!guest && (
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    companionMutation(
                      `/api/companion/updates/${encodeURIComponent(update.id)}/dismiss`,
                      "POST",
                    )
                      .then(() => onDismiss(update.id))
                      .catch((e: unknown) =>
                        setError(
                          e instanceof Error
                            ? e.message
                            : "Couldn't dismiss it.",
                        ),
                      );
                  }}
                  className="text-xs text-fv-muted underline-offset-2 hover:text-fv-ink hover:underline"
                >
                  Dismiss<span className="sr-only">: {update.title}</span>
                </button>
              )}
            </div>
            <h3 className="mt-1 text-sm font-semibold text-fv-ink">
              {update.title}
            </h3>
            <p className="mt-1 text-sm leading-6 text-fv-ink">{update.body}</p>
            <div className="mt-2 flex items-center justify-between gap-2 text-xs text-fv-muted">
              <span>{SOURCE_NOTE[update.source]}</span>
              {update.link && (
                <Link
                  href={update.link}
                  className="font-medium text-fv-ink underline underline-offset-2"
                >
                  Open<span className="sr-only">: {update.title}</span>
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CompanionChat({
  guest,
  suggestions,
  prefill,
}: {
  guest: boolean;
  suggestions: string[];
  prefill?: string;
}) {
  const [history, setHistory] = useState<CompanionMessage[]>([]);
  const [loaded, setLoaded] = useState(guest);
  const [latest, setLatest] = useState<AiChatResponse | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const pendingId = useRef(0);

  // A page's suggested question fills the box only while it is empty.
  const appliedPrefillRef = useRef<string | null>(null);
  useEffect(() => {
    // A guest cannot send, so a filled box would only look usable.
    if (guest || !prefill || appliedPrefillRef.current === prefill) return;
    appliedPrefillRef.current = prefill;
    const raf = requestAnimationFrame(() => {
      setMessage((current) => (current === "" ? prefill : current));
    });
    return () => cancelAnimationFrame(raf);
  }, [prefill, guest]);

  useEffect(() => {
    if (guest) return;
    let cancelled = false;
    getJson<{ messages: CompanionMessage[] }>("/api/companion/messages")
      .then((data) => {
        if (!cancelled)
          setHistory(Array.isArray(data.messages) ? data.messages : []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [guest]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [history.length, latest, loading]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading || guest) return;
    setLoading(true);
    setError("");
    setNote("");
    setLatest(null);
    const pending: CompanionMessage = {
      id: `pending-${++pendingId.current}`,
      role: "user",
      content: trimmed,
      source: null,
      // Shown nowhere; the saved copy carries the server's time.
      createdAt: "",
    };
    setHistory((list) => [...list, pending]);
    setMessage("");
    try {
      const reply = await aiRequest<AiChatResponse>("/api/companion/chat", {
        message: trimmed,
      });
      setLatest(reply);
    } catch (e) {
      setError(aiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  async function remember(content: string) {
    setNote("");
    try {
      await companionMutation("/api/companion/memories", "POST", {
        fact: content.slice(0, 200),
      });
      setNote("Saved. The companion will remember this.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't save it.");
    }
  }

  async function clear() {
    if (
      !window.confirm("Delete the whole conversation? This can't be undone.")
    ) {
      return;
    }
    try {
      await companionMutation("/api/companion/messages", "DELETE");
      setHistory([]);
      setLatest(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete it.");
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void send(message);
  }

  return (
    <div className="flex h-full flex-col gap-3">
      {guest && (
        <p className="rounded-2xl bg-fv-sage/40 p-3 text-sm text-fv-ink">
          The companion&apos;s chat and memory need an account. Create one or
          sign in to talk with it about your real money.
        </p>
      )}
      {!guest && !loaded && (
        <p role="status" className="text-sm text-fv-muted">
          Loading your conversation…
        </p>
      )}
      {!guest && loaded && history.length === 0 && !latest && (
        <div className="space-y-2">
          <p className="text-sm text-fv-ink">
            Hi! I&apos;m your money companion. I remember our conversation and
            what you ask me to, and I check every number against your data.
          </p>
          <ul className="flex flex-wrap gap-2">
            {suggestions.slice(0, 3).map((question) => (
              <li key={question}>
                <button
                  type="button"
                  onClick={() => void send(question)}
                  className="rounded-full border border-fv-hairline px-3 py-1 text-left text-xs text-fv-ink hover:bg-fv-sage/40"
                >
                  {question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ol aria-label="Conversation" className="space-y-3">
        {history.map((item) => (
          <li
            key={item.id}
            className={item.role === "user" ? "flex flex-col items-end" : ""}
          >
            <p
              className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm leading-6 ${
                item.role === "user"
                  ? "bg-fv-ink text-fv-canvas"
                  : "border border-fv-hairline bg-fv-paper text-fv-ink"
              }`}
            >
              {item.content}
            </p>
            {item.role === "user" ? (
              <button
                type="button"
                onClick={() => void remember(item.content)}
                className="mt-1 text-xs text-fv-muted underline-offset-2 hover:text-fv-ink hover:underline"
              >
                Remember<span className="sr-only"> this message</span>
              </button>
            ) : (
              item.source && (
                <p className="mt-1 text-xs text-fv-muted">
                  {SOURCE_NOTE[item.source]}
                </p>
              )
            )}
          </li>
        ))}
      </ol>
      {loading && <ReasoningIndicator />}
      {latest && (
        <div className="rounded-2xl border border-fv-hairline bg-fv-paper p-3">
          <ResponseContent response={latest} />
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-dash-red">
          {error}
        </p>
      )}
      {note && (
        <p role="status" className="text-xs text-fv-muted">
          {note}
        </p>
      )}
      <div ref={endRef} />
      <form onSubmit={onSubmit} className="mt-auto space-y-2">
        <label htmlFor="companion-message" className="sr-only">
          Message your companion
        </label>
        <textarea
          id="companion-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void send(message);
            }
          }}
          rows={2}
          maxLength={1000}
          disabled={guest}
          placeholder={
            guest ? "Sign in to chat" : "Ask or tell your companion…"
          }
          className="w-full resize-none rounded-2xl border border-fv-hairline bg-fv-paper px-3 py-2 text-sm text-fv-ink placeholder:text-fv-muted disabled:opacity-60"
        />
        <div className="flex items-center justify-between gap-2">
          {!guest && history.length > 0 ? (
            <button
              type="button"
              onClick={() => void clear()}
              className="text-xs text-fv-muted underline-offset-2 hover:text-fv-ink hover:underline"
            >
              Clear conversation
            </button>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={guest || loading || message.trim() === ""}
            className="rounded-full bg-fv-volt px-4 py-1.5 text-sm font-semibold text-[#122d28] disabled:opacity-50"
          >
            Send
          </button>
        </div>
      </form>
    </div>
  );
}

function MemoryList({ guest }: { guest: boolean }) {
  const [saved, setMemories] = useState<CompanionMemory[] | null>(
    guest ? [] : null,
  );
  const [fact, setFact] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (guest) return;
    let cancelled = false;
    getJson<{ memories: CompanionMemory[] }>("/api/companion/memories")
      .then((data) => {
        if (!cancelled)
          setMemories(Array.isArray(data.memories) ? data.memories : []);
      })
      .catch(() => {
        if (!cancelled)
          setError("Couldn't load saved. Please try again later.");
      });
    return () => {
      cancelled = true;
    };
  }, [guest]);

  async function add(event: FormEvent) {
    event.preventDefault();
    const trimmed = fact.trim();
    if (!trimmed) return;
    setError("");
    try {
      const created = (await companionMutation(
        "/api/companion/memories",
        "POST",
        { fact: trimmed },
      )) as CompanionMemory;
      setMemories((list) => [created, ...(list ?? [])]);
      setFact("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save it.");
    }
  }

  async function remove(id: string) {
    setError("");
    try {
      await companionMutation(
        `/api/companion/saved/${encodeURIComponent(id)}`,
        "DELETE",
      );
      setMemories((list) => list?.filter((m) => m.id !== id) ?? list);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete it.");
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-fv-muted">
        The companion only remembers what you save here or with
        &ldquo;Remember&rdquo; in the chat. Delete anything at any time;
        deleting your account deletes all of it.
      </p>
      {guest ? (
        <p className="text-sm text-fv-ink">
          Create an account or sign in to let the companion remember things.
        </p>
      ) : (
        <form onSubmit={add} className="flex gap-2">
          <label htmlFor="companion-memory" className="sr-only">
            Something to remember
          </label>
          <input
            id="companion-memory"
            value={fact}
            onChange={(event) => setFact(event.target.value)}
            maxLength={200}
            placeholder="e.g. Saving for a laptop by June"
            className="min-w-0 flex-1 rounded-full border border-fv-hairline bg-fv-paper px-3 py-1.5 text-sm text-fv-ink placeholder:text-fv-muted"
          />
          <button
            type="submit"
            disabled={fact.trim().length < 3}
            className="rounded-full bg-fv-volt px-3 py-1.5 text-sm font-semibold text-[#122d28] disabled:opacity-50"
          >
            Save
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-xs text-dash-red">
          {error}
        </p>
      )}
      {saved === null && !error && (
        <p role="status" className="text-sm text-fv-muted">
          Loading…
        </p>
      )}
      {saved !== null && saved.length === 0 && !guest && (
        <p className="text-sm text-fv-muted">Nothing saved yet.</p>
      )}
      {saved !== null && saved.length > 0 && (
        <ul className="space-y-2">
          {saved.map((memory) => (
            <li
              key={memory.id}
              className="flex items-start justify-between gap-2 rounded-2xl border border-fv-hairline bg-fv-paper px-3 py-2"
            >
              <span className="text-sm text-fv-ink">{memory.fact}</span>
              <button
                type="button"
                onClick={() => void remove(memory.id)}
                className="shrink-0 text-xs text-fv-muted underline-offset-2 hover:text-fv-ink hover:underline"
              >
                Delete<span className="sr-only">: {memory.fact}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
