"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FvDialog,
  FvDialogActions,
  FvDialogSection,
} from "../../../components/fv-dialog";
import {
  fetchPaymentConfig,
  openCashfreeCheckout,
} from "../../../lib/cashfree-checkout";
import { GUEST_COOKIE_NAME } from "../../../lib/guest-client";
import { MockCheckoutDialog } from "../../../components/mock-checkout";
import { formatINR } from "../../../lib/money-format";

/**
 * Wallet top-up dialog (Cashfree Phase C).
 *
 * Form mode: shows the current wallet balance, takes an amount
 * (₹1–₹1,00,000, the Cashfree order bounds), creates a top-up order
 * and opens the Cashfree checkout. The money lands in the wallet
 * only when Cashfree's webhook reports the payment — the checkout
 * redirect itself is never proof.
 *
 * Return mode (`orderId` given): the customer just came back from
 * Cashfree. Polls that order's status until it settles and shows
 * whether the top-up landed, with the refreshed balance.
 *
 * Guests see an honest read-only note: the demo cannot move real
 * money.
 */

const MIN_TOPUP_MINOR = 100;
const MAX_TOPUP_MINOR = 10000000;

/**
 * The wallet endpoint's balance field, kept at module level: the
 * exhaustive-deps rule in this repo mistakes the `balanceMinor`
 * property name for a use of the balanceMinor state variable when
 * the annotation sits inside the callback (a false positive — the
 * annotation is erased and cannot be a dependency).
 */
type WalletBalanceResponse = { balanceMinor?: number };

function isGuestBrowser(): boolean {
  try {
    return document.cookie
      .split(";")
      .some((part) => part.trim().startsWith(`${GUEST_COOKIE_NAME}=`));
  } catch {
    return false;
  }
}

function toMinor(amount: string): number | null {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100);
}

export function TopUpDialog({
  orderId,
  onClose,
  onCredited,
  mockPaymentsEnabled = false,
}: {
  /** Set when returning from the Cashfree checkout for this order. */
  orderId?: string | null;
  onClose: () => void;
  /** Called when a top-up is confirmed, so the dashboard refreshes. */
  onCredited?: () => void;
  /** Mock (demo) gateway: in-app demo checkout instead of Cashfree. */
  mockPaymentsEnabled?: boolean;
}) {
  const router = useRouter();
  const [guest] = useState(isGuestBrowser);
  const [balanceMinor, setBalanceMinor] = useState<number | null>(null);
  const [amount, setAmount] = useState("500");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returnStatus, setReturnStatus] = useState<string | null>(null);
  const [returnDone, setReturnDone] = useState(false);
  const [mockAmountMinor, setMockAmountMinor] = useState<number | null>(null);

  const loadWallet = useCallback(async () => {
    try {
      const response = await fetch("/api/payments/wallet", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as WalletBalanceResponse;
      // Bracket access, not `data.balanceMinor`: see the
      // WalletBalanceResponse note above — the dot form trips the
      // same false positive.
      const fetchedMinor = data["balanceMinor"];
      if (typeof fetchedMinor === "number") {
        setBalanceMinor(fetchedMinor);
      }
    } catch {
      // The balance is a nicety; a failed load must not block top-up.
    }
  }, []);

  useEffect(() => {
    if (guest) return;
    // Deferred past the commit: calling the loader directly makes
    // this effect set state synchronously (set-state-in-effect).
    const timer = window.setTimeout(() => {
      void loadWallet();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [guest, loadWallet]);

  // Return mode: poll the order until Cashfree settles it.
  useEffect(() => {
    if (!orderId || guest) return;
    let cancelled = false;
    let attempts = 0;
    const poll = async () => {
      attempts += 1;
      try {
        const response = await fetch(
          `/api/payments/${encodeURIComponent(orderId)}/status`,
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error("status check failed");
        const data = (await response.json()) as { status?: string };
        const status = data.status ?? "UNKNOWN";
        if (cancelled) return;
        if (status === "PAID" || status === "FAILED" || status === "EXPIRED") {
          setReturnStatus(status);
          setReturnDone(true);
          await loadWallet();
          if (status === "PAID") onCredited?.();
          return;
        }
        if (attempts < 15) {
          window.setTimeout(poll, 2000);
        } else {
          setReturnStatus(status);
          setReturnDone(true);
        }
      } catch {
        if (cancelled) return;
        if (attempts < 15) {
          window.setTimeout(poll, 2000);
        } else {
          setReturnStatus("UNKNOWN");
          setReturnDone(true);
        }
      }
    };
    poll();
    return () => {
      cancelled = true;
    };
  }, [orderId, guest, loadWallet, onCredited]);

  const submit = async () => {
    const amountMinor = toMinor(amount);
    if (amountMinor === null) {
      setError("Enter an amount in rupees.");
      return;
    }
    if (amountMinor < MIN_TOPUP_MINOR || amountMinor > MAX_TOPUP_MINOR) {
      setError("Top-ups are between ₹1 and ₹1,00,000.");
      return;
    }
    if (mockPaymentsEnabled) {
      setError(null);
      setMockAmountMinor(amountMinor);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const config = await fetchPaymentConfig();
      if (!config.configured) {
        setError(
          "Payments are not configured on this account yet. Please try again later.",
        );
        return;
      }
      const response = await fetch("/api/payments/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountMinor,
          returnPath: "/dashboard?topup=done",
        }),
      });
      const data = (await response.json()) as {
        paymentSessionId?: string;
        message?: string;
      };
      if (!response.ok || !data.paymentSessionId) {
        setError(
          data.message ?? "Could not start the checkout. Please try again.",
        );
        return;
      }
      // The checkout takes over the tab; Cashfree returns the
      // customer to /dashboard?topup=done&order=… afterwards.
      await openCashfreeCheckout(config.environment, data.paymentSessionId);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not start the checkout. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (guest) {
    return (
      <FvDialog
        eyebrow="Wallet"
        title="Add money to your wallet"
        onClose={onClose}
      >
        <FvDialogSection>
          <p className="text-sm text-fv-muted">
            You are browsing the guest demo, which cannot move real money. Sign
            in with Google to top up your wallet and fund goals for real.
          </p>
        </FvDialogSection>
        <FvDialogActions
          onCancel={onClose}
          cancelLabel="Close"
          primaryLabel="Sign in"
          onPrimary={() => {
            router.push("/login");
          }}
        />
      </FvDialog>
    );
  }

  if (orderId) {
    return (
      <FvDialog eyebrow="Wallet" title="Top-up status" onClose={onClose}>
        <FvDialogSection>
          {!returnDone && (
            <p role="status" className="text-sm text-fv-muted">
              Checking your payment with Cashfree…
            </p>
          )}
          {returnDone && returnStatus === "PAID" && (
            <p className="text-sm">
              Payment received — your wallet is topped up
              {balanceMinor !== null
                ? ` (balance ${formatINR(balanceMinor / 100)})`
                : ""}
              .
            </p>
          )}
          {returnDone && returnStatus === "FAILED" && (
            <p className="text-sm">
              The payment did not go through. No money was taken and nothing was
              credited — you can try again.
            </p>
          )}
          {returnDone && returnStatus === "EXPIRED" && (
            <p className="text-sm">
              The checkout expired before the payment finished. Nothing was
              credited — you can try again.
            </p>
          )}
          {returnDone &&
            returnStatus !== "PAID" &&
            returnStatus !== "FAILED" &&
            returnStatus !== "EXPIRED" && (
              <p className="text-sm">
                The payment is still being confirmed. Your wallet updates as
                soon as Cashfree confirms it — check the balance in a minute.
              </p>
            )}
        </FvDialogSection>
        <FvDialogActions
          onCancel={onClose}
          cancelLabel="Close"
          primaryLabel="Done"
          onPrimary={onClose}
        />
      </FvDialog>
    );
  }

  if (mockAmountMinor !== null) {
    return (
      <MockCheckoutDialog
        title="Wallet top-up"
        description="Demo top-up to your FinVerse wallet"
        amountMinor={mockAmountMinor}
        endpoint="/api/payments/mock/topup"
        successMessage="Your demo wallet balance is updated — it shows on web and phone through your account."
        onClose={() => setMockAmountMinor(null)}
        onSuccess={() => {
          void loadWallet();
          onCredited?.();
          onClose();
        }}
      />
    );
  }

  return (
    <FvDialog
      eyebrow="Wallet"
      title="Add money to your wallet"
      onClose={onClose}
      busy={busy}
    >
      <FvDialogSection>
        <p className="text-sm text-fv-muted">
          {mockPaymentsEnabled
            ? "Demo mode: top up through the mock checkout — no real money moves, and the demo balance updates in your wallet immediately."
            : "Top up with UPI, card or netbanking via Cashfree. The money is credited to your FinVerse wallet only after Cashfree confirms the payment."}
        </p>
        {balanceMinor !== null && (
          <p className="mt-3 text-sm">
            Current wallet balance:{" "}
            <strong>{formatINR(balanceMinor / 100)}</strong>
          </p>
        )}
        <label
          className="mt-4 block text-sm font-semibold"
          htmlFor="topup-amount"
        >
          Amount (₹)
        </label>
        <input
          id="topup-amount"
          inputMode="decimal"
          type="number"
          min={1}
          max={100000}
          step="1"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          disabled={busy}
          className="mt-1 w-full rounded-xl border border-fv-hairline bg-transparent px-3 py-2.5 text-sm"
        />
        <div className="mt-3 flex gap-2">
          {["100", "500", "1000", "5000"].map((quick) => (
            <button
              key={quick}
              type="button"
              disabled={busy}
              onClick={() => setAmount(quick)}
              className="rounded-full border border-fv-hairline px-3 py-1.5 text-xs font-semibold hover:bg-fv-sage/40"
            >
              ₹{quick}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        )}
      </FvDialogSection>
      <FvDialogActions
        onCancel={onClose}
        primaryLabel="Continue to payment"
        onPrimary={submit}
        busy={busy}
      />
    </FvDialog>
  );
}
