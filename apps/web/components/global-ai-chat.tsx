"use client";

/**
 * Fix 7 — the global AI chat (Vivek, 1 Dec ~11:07 IST): the AI chat
 * must be on ALL pages, always — not only the dashboard volt card.
 *
 * One sidebar, three triggers, one chat backend. `AiChatProvider`
 * owns the open state in the root layout; `AiChatFabButton` is the
 * volt trigger — in the app header (components/app-shell.tsx, next
 * to the bell and + Add), in the landing header, and floating at the
 * top-right on the routes that have no header (auth) — and
 * `GlobalAiChat` is the sidebar itself: the SAME `AiChat` component
 * as the dashboard section-06 Ask panel (streaming SSE + POST
 * fallback, sources + verified flags + the "not advice" line), so
 * there is no second AI backend and no second chat client.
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
import AiChat from "../app/(module-one)/dashboard/ai-chat";
import { isAppRoute } from "../lib/nav-prefs";

type AiChatContextValue = {
  open: boolean;
  openChat: () => void;
  closeChat: () => void;
  toggleChat: () => void;
};

const AiChatContext = createContext<AiChatContextValue | null>(null);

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
  const value = useMemo(
    () => ({ open, openChat, closeChat, toggleChat }),
    [open, openChat, closeChat, toggleChat],
  );
  return (
    <AiChatContext.Provider value={value}>{children}</AiChatContext.Provider>
  );
}

export function useAiChat(): AiChatContextValue {
  const context = useContext(AiChatContext);
  if (!context) {
    throw new Error("useAiChat must be used inside AiChatProvider");
  }
  return context;
}

/**
 * The volt trigger: a pulsing volt circle with the Ask panel's bulb.
 * The ping ring is transform + opacity only, and it goes static under
 * `prefers-reduced-motion` — the hook (same pattern as the hero money
 * animation) plus the matching media query in globals.css, so the
 * first paint is already still.
 */
export function AiChatFabButton({ className = "" }: { className?: string }) {
  const { open, toggleChat } = useAiChat();
  const reducedMotion = useReducedMotion();
  return (
    <button
      type="button"
      aria-label="Ask FinVerse AI"
      aria-expanded={open}
      aria-controls="global-ai-chat"
      onClick={toggleChat}
      className={`fv-ai-fab${reducedMotion ? " fv-ai-fab-static" : ""} ${className}`}
    >
      <span aria-hidden="true" className="fv-ai-fab-ring" />
      <Icon name="bulb" className="size-5" />
    </button>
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
      })
      .catch(() => {
        if (!cancelled) setGuest(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
      // focus on <body> — then the FAB itself is the trigger to
      // return to (only one renders at a time: header, landing
      // header, or floating).
      const trigger = lastTriggerRef.current;
      if (trigger && trigger !== document.body && document.contains(trigger)) {
        trigger.focus();
      } else {
        document
          .querySelector<HTMLButtonElement>(
            'button[aria-label="Ask FinVerse AI"]',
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
  // Routes without a header carry the floating trigger; app routes
  // have the header button and the landing page its own header one.
  const showFixedFab = !isAppRoute(pathname ?? "") && pathname !== "/";

  return (
    <>
      {showFixedFab && (
        <div className="fixed top-3 right-3 z-50">
          <AiChatFabButton />
        </div>
      )}
      <aside
        id="global-ai-chat"
        role="dialog"
        aria-modal="false"
        aria-label="Ask FinVerse AI"
        aria-hidden={!open}
        className={`fv-ai-sidebar${open ? " fv-ai-sidebar-open" : ""}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-fv-hairline px-4 py-3">
          <p className="min-w-0 font-mono text-[11px] leading-5 font-medium tracking-[0.08em] text-fv-muted uppercase">
            {contextLine}
          </p>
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
            <AiChat guest={guest} suggestions={questions} prefill={prefill} />
          )}
        </div>
      </aside>
    </>
  );
}
