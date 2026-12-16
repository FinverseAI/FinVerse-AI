"use client";

/**
 * 16 Dec 2026: the sidebar is now the AI companion (CompanionPanel):
 * a saved conversation, daily updates and user-approved memory. The
 * dashboard's section-06 Ask panel keeps the one-off AiChat.
 *
 * Fix 7 — the global AI chat (Vivek, 1 Dec ~11:07 IST): the AI chat
 * must be on ALL pages, always — not only the dashboard volt card.
 *
 * One sidebar, one trigger, one chat backend. `AiChatProvider`
 * owns the open state in the root layout; `AiChatEdgeTag` is the
 * sidebar's ONLY entry point (follow-up, 1 Dec ~14:12 IST — Vivek:
 * the AI entry moves OUT of the top bar and the FAB goes away;
 * since 9 Dec 2026 it is a circular volt button with only the bulb
 * icon, near the bottom-right) and `GlobalAiChat` is the sidebar itself.
 * Until 16 Dec 2026 it held the same `AiChat` as the dashboard panel;
 * it now holds the companion, which reuses AiChat's answer view
 * (sources, verified flags, the "not advice" line) and the SAME
 * backend tool loop and guardrail, so there is still no second AI
 * backend.
 *
 * Context-aware: the sidebar listens for the same
 * `finverse:ask-context` event the market dock uses (Phase 5) — a
 * stock page's dispatch carries its symbol, price and delay label,
 * the dashboard dispatches its net-worth derivation, the readiness
 * page its score — and falls back to the current route's page name
 * and grounded questions (`pageAiContext`, lib/ai.ts) when a page
 * sends no figures. A figure context only applies on the route that
 * sent it, so navigating away can never show another page's numbers.
 *
 * Guest mode: the flag comes from the server (GET /api/auth/guest —
 * the guest cookie is httpOnly, so the client cannot read it, and
 * /api/profile serves the guest fixture without a user field, so the
 * profile email cannot tell either). Until the server answers, the
 * chat stays unmounted behind a "Checking your session…" note —
 * never enabled on a guess. A guest sees the same honest disabled
 * message as the dashboard Ask panel; the server still refuses the
 * chat routes for guests, so a wrong client state could never
 * produce a fake answer.
 */
import { CompanionOrb } from "./companion-orb";
import {
  COMPANION_MOOD_LABEL,
  useCompanionMood,
  useCompanionUnread,
} from "../lib/companion-mood";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { Icon } from "../app/(module-one)/dashboard/ui";
import { useReducedMotion } from "../lib/reduced-motion";
import {
  asAskContextDetail,
  pageAiContext,
  type AskContextDetail,
} from "../lib/ai";
import { CompanionPanel } from "./companion-panel";

type AiChatContextValue = {
  open: boolean;
  openChat: () => void;
  closeChat: () => void;
  toggleChat: () => void;
};

const AiChatContext = createContext<AiChatContextValue | null>(null);

/**
 * A link to `<any page>#ask-finverse` opens the sidebar on arrival
 * (audit P0: the old "/dashboard#insights" target pointed at a section
 * id that no longer exists). In-app entry points call openChat()
 * directly; this hash is for plain links such as the landing footer.
 */
export const ASK_FINVERSE_HASH = "#ask-finverse";

/** Owns the sidebar's open state; wraps the shell and the page in
 * the root layout. Wrapping children in a client provider keeps the
 * pages themselves server-rendered (and `/` + `/auth` static) — the
 * provider renders them as passed, it does not import them. */
export function AiChatProvider({
  children,
  /** Tests render the open sidebar without clicking. */
  initialOpen = false,
}: {
  children: ReactNode;
  initialOpen?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  const openChat = useCallback(() => setOpen(true), []);
  const closeChat = useCallback(() => setOpen(false), []);
  const toggleChat = useCallback(() => setOpen((value) => !value), []);
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash !== ASK_FINVERSE_HASH) return;
      setOpen(true);
      // Drop the hash so a reload or Back does not reopen it.
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);
  const value = useMemo(
    () => ({ open, openChat, closeChat, toggleChat }),
    [open, openChat, closeChat, toggleChat],
  );
  return (
    <AiChatContext.Provider value={value}>{children}</AiChatContext.Provider>
  );
}

/** Like useAiChat, but null outside the provider (isolated renders). */
export function useOptionalAiChat(): AiChatContextValue | null {
  return useContext(AiChatContext);
}

export function useAiChat(): AiChatContextValue {
  const context = useContext(AiChatContext);
  if (!context) {
    throw new Error("useAiChat must be used inside AiChatProvider");
  }
  return context;
}

/**
 * The circular bulb button: the sidebar's single entry point, near
 * the bottom-right (9 Dec 2026 — icon only, no visible text; the
 * aria-label keeps the "Ask FinVerse Agent" name for voice control
 * and screen readers). Volt glow, pulsing ring and dot — transform
 * + opacity only, static under `prefers-reduced-motion`.
 */
export function AiChatEdgeTag({ className = "" }: { className?: string }) {
  const { open, toggleChat } = useAiChat();
  const reducedMotion = useReducedMotion();
  const mood = useCompanionMood();
  const unread = useCompanionUnread();
  return (
    <button
      type="button"
      aria-label="Ask FinVerse Agent"
      aria-expanded={open}
      aria-controls="global-ai-chat"
      onClick={toggleChat}
      className={`fv-ai-edge-tag fv-ai-edge-tag-orb${reducedMotion ? " fv-ai-edge-tag-static" : ""} ${className}`}
    >
      <CompanionOrb mood={mood} size={52} alert={!open && unread > 0} />
      {unread > 0 && !open && (
        <span className="sr-only">, {unread} new updates</span>
      )}
    </button>
  );
}

/** The sidebar header: the living orb, its name and what it is doing. */
function CompanionHeader({ contextLine }: { contextLine: string }) {
  const mood = useCompanionMood();
  return (
    <div className="flex min-w-0 items-center gap-3">
      <CompanionOrb mood={mood} size={36} />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-fv-ink">
          FinVerse companion
          <span className="ml-2 text-xs font-normal text-fv-muted">
            {COMPANION_MOOD_LABEL[mood]}
            {mood !== "idle" && "…"}
          </span>
        </p>
        <p className="truncate font-mono text-[11px] leading-5 font-medium tracking-[0.08em] text-fv-muted uppercase">
          {contextLine}
        </p>
      </div>
    </div>
  );
}

/** The server-known guest flag, or null while it is still loading. */
type GuestState = boolean | null;

/** The GET /api/auth/guest shape: `{ guest: boolean }`. Anything else
 * is not a guest flag — a failed or malformed check resolves to "not
 * guest" (the chat routes still enforce guest mode server-side). */
function isGuestFlagResponse(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { guest?: unknown }).guest === true
  );
}

export function GlobalAiChat() {
  const { open, closeChat } = useAiChat();
  const pathname = usePathname();
  const [guest, setGuest] = useState<GuestState>(null);
  // Bumped after each session check, so the companion panel remounts
  // and reloads its updates with the new session.
  const [sessionKey, setSessionKey] = useState(0);
  // The sidebar lives in the root layout and survives the client-side
  // move from the login pages into the app. Checking again whenever
  // that boundary is crossed keeps it from carrying the logged-out
  // state (failed update load, wrong guest flag) into the app
  // (16 Dec 2026).
  const onAuthPage = pathname?.startsWith("/auth") ?? false;
  const [pageContext, setPageContext] = useState<AskContextDetail | null>(null);
  const [pageContextRoute, setPageContextRoute] = useState<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  // The guest flag, from the server's own cookie + env-gate check.
  // A failed check resolves to "not guest": the chat routes still
  // enforce guest mode server-side, so the worst case is a guest
  // seeing the canned demo reply — never a fake AI answer.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/guest", {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => {
        if (cancelled) return;
        setGuest(isGuestFlagResponse(data));
        setSessionKey((key) => key + 1);
      })
      .catch(() => {
        if (cancelled) return;
        setGuest(false);
        setSessionKey((key) => key + 1);
      });
    return () => {
      cancelled = true;
    };
  }, [onAuthPage]);

  // Page context, on the dock's event (Phase 5): stock pages, the
  // dashboard and the readiness page dispatch their figures; a
  // malformed detail is ignored instead of becoming chat context.
  useEffect(() => {
    const onContext = (event: Event) => {
      const detail = asAskContextDetail((event as CustomEvent<unknown>).detail);
      if (!detail) return;
      setPageContext(detail);
      setPageContextRoute(window.location.pathname);
    };
    window.addEventListener("finverse:ask-context", onContext);
    return () => window.removeEventListener("finverse:ask-context", onContext);
  }, []);

  // Focus the close button on open, restore focus to the trigger on
  // close, and close on Escape. No backdrop and no scroll lock: the
  // sidebar is non-modal (like the market dock), so the page — and
  // the mobile tab bar below it — stays usable while it is open.
  useEffect(() => {
    if (!open) return;
    lastTriggerRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeChat();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // Return focus to the button that opened the sidebar. A mouse
      // click focuses its button, but a programmatic open leaves
      // focus on <body> — then the edge tag itself is the trigger to
      // return to (it is the sidebar's only entry point).
      const trigger = lastTriggerRef.current;
      if (trigger && trigger !== document.body && document.contains(trigger)) {
        trigger.focus();
      } else {
        document
          .querySelector<HTMLButtonElement>(
            'button[aria-label="Ask FinVerse Agent"]',
          )
          ?.focus();
      }
      lastTriggerRef.current = null;
    };
  }, [open, closeChat]);

  const routeContext = pageAiContext(pathname);
  // Only the route that dispatched the figures may show them.
  const figureContext =
    pageContextRoute !== null && pageContextRoute === pathname
      ? pageContext
      : null;
  const questions = figureContext?.questions ?? routeContext.questions;
  const prefill = figureContext?.prefill;
  const contextLine =
    figureContext?.contextLine ?? `On this page: ${routeContext.pageName}`;

  return (
    <>
      <AiChatEdgeTag />
      <aside
        id="global-ai-chat"
        role="dialog"
        aria-modal="false"
        aria-label="Ask FinVerse AI"
        aria-hidden={!open}
        className={`fv-ai-sidebar${open ? " fv-ai-sidebar-open" : ""}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-fv-hairline px-4 py-3">
          <CompanionHeader contextLine={contextLine} />
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close Ask FinVerse AI"
            onClick={closeChat}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-fv-hairline text-fv-muted transition-colors hover:text-fv-ink"
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {guest === null ? (
            <p role="status" className="text-sm text-fv-muted">
              Checking your session…
            </p>
          ) : (
            <CompanionPanel
              key={sessionKey}
              guest={guest}
              suggestions={questions}
              prefill={prefill}
            />
          )}
        </div>
      </aside>
    </>
  );
}
