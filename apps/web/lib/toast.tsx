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
        setTimeout(() => dismiss(id), 5000),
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
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-16 z-[90] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 md:bottom-12"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role="status"
            className={`pointer-events-auto flex items-center gap-3 rounded-lg border px-3.5 py-3 text-sm shadow-[0_16px_40px_rgba(0,0,0,0.35)] ${
              item.tone === "error"
                ? "border-dash-red/40 bg-dash-surface text-dash-text"
                : "border-dash-border bg-dash-surface text-dash-text"
            }`}
          >
            <span className="min-w-0 flex-1 leading-5">{item.message}</span>
            {item.onUndo && item.undoLabel && (
              <button
                type="button"
                onClick={() => {
                  item.onUndo?.();
                  dismiss(item.id);
                }}
                className="shrink-0 font-semibold text-dash-accent hover:underline"
              >
                {item.undoLabel}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(item.id)}
              className="shrink-0 text-dash-muted hover:text-dash-text"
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
