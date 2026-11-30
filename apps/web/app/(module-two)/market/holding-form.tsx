"use client";

import { useState } from "react";
import { Modal } from "../../(module-one)/dashboard/modal";
import { activityError } from "../../(module-one)/dashboard/use-activity";
import { todayIst } from "../../../lib/market";
import { formatPrice } from "../../../lib/market";
import {
  holdingReviewFacts,
  ReviewReceipt,
  ReviewStep,
  savedId,
  type SavedRecord,
} from "../../(module-one)/dashboard/review-step";

export type HoldingFormData = {
  symbol: string;
  quantity: number;
  buyPrice: number;
  buyDate: string;
  currency: string;
  name?: string;
  sector?: string;
};

const CURRENCIES = [
  { code: "INR", label: "INR: Indian rupee (₹)" },
  { code: "USD", label: "USD: US dollar ($)" },
] as const;

function currencySymbol(currency: string) {
  return currency === "USD" ? "$" : "₹";
}

export function HoldingForm({
  title,
  submitLabel,
  initial,
  lockSymbol = false,
  skipReview = false,
  onSubmit,
  onClose,
}: {
  title: string;
  submitLabel: string;
  initial: Partial<HoldingFormData>;
  lockSymbol?: boolean;
  /**
   * The stock page stages the holding and shows its own review step
   * (current position, after-adding, share of portfolio), so the
   * form's built-in review is skipped there — one review, not two.
   */
  skipReview?: boolean;
  onSubmit: (data: HoldingFormData) => Promise<SavedRecord>;
  onClose: () => void;
}) {
  // IST-pinned "today": the UTC date runs a day behind IST between
  // 00:00 and 05:30, so a UTC today would reject a legitimate IST-today
  // purchase late at night.
  const today = todayIst();
  const [symbol, setSymbol] = useState(initial.symbol ?? "");
  const [name, setName] = useState(initial.name ?? "");
  const [sector, setSector] = useState(initial.sector ?? "");
  const [currency, setCurrency] = useState(initial.currency ?? "INR");
  const [quantity, setQuantity] = useState(
    initial.quantity === undefined ? "" : String(initial.quantity),
  );
  const [buyPrice, setBuyPrice] = useState(
    initial.buyPrice === undefined ? "" : String(initial.buyPrice),
  );
  const [buyDate, setBuyDate] = useState(initial.buyDate ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Phase 4: submit opens the review step; only Confirm saves. The
  // receipt then shows the saved holding's id as the reference.
  const [pending, setPending] = useState<HoldingFormData | null>(null);
  const [receipt, setReceipt] = useState<{
    reference?: string;
    data: HoldingFormData;
  } | null>(null);

  async function confirmSave() {
    if (!pending || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await onSubmit(pending);
      setReceipt({ reference: savedId(result), data: pending });
      setPending(null);
    } catch (caught) {
      setError(activityError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const quantityValue = Number(quantity);
    const buyPriceValue = Number(buyPrice);
    if (!symbol.trim()) {
      setError("Enter a symbol, for example RELIANCE.NS.");
      return;
    }
    if (!Number.isFinite(quantityValue) || quantityValue <= 0) {
      setError("Quantity must be greater than zero.");
      return;
    }
    if (!Number.isFinite(buyPriceValue) || buyPriceValue <= 0) {
      setError("Buy price must be greater than zero.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(buyDate) || buyDate > today) {
      setError("Buy date must be a valid date, not in the future.");
      return;
    }
    const data: HoldingFormData = {
      symbol: symbol.trim().toUpperCase(),
      quantity: quantityValue,
      buyPrice: buyPriceValue,
      buyDate,
      currency,
      name: name.trim() || undefined,
      sector: sector.trim() || undefined,
    };
    if (skipReview) {
      setBusy(true);
      try {
        await onSubmit(data);
        onClose();
      } catch (caught) {
        setError(activityError(caught));
        setBusy(false);
      }
      return;
    }
    // Phase 4: the form only builds the holding; Confirm on the
    // review step is what saves it.
    setPending(data);
  }

  return (
    <Modal title={title} onClose={onClose} busy={busy}>
      {receipt ? (
        <ReviewReceipt
          reference={receipt.reference}
          summary={`${receipt.data.symbol} (${receipt.data.quantity} × ${formatPrice(receipt.data.buyPrice, receipt.data.currency)}) ${submitLabel === "Add holding" ? "added" : "saved"}.`}
          onDone={onClose}
        />
      ) : pending ? (
        <ReviewStep
          title="Review this holding"
          intro="Check every detail before saving. Change anything that is wrong."
          facts={holdingReviewFacts(pending).map((fact) => ({
            ...fact,
            onChange: () => {
              setError("");
              setPending(null);
            },
          }))}
          confirmLabel={submitLabel}
          onConfirm={() => void confirmSave()}
          onBack={() => {
            setError("");
            setPending(null);
          }}
          saving={busy}
          error={error}
        />
      ) : (
        <form className="dash-form" onSubmit={submit}>
          <label>
            Symbol
            <input
              className="dash-input"
              value={symbol}
              onChange={(event) => setSymbol(event.target.value.toUpperCase())}

              maxLength={20}
              readOnly={lockSymbol}
              autoFocus={!lockSymbol}
              aria-describedby="holding-symbol-help"
            />
            <span id="holding-symbol-help" className="text-xs text-dash-muted">
              NSE symbols end in .NS, BSE in .BO. For example RELIANCE.NS or
              TCS.NS.
            </span>
          </label>
          <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
            <label>
              Quantity
              <input
                className="dash-input"
                type="number"
                min="0"
                step="0.0001"
                inputMode="decimal"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </label>
            <label>
              Average purchase cost ({currencySymbol(currency)})
              <input
                className="dash-input"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={buyPrice}
                onChange={(event) => setBuyPrice(event.target.value)}
              />
            </label>
          </div>
          <label>
            Currency
            <select
              className="dash-input"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              aria-describedby="holding-currency-help"
            >
              {CURRENCIES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
            <span
              id="holding-currency-help"
              className="text-xs text-dash-muted"
            >
              The currency your purchase cost is in. Gains and portfolio totals
              are shown in each holding&apos;s own currency.
            </span>
          </label>
          <label>
            Buy date
            <input
              className="dash-input"
              type="date"
              max={today}
              value={buyDate}
              onChange={(event) => setBuyDate(event.target.value)}
            />
          </label>
          <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
            <label>
              Company name <span className="text-dash-muted">(optional)</span>
              <input
                className="dash-input"
                value={name}
                onChange={(event) => setName(event.target.value)}

                maxLength={120}
              />
            </label>
            <label>
              Sector <span className="text-dash-muted">(optional)</span>
              <input
                className="dash-input"
                value={sector}
                onChange={(event) => setSector(event.target.value)}

                maxLength={80}
              />
            </label>
          </div>
          {error && (
            <p role="alert" className="text-sm text-dash-red">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="dash-small-button"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button type="submit" className="dash-primary" disabled={busy}>
              {busy ? "Saving…" : submitLabel}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
