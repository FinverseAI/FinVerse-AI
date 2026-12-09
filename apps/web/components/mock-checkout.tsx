"use client";

import { useRef, useState } from "react";
import { FvDialog, FvDialogActions, FvDialogSection } from "./fv-dialog";
import { formatINR } from "../lib/money-format";
import { MOCK_METHODS, type MockPaymentMethod } from "../lib/mock-payments";

/**
 * Mock (demo) checkout — shown INSTEAD of the Cashfree checkout only
 * when the server passes mockPaymentsEnabled (MOCK_PAYMENTS_ENABLED).
 *
 * It looks and flows like a real gateway checkout (method tabs,
 * processing state, success state) and records a real PAID order in
 * Neon through the backend mock endpoints, so the wallet / goal /
 * bill / Pro state updates everywhere. But it is labelled demo on
 * every surface and no real money moves: the method fields are
 * cosmetic demo values — nothing typed here is sent or stored, only
 * the amount, purpose reference and method label reach the backend.
 */

export type MockCheckoutResult = {
  orderId?: string;
  subscriptionId?: string;
  status?: string;
  demo?: boolean;
  duplicate?: boolean;
  balanceMinor?: number;
  message?: string;
};

type Phase = "form" | "processing" | "success" | "error";

const PROCESSING_MS = 1500;

export function MockCheckoutDialog({
  title,
  description,
  amountMinor,
  endpoint,
  body,
  successMessage,
  onSuccess,
  onClose,
}: {
  /** What is being paid for, e.g. "Wallet top-up". */
  title: string;
  description?: string;
  amountMinor: number;
  /** Backend mock endpoint, e.g. /api/payments/mock/topup. */
  endpoint: string;
  /** Extra JSON fields for the endpoint (amountMinor/method added). */
  body?: Record<string, unknown>;
  successMessage: string;
  onSuccess: (result: MockCheckoutResult) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<MockPaymentMethod>("UPI");
  const [phase, setPhase] = useState<Phase>("form");
  const [error, setError] = useState("");
  const [result, setResult] = useState<MockCheckoutResult | null>(null);
  // One idempotency key per checkout intent: a retry after a failure
  // replays safely instead of double-crediting.
  const idempotencyKey = useRef<string | null>(null);

  const amountLabel = formatINR(amountMinor / 100);

  async function pay() {
    if (!idempotencyKey.current) {
      idempotencyKey.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `mock-${Date.now()}`;
    }
    setPhase("processing");
    setError("");
    const started = Date.now();
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": idempotencyKey.current,
        },
        body: JSON.stringify({ ...body, amountMinor, method }),
      });
      const data = (await response
        .json()
        .catch(() => ({}))) as MockCheckoutResult;
      // Hold the processing state briefly, like a real gateway
      // confirming with the bank — never instant, never fake-long.
      const elapsed = Date.now() - started;
      if (elapsed < PROCESSING_MS) {
        await new Promise((resolve) =>
          window.setTimeout(resolve, PROCESSING_MS - elapsed),
        );
      }
      if (!response.ok) {
        setError(
          data.message ?? "The demo payment could not be recorded. Try again.",
        );
        setPhase("error");
        return;
      }
      setResult(data);
      setPhase("success");
    } catch {
      setError("Could not reach the demo payment service. Try again.");
      setPhase("error");
    }
  }

  if (phase === "success") {
    return (
      <FvDialog
        eyebrow="Demo checkout"
        title="Payment successful"
        onClose={onClose}
      >
        <FvDialogSection>
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-fv-volt text-lg font-bold text-[#122d28]"
            >
              ✓
            </span>
            <div>
              <p className="text-sm font-semibold">
                {amountLabel} · {title}
              </p>
              <p className="mt-1 text-sm text-fv-muted">{successMessage}</p>
              <p className="mt-2 text-xs font-semibold tracking-wide text-fv-muted uppercase">
                Demo payment — no real money was charged
              </p>
              {result?.orderId && (
                <p className="mt-1 font-mono text-xs text-fv-muted">
                  Demo order {result.orderId}
                </p>
              )}
              {result?.subscriptionId && (
                <p className="mt-1 font-mono text-xs text-fv-muted">
                  Demo subscription {result.subscriptionId}
                </p>
              )}
            </div>
          </div>
        </FvDialogSection>
        <FvDialogActions
          onCancel={onClose}
          cancelLabel="Close"
          primaryLabel="Done"
          onPrimary={() => {
            if (result) onSuccess(result);
            onClose();
          }}
        />
      </FvDialog>
    );
  }

  return (
    <FvDialog
      eyebrow="Demo checkout"
      title={title}
      onClose={onClose}
      busy={phase === "processing"}
    >
      <FvDialogSection>
        <p
          role="note"
          className="rounded-xl bg-fv-sage/40 px-3 py-2.5 text-sm font-semibold"
        >
          Demo payment — no real money will be charged.
        </p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs tracking-wide text-fv-muted uppercase">
              Paying FinVerse
            </p>
            {description && (
              <p className="mt-1 text-sm text-fv-muted">{description}</p>
            )}
          </div>
          <p className="font-fv-serif text-3xl font-bold tracking-tight">
            {amountLabel}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Demo payment method"
          className="mt-5 flex gap-2"
        >
          {MOCK_METHODS.map((item) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={method === item.id}
              type="button"
              disabled={phase === "processing"}
              onClick={() => setMethod(item.id)}
              className={
                method === item.id
                  ? "rounded-full bg-fv-ink px-4 py-2 text-sm font-semibold text-fv-canvas"
                  : "rounded-full border border-fv-hairline px-4 py-2 text-sm font-semibold hover:bg-fv-sage/40"
              }
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-3">
          {method === "UPI" && (
            <label className="block text-sm font-semibold">
              UPI ID
              <input
                className="mt-1 w-full rounded-xl border border-fv-hairline bg-transparent px-3 py-2.5 text-sm font-normal"
                defaultValue="demo@okfinverse"
                autoComplete="off"
                disabled={phase === "processing"}
              />
            </label>
          )}
          {method === "CARD" && (
            <>
              <label className="block text-sm font-semibold">
                Card number
                <input
                  className="mt-1 w-full rounded-xl border border-fv-hairline bg-transparent px-3 py-2.5 text-sm font-normal"
                  defaultValue="4242 4242 4242 4242"
                  inputMode="numeric"
                  autoComplete="off"
                  disabled={phase === "processing"}
                />
              </label>
              <div className="flex gap-3">
                <label className="block flex-1 text-sm font-semibold">
                  Expiry
                  <input
                    className="mt-1 w-full rounded-xl border border-fv-hairline bg-transparent px-3 py-2.5 text-sm font-normal"
                    defaultValue="12/30"
                    autoComplete="off"
                    disabled={phase === "processing"}
                  />
                </label>
                <label className="block flex-1 text-sm font-semibold">
                  CVV
                  <input
                    className="mt-1 w-full rounded-xl border border-fv-hairline bg-transparent px-3 py-2.5 text-sm font-normal"
                    type="password"
                    defaultValue="123"
                    autoComplete="off"
                    disabled={phase === "processing"}
                  />
                </label>
              </div>
            </>
          )}
          {method === "NETBANKING" && (
            <label className="block text-sm font-semibold">
              Bank
              <select
                className="mt-1 w-full rounded-xl border border-fv-hairline bg-transparent px-3 py-2.5 text-sm font-normal"
                defaultValue="demo"
                disabled={phase === "processing"}
              >
                <option value="demo">Demo Bank</option>
                <option value="sbi">State Bank of India</option>
                <option value="hdfc">HDFC Bank</option>
                <option value="icici">ICICI Bank</option>
              </select>
            </label>
          )}
          <p className="text-xs text-fv-muted">
            Demo fields only — nothing you type here is sent or stored.
          </p>
        </div>

        {phase === "processing" && (
          <p role="status" className="mt-4 text-sm text-fv-muted">
            Processing demo payment… confirming with the demo gateway.
          </p>
        )}
        {phase === "error" && error && (
          <p role="alert" className="mt-4 text-sm text-fv-loss">
            {error}
          </p>
        )}
      </FvDialogSection>
      <FvDialogActions
        onCancel={() => {
          if (phase !== "processing") onClose();
        }}
        cancelLabel="Cancel"
        primaryLabel={
          phase === "processing"
            ? "Processing…"
            : phase === "error"
              ? `Retry demo payment · ${amountLabel}`
              : `Pay ${amountLabel} (Demo)`
        }
        onPrimary={() => void pay()}
        primaryDisabled={phase === "processing"}
      />
    </FvDialog>
  );
}

/** Small visible "Demo" tag for history / billing rows. */
export function DemoTag() {
  return (
    <span className="ml-2 rounded-full bg-fv-sage/50 px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase">
      Demo
    </span>
  );
}
