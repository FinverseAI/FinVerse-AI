"use client";

/**
 * Phase 1 — Forest & Volt shell: the one shared dialog template
 * (plan v1.0 §6). Serif title, mono eyebrow, hairline sections, one
 * volt primary, ghost Cancel. Money moves keep their Velto review step
 * — the existing ReviewStep renders inside this template, it is not
 * rebuilt here. Built on the dashboard Modal (focus trap, Esc,
 * backdrop close); the template only adds the FinVerse header/footer.
 */
import type { ReactNode } from "react";
import { Modal } from "../app/(module-one)/dashboard/modal";

export function FvDialog({
  eyebrow,
  title,
  onClose,
  busy = false,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Modal title={title} eyebrow={eyebrow} onClose={onClose} busy={busy}>
      {children}
      {footer && (
        <div className="mt-6 border-t border-fv-hairline pt-5">{footer}</div>
      )}
    </Modal>
  );
}

/** A hairline-separated section inside a dialog. */
export function FvDialogSection({ children }: { children: ReactNode }) {
  return (
    <div className="mt-5 border-t border-fv-hairline pt-5 first:mt-0 first:border-t-0 first:pt-0">
      {children}
    </div>
  );
}

/**
 * The template footer: ghost Cancel + one volt primary. The primary is
 * the only volt element in the dialog.
 */
export function FvDialogActions({
  onCancel,
  cancelLabel = "Cancel",
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  busy = false,
}: {
  onCancel: () => void;
  cancelLabel?: string;
  primaryLabel: string;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  busy?: boolean;
}) {
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className="inline-flex min-h-11 items-center justify-center rounded-full border border-fv-hairline bg-transparent px-5 py-2.5 text-xs font-semibold text-fv-ink transition-colors hover:bg-fv-sage/40"
      >
        {cancelLabel}
      </button>
      <button
        type="button"
        onClick={onPrimary}
        disabled={primaryDisabled || busy}
        className="fv-on-volt inline-flex min-h-11 items-center justify-center rounded-full bg-fv-volt px-5 py-2.5 text-xs font-bold transition-colors hover:brightness-95"
      >
        {busy ? "Saving…" : primaryLabel}
      </button>
    </div>
  );
}
