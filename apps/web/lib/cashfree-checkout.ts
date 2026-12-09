/**
 * Cashfree.js v3 checkout helper (Phases B/C/D).
 *
 * The Cashfree PG checkout runs in Cashfree's hosted page via their
 * JS SDK: load the script once, build the SDK object with the mode
 * from GET /api/payments/config (never hardcode sandbox/production),
 * then open the checkout with the payment_session_id the backend
 * returned. The payment result is NEVER trusted from the checkout
 * redirect — the backend marks the order PAID only when Cashfree's
 * webhook (or a live status fetch) says so.
 *
 * SDK docs: https://www.cashfree.com/docs/payments/online/web-checkout
 * (v3 loader: https://sdk.cashfree.com/js/v3/cashfree.js).
 */

declare global {
  interface Window {
    Cashfree?: (options: { mode: "sandbox" | "production" }) => {
      checkout: (options: {
        paymentSessionId: string;
        redirectTarget?: "_self" | "_blank" | "_top";
      }) => Promise<unknown>;
      /** Subscription (mandate) checkout — same SDK, separate method. */
      subscriptionsCheckout?: (options: {
        subscriptionSessionId: string;
        redirectTarget?: "_self" | "_blank" | "_top";
      }) => Promise<unknown>;
    };
  }
}

const SDK_URL = "https://sdk.cashfree.com/js/v3/cashfree.js";

let sdkPromise: Promise<void> | null = null;

/** Load the Cashfree.js v3 script once; resolves when `window.Cashfree` exists. */
export function loadCashfreeSdk(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Cashfree checkout needs a browser."));
  }
  if (window.Cashfree) return Promise.resolve();
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.onload = () => {
      if (window.Cashfree) resolve();
      else reject(new Error("Cashfree checkout failed to load."));
    };
    script.onerror = () =>
      reject(new Error("Cashfree checkout failed to load."));
    document.head.appendChild(script);
  });
  sdkPromise.catch(() => {
    sdkPromise = null;
  });
  return sdkPromise;
}

export type CashfreeMode = "sandbox" | "production";

/**
 * Open the Cashfree checkout for a payment session id. The mode is
 * read from the server config first — the caller passes it in.
 * Resolves when the checkout opens; the payment outcome arrives
 * via the return URL + the backend webhook, never here.
 */
export async function openCashfreeCheckout(
  mode: CashfreeMode,
  paymentSessionId: string,
): Promise<void> {
  await loadCashfreeSdk();
  const cashfree = window.Cashfree?.({ mode });
  if (!cashfree) {
    throw new Error("Cashfree checkout failed to load.");
  }
  await cashfree.checkout({
    paymentSessionId,
    redirectTarget: "_self",
  });
}

/**
 * Open the Cashfree SUBSCRIPTION checkout for a mandate. The v3 SDK
 * exposes this as a separate method, `subscriptionsCheckout`, taking
 * the `subscription_session_id` from Create Subscription — the
 * payment `checkout()` method does not accept it. The mandate's
 * outcome arrives via the return URL + the subscription webhook /
 * reconciliation, never here.
 */
export async function openCashfreeSubscriptionCheckout(
  mode: CashfreeMode,
  subscriptionSessionId: string,
): Promise<void> {
  await loadCashfreeSdk();
  const cashfree = window.Cashfree?.({ mode });
  if (!cashfree?.subscriptionsCheckout) {
    throw new Error(
      "Cashfree subscription checkout is unavailable in the loaded SDK.",
    );
  }
  await cashfree.subscriptionsCheckout({
    subscriptionSessionId,
    redirectTarget: "_self",
  });
}

/** The public payment config (no secrets) — mode + feature flags. */
/**
 * The Cashfree Plan behind Pro, read live from Cashfree by the
 * backend (GET /pg/plans/{plan_id}) — the single source of the Pro
 * price. FinVerse Pro is ₹99/month (decided by Vivek, 5 Dec 2026);
 * `amountMinor` is 9900 when the dashboard plan says so. Null when
 * no plan is configured, or when the plan could not be fetched —
 * the UI then never shows a price it did not read from Cashfree.
 */
export interface ProPlan {
  planId: string;
  planName: string | null;
  planType: string | null;
  currency: string;
  /** Recurring charge per cycle, in minor units (₹99 → 9900). */
  amountMinor: number | null;
  intervalType: string | null;
  intervals: number | null;
  status: string | null;
}

export interface PaymentConfig {
  configured: boolean;
  environment: "sandbox" | "production";
  proConfigured: boolean;
  payoutsConfigured: boolean;
  proPlan: ProPlan | null;
  /** Mock (demo) gateway flag from the backend (default false). */
  mockPaymentsEnabled?: boolean;
  /** Demo Pro price, present only in demo mode. */
  demoProPlan?: {
    amountMinor: number;
    currency: string;
    intervalType: string;
    intervals: number;
    demo: boolean;
  } | null;
}

export async function fetchPaymentConfig(): Promise<PaymentConfig> {
  const response = await fetch("/api/payments/config", {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("Could not load the payment configuration.");
  }
  return (await response.json()) as PaymentConfig;
}
