"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "./ui";

export function Modal({
  title,
  eyebrow,
  onClose,
  children,
  busy = false,
}: {
  title: string;
  /** Mono eyebrow above the title — the Phase 1 dialog template. */
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element?.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-busy={busy}
      className="dashboard glass-dialog fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto border p-6 text-fv-ink sm:p-8"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const dialog = event.currentTarget;
        const stops = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            "a[href], button, input, select, textarea, summary, iframe, [contenteditable=true], [tabindex]",
          ),
        ).filter(
          (item) =>
            item.tabIndex >= 0 &&
            !item.matches(":disabled") &&
            item.getClientRects().length > 0,
        );
        const first = stops[0];
        const last = stops.at(-1);
        const focused = document.activeElement;
        if (!first || !last) {
          event.preventDefault();
        } else if (
          !stops.includes(focused as HTMLElement) ||
          (event.shiftKey ? focused === first : focused === last)
        ) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            onClose();
        }
      }}
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1.5 font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
              {eyebrow}
            </p>
          )}
          <h2
            id={titleId}
            className={
              eyebrow
                ? "font-fv-serif text-2xl leading-tight text-fv-ink"
                : "text-base font-semibold"
            }
          >
            {title}
          </h2>
        </div>
        <button
          type="button"
          className="grid size-9 shrink-0 place-items-center rounded-full border border-fv-hairline text-fv-muted transition-colors hover:text-fv-ink"
          onClick={onClose}
          disabled={busy}
          aria-label="Close dialog"
        >
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
