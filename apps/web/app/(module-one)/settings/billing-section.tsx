"use client";

import { useCallback, useEffect, useState } from "react";
import {
  openCashfreeSubscriptionCheckout,
  type PaymentConfig,
} from "../../../lib/cashfree-checkout";
import { formatINR } from "../../../lib/money-format";
import { PRO_FEATURES } from "../../../lib/pro";
import { useGuest } from "../../../components/guest";
import { TopUpDialog } from "../dashboard/topup-dialog";
import { DemoTag, MockCheckoutDialog } from "../../../components/mock-checkout";

/**
 * Settings → Billing (Cashfree Phases B/C/E).
 *
 * - Wallet: balance + recent entries, "Add money" opens the real
 *   top-up dialog (Cashfree checkout; credited only on webhook).
 * - Pro subscription: the plan card (price comes from the Cashfree
 *   Plan, never from this code). When no plan is configured the
 *   section says so honestly and refuses to subscribe — no made-up
 *   price, no fake subscription. Subscribe opens the Cashfree
 *   mandate checkout (`subscriptionsCheckout`); Cancel calls the
 *   manage API. The status shown here is reconciled live on every
 *   load, because Cashfree does not replay subscription webhooks.
 * - Billing history: orders, payments, refunds, payouts, charges.
 * - Refunds: request (PENDING only) then an explicit confirm step
 *   that executes it at Cashfree and reverses the money in Postgres.
 * - Reimbursements: wallet-funded Payouts directTransfer to a bank
 *   account or UPI. When Payouts is not activated on the account
 *   the endpoint fails honestly instead of faking success.
 *
 * Guests see the honest read-only note: the demo cannot move money.
 */

type WalletResponse = {
  balanceMinor: number;
  entries: Array<{
    id: string;
    kind: string;
    amountMinor: number;
    note: string | null;
    createdAt: string;
  }>;
};

type SubscriptionStatus = {
  proConfigured: boolean;
  proPlanId: string | null;
  subscription: {
    subscriptionId: string;
    planId: string;
    planAmountMinor: number | null;
    status: string;
    createdAt: string;
    cancelledAt: string | null;
    demo?: boolean;
  } | null;
};

type HistoryResponse = {
  orders: Array<{
    orderId: string;
    amountMinor: number;
    currency: string;
    purpose: string;
    status: string;
    createdAt: string;
    demo?: boolean;
  }>;
  payments: Array<{
    id: string;
    orderId: string;
    amountMinor: number;
    status: string;
    method: string | null;
    createdAt: string;
    demo?: boolean;
  }>;
  refunds: Array<{
    id: string;
    refundId: string;
    paymentId: string;
    amountMinor: number;
    status: string;
    createdAt: string;
  }>;
  payouts: Array<{
    id: string;
    transferId: string;
    cfReferenceId: string | null;
    amountMinor: number;
    mode: string;
    beneName: string;
    status: string;
    createdAt: string;
  }>;
};

async function readJson<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function BillingSection({
  mockPaymentsEnabled = false,
}: {
  mockPaymentsEnabled?: boolean;
}) {
  const isGuest = useGuest();
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [wallet, setWallet] = useState<WalletResponse | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionStatus | null>(
    null,
  );
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [mockSubscribeOpen, setMockSubscribeOpen] = useState(false);
  const [subBusy, setSubBusy] = useState(false);
  const [subError, setSubError] = useState("");
  const [subNotice, setSubNotice] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [refundPaymentId, setRefundPaymentId] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundMessage, setRefundMessage] = useState("");
  const [pendingRefundId, setPendingRefundId] = useState<string | null>(null);
  const [reimburseAmount, setReimburseAmount] = useState("");
  const [reimburseMode, setReimburseMode] = useState("upi");
  const [reimburseName, setReimburseName] = useState("");
  const [reimburseVpa, setReimburseVpa] = useState("");
  const [reimburseAccount, setReimburseAccount] = useState("");
  const [reimburseIfsc, setReimburseIfsc] = useState("");
  const [reimburseBusy, setReimburseBusy] = useState(false);
  const [reimburseMessage, setReimburseMessage] = useState("");

  const refresh = useCallback(async () => {
    const [nextConfig, nextWallet, nextSub, nextHistory] = await Promise.all([
      readJson<PaymentConfig>("/api/payments/config"),
      readJson<WalletResponse>("/api/payments/wallet"),
      readJson<SubscriptionStatus>("/api/payments/subscription/status"),
      readJson<HistoryResponse>("/api/payments/history"),
    ]);
    setConfig(nextConfig);
    setWallet(nextWallet);
    setSubscription(nextSub);
    setHistory(nextHistory);
    if (!nextConfig && !nextWallet && !nextSub && !nextHistory) {
      setError("Billing could not be loaded. Please try again.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Deferred past the commit: calling refresh() directly makes
    // this effect set state synchronously (set-state-in-effect —
    // the rule traces into the loader). The timer is cleared on
    // unmount, so a fast navigation never loads at all.
    const timer = window.setTimeout(() => {
      refresh()
        .catch(() => {
          if (!cancelled) setError("Billing could not be loaded.");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [refresh]);

  const subscribe = async () => {
    setSubBusy(true);
    setSubError("");
    setSubNotice("");
    try {
      const response = await fetch("/api/payments/subscription/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const created = (await response.json()) as {
        subscriptionSessionId?: string;
        message?: string;
      };
      if (!response.ok || !created.subscriptionSessionId) {
        // The honest unconfigured state: 503 "Pro pricing is not
        // configured yet" — no made-up price, no fake subscription.
        setSubError(
          created.message ??
            "Could not start the subscription. Please try again.",
        );
        return;
      }
      const mode = config?.environment ?? "production";
      await openCashfreeSubscriptionCheckout(
        mode,
        created.subscriptionSessionId,
      );
    } catch (caught) {
      setSubError(
        caught instanceof Error
          ? caught.message
          : "Could not start the subscription. Please try again.",
      );
    } finally {
      setSubBusy(false);
    }
  };

  const cancelSubscription = async () => {
    setSubBusy(true);
    setSubError("");
    try {
      const response = await fetch("/api/payments/subscription/cancel", {
        method: "POST",
      });
      const data = (await response.json()) as { message?: string };
      if (!response.ok) {
        setSubError(data.message ?? "Could not cancel the subscription.");
        return;
      }
      setSubNotice("Your Pro subscription is cancelled.");
      setConfirmCancel(false);
      await refresh();
    } catch {
      setSubError("Could not cancel the subscription. Please try again.");
    } finally {
      setSubBusy(false);
    }
  };

  const requestRefund = async () => {
    if (!refundPaymentId.trim()) {
      setRefundMessage("Pick a payment from the history below first.");
      return;
    }
    setRefundBusy(true);
    setRefundMessage("");
    try {
      const response = await fetch("/api/payments/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentId: refundPaymentId.trim(),
          ...(refundAmount
            ? { amountMinor: Math.round(Number(refundAmount) * 100) }
            : {}),
        }),
      });
      const data = (await response.json()) as {
        refundId?: string;
        message?: string;
      };
      if (!response.ok || !data.refundId) {
        setRefundMessage(
          data.message ?? "Could not request the refund. Please try again.",
        );
        return;
      }
      setPendingRefundId(data.refundId);
      setRefundMessage(
        `Refund ${data.refundId} is PENDING — nothing has moved yet. Confirm below to execute it at Cashfree.`,
      );
      await refresh();
    } catch {
      setRefundMessage("Could not request the refund. Please try again.");
    } finally {
      setRefundBusy(false);
    }
  };

  const confirmRefund = async () => {
    if (!pendingRefundId) return;
    setRefundBusy(true);
    try {
      const response = await fetch(
        `/api/payments/refunds/${encodeURIComponent(pendingRefundId)}/confirm`,
        { method: "POST" },
      );
      const data = (await response.json()) as {
        status?: string;
        message?: string;
      };
      if (!response.ok) {
        setRefundMessage(
          data.message ?? "Could not confirm the refund. Please try again.",
        );
        return;
      }
      setRefundMessage(
        `Refund ${data.status ?? "submitted"} — the money reversal is applied in FinVerse.`,
      );
      setPendingRefundId(null);
      await refresh();
    } catch {
      setRefundMessage("Could not confirm the refund. Please try again.");
    } finally {
      setRefundBusy(false);
    }
  };

  const reimburse = async () => {
    const amountMinor = Math.round(Number(reimburseAmount) * 100);
    if (!Number.isFinite(amountMinor) || amountMinor < 200) {
      setReimburseMessage("Reimbursements start at ₹2.");
      return;
    }
    if (!reimburseName.trim()) {
      setReimburseMessage("Enter the beneficiary's name.");
      return;
    }
    setReimburseBusy(true);
    setReimburseMessage("");
    try {
      const response = await fetch("/api/payments/reimburse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountMinor,
          mode: reimburseMode,
          beneName: reimburseName.trim(),
          ...(reimburseMode === "upi"
            ? { beneVpa: reimburseVpa.trim() }
            : {
                beneAccount: reimburseAccount.trim(),
                beneIfsc: reimburseIfsc.trim().toUpperCase(),
              }),
        }),
      });
      const data = (await response.json()) as {
        transferId?: string;
        status?: string;
        message?: string;
      };
      if (!response.ok || !data.transferId) {
        setReimburseMessage(
          data.message ?? "Could not send the reimbursement. Please try again.",
        );
        return;
      }
      setReimburseMessage(
        `Reimbursement ${data.status ?? "submitted"} — transfer ${data.transferId}.`,
      );
      await refresh();
    } catch {
      setReimburseMessage(
        "Could not send the reimbursement. Please try again.",
      );
    } finally {
      setReimburseBusy(false);
    }
  };

  if (isGuest) {
    return (
      <>
        <h2 id="billing-heading" className="fv-section-title">
          Billing
        </h2>
        <p className="mt-3 text-sm leading-6 text-dash-muted">
          You are browsing the guest demo, which cannot move real money. Sign in
          with Google to manage your wallet, Pro subscription, refunds and
          reimbursements.
        </p>
      </>
    );
  }

  const sub = subscription?.subscription ?? null;
  // Demo payments are never refundable — no real money was charged.
  const paidPayments = (history?.payments ?? []).filter(
    (payment) => payment.status === "SUCCESS" && !payment.demo,
  );

  return (
    <>
      <h2 id="billing-heading" className="fv-section-title">
        Billing
      </h2>
      {loading && (
        <p role="status" className="mt-3 text-sm text-dash-muted">
          Loading billing…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-fv-loss">
          {error}
        </p>
      )}

      {/* Wallet */}
      <div className="mt-5 border-t border-fv-hairline pt-4">
        <h3 className="text-sm font-semibold">Wallet</h3>
        <p className="mt-1 text-sm text-dash-muted">
          Balance:{" "}
          <strong>{wallet ? formatINR(wallet.balanceMinor / 100) : "—"}</strong>
          {" · "}
          {mockPaymentsEnabled
            ? "Demo mode: top-ups are mock payments — no real money moves, the demo balance is tracked in this ledger."
            : "Top-ups sit in the merchant settlement account; this ledger tracks how much of it is still yours to spend."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="dash-small-button"
            onClick={() => setTopUpOpen(true)}
          >
            Add money
          </button>
        </div>
        {wallet && wallet.entries.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {wallet.entries.slice(0, 5).map((entry) => (
              <li key={entry.id} className="flex justify-between gap-2">
                <span className="text-dash-muted">
                  {entry.kind.replaceAll("_", " ").toLowerCase()}
                  {entry.note ? ` · ${entry.note}` : ""}
                  {entry.note?.includes("Demo") && <DemoTag />}
                </span>
                <span className="font-mono">
                  {entry.amountMinor >= 0 ? "+" : ""}
                  {formatINR(entry.amountMinor / 100)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Pro subscription */}
      <div className="mt-5 border-t border-fv-hairline pt-4">
        <h3 className="text-sm font-semibold">Pro subscription</h3>
        {sub ? (
          <>
            <p className="mt-1 text-sm text-dash-muted">
              Status: <strong>{sub.status}</strong>
              {sub.demo && <DemoTag />}
              {sub.planAmountMinor !== null &&
                ` · ${formatINR(sub.planAmountMinor / 100)} per cycle`}
              {sub.planId ? ` · plan ${sub.planId}` : ""}
            </p>
            {sub.demo && (
              <p className="mt-1 text-sm text-dash-muted">
                Demo Pro — activated through the mock checkout. No real money
                was charged and no mandate exists.
              </p>
            )}
            {sub.status === "ACTIVE" && !confirmCancel && (
              <button
                type="button"
                className="dash-small-button mt-3 !border-dash-red/60 !text-dash-red"
                onClick={() => setConfirmCancel(true)}
              >
                Cancel Pro
              </button>
            )}
            {confirmCancel && (
              <div className="mt-3">
                <p className="text-sm font-medium">
                  Cancel your Pro subscription? The mandate stops and AI explain
                  locks again.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="dash-small-button !border-dash-red/60 !text-dash-red"
                    disabled={subBusy}
                    onClick={() => void cancelSubscription()}
                  >
                    {subBusy ? "Cancelling…" : "Yes, cancel Pro"}
                  </button>
                  <button
                    type="button"
                    className="dash-small-button"
                    onClick={() => setConfirmCancel(false)}
                  >
                    Keep Pro
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-dash-muted">
              No Pro subscription. Pro includes:
            </p>
            <ul className="mt-1 list-disc pl-5 text-sm text-dash-muted">
              {PRO_FEATURES.map((feature) => (
                <li key={feature}>{feature}</li>
              ))}
            </ul>
            {mockPaymentsEnabled ? (
              <>
                <p className="mt-2 text-sm font-semibold">
                  {formatINR((config?.demoProPlan?.amountMinor ?? 9900) / 100)}{" "}
                  / month
                  <DemoTag />
                </p>
                <p className="mt-1 text-sm text-dash-muted">
                  Demo mode: subscribe through the mock checkout — Pro activates
                  in your account, no real money is charged.
                </p>
                <button
                  type="button"
                  className="dash-small-button mt-3"
                  disabled={subBusy}
                  onClick={() => setMockSubscribeOpen(true)}
                >
                  Subscribe to Pro (Demo) —{" "}
                  {formatINR((config?.demoProPlan?.amountMinor ?? 9900) / 100)}
                  /month
                </button>
              </>
            ) : subscription && !subscription.proConfigured ? (
              <p className="mt-2 text-sm text-dash-muted">
                Pro pricing is not configured yet — the Pro plan has to be
                created in the Cashfree dashboard first. Until then there is
                nothing to subscribe to, and AI explain stays open to everyone.
              </p>
            ) : (
              <>
                {/* The price is read live from the Cashfree Plan
                  (config.proPlan) — never hard-coded here. FinVerse Pro
                  is ₹99/month (decided by Vivek, 5 Dec 2026). When the
                  plan could not be loaded, no price is shown: checkout
                  still shows the amount, but this page never guesses. */}
                {config?.proPlan?.amountMinor !== null &&
                config?.proPlan?.amountMinor !== undefined ? (
                  <p className="mt-2 text-sm font-semibold">
                    {formatINR(config.proPlan.amountMinor / 100)}
                    {config.proPlan.intervalType === "MONTH" &&
                    (config.proPlan.intervals ?? 1) === 1
                      ? " / month"
                      : " per cycle"}
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-dash-muted">
                    Pro plan is configured — its price could not be loaded right
                    now. Checkout will show the amount before you pay.
                  </p>
                )}
                <button
                  type="button"
                  className="dash-small-button mt-3"
                  disabled={subBusy}
                  onClick={() => void subscribe()}
                >
                  {subBusy
                    ? "Opening checkout…"
                    : config?.proPlan?.amountMinor !== null &&
                        config?.proPlan?.amountMinor !== undefined
                      ? `Subscribe to Pro — ${formatINR(config.proPlan.amountMinor / 100)}/month`
                      : "Subscribe to Pro"}
                </button>
              </>
            )}
          </>
        )}
        {subError && (
          <p role="alert" className="mt-2 text-sm text-fv-loss">
            {subError}
          </p>
        )}
        {subNotice && (
          <p role="status" className="mt-2 text-sm text-dash-muted">
            {subNotice}
          </p>
        )}
      </div>

      {/* Billing history */}
      <div className="mt-5 border-t border-fv-hairline pt-4">
        <h3 className="text-sm font-semibold">Billing history</h3>
        {!history || history.orders.length === 0 ? (
          <p className="mt-1 text-sm text-dash-muted">
            No payments yet — top-ups, goal funding and bill funds will appear
            here.
          </p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {history.orders.slice(0, 8).map((order) => (
              <li key={order.orderId} className="flex justify-between gap-2">
                <span className="text-dash-muted">
                  {order.purpose.replaceAll("_", " ")} · {order.status}
                  {order.demo && <DemoTag />}
                </span>
                <span className="font-mono">
                  {formatINR(order.amountMinor / 100)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {history && history.refunds.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm">
            {history.refunds.map((refund) => (
              <li key={refund.id} className="flex justify-between gap-2">
                <span className="text-dash-muted">
                  Refund · {refund.status}
                </span>
                <span className="font-mono">
                  {formatINR(refund.amountMinor / 100)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {history && history.payouts.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm">
            {history.payouts.map((payout) => (
              <li key={payout.id} className="flex justify-between gap-2">
                <span className="text-dash-muted">
                  Reimbursement to {payout.beneName} · {payout.status}
                </span>
                <span className="font-mono">
                  {formatINR(payout.amountMinor / 100)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Refunds */}
      <div className="mt-5 border-t border-fv-hairline pt-4">
        <h3 className="text-sm font-semibold">Refunds</h3>
        <p className="mt-1 text-sm text-dash-muted">
          Requesting a refund only creates a PENDING record — nothing moves
          until you confirm it, and confirming reverses the wallet credit, goal
          contribution or bill fund it came from.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm text-dash-muted">
            Payment
            <select
              className="fv-input mt-1 block"
              value={refundPaymentId}
              onChange={(event) => setRefundPaymentId(event.target.value)}
            >
              <option value="">Choose a payment…</option>
              {paidPayments.map((payment) => (
                <option key={payment.id} value={payment.id}>
                  {formatINR(payment.amountMinor / 100)} ·{" "}
                  {payment.method ?? "payment"} ·{" "}
                  {new Date(payment.createdAt).toLocaleDateString("en-IN")}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-dash-muted">
            Amount (₹, blank = full)
            <input
              className="fv-input mt-1 block w-32"
              type="number"
              min={1}
              step="0.01"
              value={refundAmount}
              onChange={(event) => setRefundAmount(event.target.value)}
              placeholder="Full amount"
            />
          </label>
          <button
            type="button"
            className="dash-small-button"
            disabled={refundBusy || paidPayments.length === 0}
            onClick={() => void requestRefund()}
          >
            Request refund
          </button>
          {pendingRefundId && (
            <button
              type="button"
              className="dash-small-button !border-dash-red/60 !text-dash-red"
              disabled={refundBusy}
              onClick={() => void confirmRefund()}
            >
              Confirm refund — send it to Cashfree
            </button>
          )}
        </div>
        {refundMessage && (
          <p role="status" className="mt-2 text-sm text-dash-muted">
            {refundMessage}
          </p>
        )}
      </div>

      {/* Reimbursements */}
      <div className="mt-5 border-t border-fv-hairline pt-4">
        <h3 className="text-sm font-semibold">Reimbursements</h3>
        {config && !config.payoutsConfigured ? (
          <p className="mt-1 text-sm text-dash-muted">
            Payouts are not activated on this Cashfree account yet, so
            reimbursements are unavailable. They need the payout credentials and
            IP whitelisting in the Cashfree payout dashboard.
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-dash-muted">
              Send money from your wallet to a bank account or UPI — funded by
              your wallet balance, sent via Cashfree Payouts. Minimum ₹2.
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="text-sm text-dash-muted">
                Amount (₹)
                <input
                  className="fv-input mt-1 block w-28"
                  type="number"
                  min={2}
                  step="0.01"
                  required
                  value={reimburseAmount}
                  onChange={(event) => setReimburseAmount(event.target.value)}
                />
              </label>
              <label className="text-sm text-dash-muted">
                Mode
                <select
                  className="fv-input mt-1 block"
                  value={reimburseMode}
                  onChange={(event) => setReimburseMode(event.target.value)}
                >
                  <option value="upi">UPI</option>
                  <option value="imps">IMPS</option>
                  <option value="neft">NEFT</option>
                  <option value="rtgs">RTGS</option>
                  <option value="banktransfer">Bank transfer</option>
                </select>
              </label>
              <label className="text-sm text-dash-muted">
                Beneficiary name
                <input
                  className="fv-input mt-1 block w-40"
                  value={reimburseName}
                  onChange={(event) => setReimburseName(event.target.value)}
                  placeholder="Full name"
                />
              </label>
              {reimburseMode === "upi" ? (
                <label className="text-sm text-dash-muted">
                  UPI ID
                  <input
                    className="fv-input mt-1 block w-44"
                    value={reimburseVpa}
                    onChange={(event) => setReimburseVpa(event.target.value)}
                    placeholder="name@upi"
                  />
                </label>
              ) : (
                <>
                  <label className="text-sm text-dash-muted">
                    Account number
                    <input
                      className="fv-input mt-1 block w-44"
                      inputMode="numeric"
                      value={reimburseAccount}
                      onChange={(event) =>
                        setReimburseAccount(event.target.value)
                      }
                    />
                  </label>
                  <label className="text-sm text-dash-muted">
                    IFSC
                    <input
                      className="fv-input mt-1 block w-32"
                      value={reimburseIfsc}
                      onChange={(event) => setReimburseIfsc(event.target.value)}
                      placeholder="SBIN0001234"
                    />
                  </label>
                </>
              )}
              <button
                type="button"
                className="dash-small-button"
                disabled={reimburseBusy}
                onClick={() => void reimburse()}
              >
                {reimburseBusy ? "Sending…" : "Send reimbursement"}
              </button>
            </div>
            {reimburseMessage && (
              <p role="status" className="mt-2 text-sm text-dash-muted">
                {reimburseMessage}
              </p>
            )}
          </>
        )}
      </div>

      {topUpOpen && (
        <TopUpDialog
          mockPaymentsEnabled={mockPaymentsEnabled}
          onClose={() => setTopUpOpen(false)}
          onCredited={() => void refresh()}
        />
      )}
      {mockSubscribeOpen && (
        <MockCheckoutDialog
          title="FinVerse Pro"
          description="Demo Pro subscription — monthly"
          amountMinor={config?.demoProPlan?.amountMinor ?? 9900}
          endpoint="/api/payments/mock/subscription"
          successMessage="Pro is active on your account (demo). It shows in Billing on web and phone."
          onClose={() => setMockSubscribeOpen(false)}
          onSuccess={() => {
            setSubNotice("Demo Pro is active — no real money was charged.");
            void refresh();
          }}
        />
      )}
    </>
  );
}
