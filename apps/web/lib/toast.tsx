"use client";

/**
 * Toast + undo system (revamp item 92). One toast style, one position
 * (bottom right), every mutation confirms with an Undo action for
 * 5 seconds; undo restores the exact record via the caller's callback.
 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

type ToastInput = {
  message: string;
  /** Label for the undo action; when omitted the toast has no action. */
  undoLabel?: string;
  onUndo?: () => void;
  /** "error" toasts name the cause and offer a retry via undoLabel. */
  tone?: "info" | "error";
  /** How long it stays, in ms (default 5000). Longer for a real choice. */
  durationMs?: number;
};

type ToastItem = ToastInput & { id: number };

type ToastApi = {
  toast: (input: ToastInput) => void;
  /** Convenience: a delete confirmation with a working Undo. */
  toastUndo: (message: string, onUndo: () => void) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastInput) => {
      const id = nextId.current++;
      setToasts((current) => [...current.slice(-2), { ...input, id }]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), input.durationMs ?? 5000),
      );
    },
    [dismiss],
  );

  const toastUndo = useCallback(
    (message: string, onUndo: () => void) => {
      toast({ message, undoLabel: "Undo", onUndo });
    },
    [toast],
  );

  const api = useMemo(() => ({ toast, toastUndo }), [toast, toastUndo]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Bottom-24/28 clears the floating pill nav (desktop) and the
          bottom tab bar (mobile) — toasts never cover navigation. */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-24 z-[90] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 md:bottom-28"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role="status"
            className="fv-motion-reveal pointer-events-auto flex items-center gap-3 rounded-2xl border border-fv-hairline bg-fv-paper px-3.5 py-3 text-sm text-fv-ink shadow-[0_16px_40px_rgba(18,45,40,0.18)]"
          >
            <span
              aria-hidden="true"
              className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                item.tone === "error"
                  ? "bg-fv-loss/10 text-fv-loss"
                  : "fv-on-volt bg-fv-volt"
              }`}
            >
              {item.tone === "error" ? "!" : "✓"}
            </span>
            <span className="min-w-0 flex-1 leading-5">{item.message}</span>
            {item.onUndo && item.undoLabel && (
              <button
                type="button"
                onClick={() => {
                  item.onUndo?.();
                  dismiss(item.id);
                }}
                className="shrink-0 font-semibold text-fv-ink underline decoration-fv-volt decoration-2 underline-offset-2 hover:text-fv-ink"
              >
                {item.undoLabel}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(item.id)}
              className="shrink-0 text-fv-muted hover:text-fv-ink"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside ToastProvider");
  return api;
}
