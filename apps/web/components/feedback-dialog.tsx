"use client";

/**
 * Week 5 (21 Dec 2026): "Send feedback" for the closed beta. Opened from
 * the account menu. Sends the text, an optional 1-5 rating and the page
 * it came from (the path only) to /api/feedback.
 */
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useToast } from "../lib/toast";
import { FvDialog, FvDialogActions } from "./fv-dialog";
import { useGuest } from "./guest";

const MAX = 2000;
const RATINGS = [
  { value: 1, label: "Poor" },
  { value: 2, label: "Weak" },
  { value: 3, label: "Okay" },
  { value: 4, label: "Good" },
  { value: 5, label: "Great" },
];

export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const pathname = usePathname();
  const guest = useGuest();
  const { toast } = useToast();
  const [message, setMessage] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = message.trim();

  async function send() {
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ message: text, rating, page: pathname }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: unknown;
        } | null;
        throw new Error(
          typeof body?.message === "string"
            ? body.message
            : "Couldn't send your feedback. Please try again.",
        );
      }
      toast({ message: "Thanks, your feedback was sent.", tone: "info" });
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Couldn't send your feedback. Please try again.",
      );
      setBusy(false);
    }
  }

  return (
    <FvDialog
      eyebrow="Beta"
      title="Send feedback"
      onClose={onClose}
      busy={busy}
      footer={
        guest ? undefined : (
          <FvDialogActions
            onCancel={onClose}
            primaryLabel="Send feedback"
            onPrimary={() => void send()}
            primaryDisabled={!text}
            busy={busy}
          />
        )
      }
    >
      {guest ? (
        <p className="text-sm text-fv-muted">
          The demo saves nothing, so it can&apos;t send feedback. Create an
          account to join the beta and tell us what you think.
        </p>
      ) : (
        <div className="space-y-4">
          <fieldset>
            <legend className="text-sm font-semibold text-fv-ink">
              How is FinVerse working for you?{" "}
              <span className="font-normal text-fv-muted">(optional)</span>
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {RATINGS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={rating === option.value}
                  onClick={() =>
                    setRating((current) =>
                      current === option.value ? null : option.value,
                    )
                  }
                  className="min-h-11 rounded-full border border-fv-hairline px-4 text-sm text-fv-ink hover:bg-fv-sage/40 aria-pressed:border-fv-ink aria-pressed:bg-fv-sage/60 aria-pressed:font-semibold"
                >
                  {option.value} · {option.label}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <label
              htmlFor="feedback-message"
              className="text-sm font-semibold text-fv-ink"
            >
              What worked, what didn&apos;t, or what&apos;s missing?
            </label>
            <textarea
              id="feedback-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={5}
              maxLength={MAX}
              aria-describedby="feedback-hint"
              className="mt-2 w-full resize-y rounded-2xl border border-fv-hairline bg-fv-paper px-3 py-2 text-sm text-fv-ink placeholder:text-fv-muted"
              placeholder="For example: I couldn't find where to change a bill's due date."
            />
            <p id="feedback-hint" className="mt-1 text-xs text-fv-muted">
              We also save which page you&apos;re on ({pathname}). Please
              don&apos;t include passwords or account numbers. {message.length}/
              {MAX}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-fv-ink">
              {error}
            </p>
          )}
        </div>
      )}
    </FvDialog>
  );
}
