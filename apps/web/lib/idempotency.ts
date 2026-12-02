/**
 * B44 — one idempotency key per submit intent.
 *
 * The forwarder (lib/api-server.ts) forwards an incoming
 * `x-idempotency-key` to the backend, which dedupes POST creates on
 * it (activity.service.ts); when the UI sends no key the forwarder
 * mints a fresh UUID per request, so a double-click or a retry after
 * a timeout creates the record twice. The fix is UI-side: each form
 * mints ONE key for its submit intent (a ref, created on first
 * submit) and reuses it across retries and double-clicks, then resets
 * it once the intent completes, so the next submit gets a fresh key.
 *
 * The submit button stays disabled while saving (the first line of
 * defence); the key is the backstop for the click that lands before
 * React re-renders with `saving=true`.
 */

import { useRef } from "react";

export type SubmitOptions = {
  /** Stable per submit intent; reused across retries of the same intent. */
  idempotencyKey?: string;
};

/** A UUID for the key. crypto.randomUUID exists in browsers and Node. */
export function mintIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  // Fallback for environments without crypto.randomUUID: still unique
  // enough per intent (timestamp + 64 bits of randomness).
  const random = () =>
    Math.floor(Math.random() * 0xffffffff)
      .toString(16)
      .padStart(8, "0");
  return `${random()}-${random().slice(0, 4)}-4${random().slice(0, 3)}-${random().slice(0, 4)}-${random()}${random()}`;
}

/** Header object for a create POST; empty when there is no key. */
export function idempotencyHeaders(key?: string): Record<string, string> {
  return key ? { "x-idempotency-key": key } : {};
}

/**
 * Per-form-instance submit key. `key()` mints on first call and
 * returns the same key until `reset()` — call `key()` when the
 * submit intent starts (e.g. when the review step opens) and
 * `reset()` when the intent completes or is abandoned, so the next
 * submit mints a fresh key.
 */
export function useSubmitKey(): {
  key: () => string;
  reset: () => void;
} {
  const ref = useRef<string | null>(null);
  return {
    key: () => {
      if (ref.current === null) ref.current = mintIdempotencyKey();
      return ref.current;
    },
    reset: () => {
      ref.current = null;
    },
  };
}
