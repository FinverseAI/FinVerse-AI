"use client";

import { useState } from "react";
import Link from "next/link";
import {
  transactionCategories,
  type Transaction,
} from "../(module-one)/dashboard/data";
import { Money } from "../../lib/money";
import { FvDialog } from "../../components/fv-dialog";
import { FvVoltButton } from "../../components/fv-money";
import {
  ActivityApiError,
  activityError,
  activityRequest,
} from "../(module-one)/dashboard/use-activity";
import {
  loadLocalRules,
  matchRule,
  newRuleId,
  saveLocalRules,
  type CategoryRule,
} from "../../lib/category-rules";
import { useSubmitKey, type SubmitOptions } from "../../lib/idempotency.ts";

type TxInput = Omit<Transaction, "id">;

/**
 * Transaction detail drawer (item 85): merchant, amount, date,
 * editable category, split across categories, duplicate, and delete
 * with a confirm step. A split saves as two linked records (the
 * original, reduced, plus a new one for the second part) — the API
 * has no split primitive.
 */
export default function TransactionDrawer({
  transaction,
  rules,
  onClose,
  onUpdate,
  onDuplicate,
  onDelete,
  onSplit,
}: {
  transaction: Transaction;
  rules: CategoryRule[];
  onClose: () => void;
  onUpdate: (id: string, input: TxInput) => Promise<void>;
  onDuplicate: (input: TxInput, options?: SubmitOptions) => Promise<void>;
  onDelete: (id: string, input: TxInput) => Promise<void>;
  onSplit: (
    id: string,
    first: TxInput,
    second: TxInput,
    options?: SubmitOptions,
  ) => Promise<void>;
}) {
  const [category, setCategory] = useState(transaction.category);
  const [name, setName] = useState(transaction.name);
  const [amount, setAmount] = useState(Math.abs(transaction.amount));
  const [date, setDate] = useState(transaction.date);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [splitMode, setSplitMode] = useState(false);
  // B44 — one idempotency key per create intent (duplicate / split's
  // second part), minted on first use and reset once it lands, so a
  // double-click before React re-renders with busy=true still sends
  // the same key (see lib/idempotency.ts).
  const duplicateKey = useSubmitKey();
  const splitKey = useSubmitKey();
  const [splitFirst, setSplitFirst] = useState(
    Math.round(Math.abs(transaction.amount) / 2),
  );
  const [splitCategory, setSplitCategory] = useState(
    transactionCategories.find((option) => option !== transaction.category) ??
      "Others",
  );
  const [ruleNotice, setRuleNotice] = useState("");

  const sign = transaction.amount < 0 ? -1 : 1;
  const rule = matchRule(rules, transaction.name);
  const ruleApplied = rule !== null && transaction.category === rule.category;

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (caught: unknown) {
      setError(activityError(caught));
    } finally {
      setBusy(false);
    }
  }

  function currentInput(): TxInput {
    return {
      name: name.trim() || transaction.name,
      category,
      amount: sign * Math.abs(amount),
      date,
    };
  }

  async function saveSplit() {
    const firstAmount = Math.min(splitFirst, Math.abs(transaction.amount));
    const secondAmount = Math.abs(transaction.amount) - firstAmount;
    if (firstAmount <= 0 || secondAmount <= 0) {
      setError(
        "Split both parts above ₹0 — the two parts must add up to the original amount.",
      );
      return;
    }
    await run(async () => {
      await onSplit(
        transaction.id,
        { ...currentInput(), amount: sign * firstAmount },
        {
          name: `${name.trim() || transaction.name} (split)`,
          category: splitCategory,
          amount: sign * secondAmount,
          date,
        },
        { idempotencyKey: splitKey.key() },
      );
      splitKey.reset();
    });
  }

  async function createRule() {
    const merchant = transaction.name.trim();
    if (!merchant) return;
    const existing = loadLocalRules();
    if (
      existing.some(
        (entry) => entry.merchant.toLowerCase() === merchant.toLowerCase(),
      )
    ) {
      setRuleNotice("A rule for this merchant already exists.");
      return;
    }
    // Server first: the Rules page reads the server list, so a rule
    // created here must live there — saving a second local copy would
    // leave one the Rules page can never see or delete. The created
    // server rule (with its server id) is mirrored to this device so
    // the transactions list can still show the "Rule applied" tag,
    // which reads local rules. Only when the server save fails
    // (offline, or the read-only guest demo) does the rule fall back
    // to a device-local copy.
    try {
      const created = await activityRequest<CategoryRule>(
        "/api/transactions/rules",
        {
          method: "POST",
          body: JSON.stringify({
            merchant,
            category,
          }),
        },
      );
      saveLocalRules([...existing, created]);
      setRuleNotice(
        `Rule saved: always categorise ${merchant} as ${category}. Manage it on the Rules page.`,
      );
    } catch (error) {
      // A 409 means the server already has this merchant — don't stack
      // a local copy on top of it.
      if (error instanceof ActivityApiError && error.status === 409) {
        setRuleNotice("A rule for this merchant already exists.");
        return;
      }
      const next: CategoryRule = {
        id: newRuleId(),
        merchant,
        category,
        createdAt: new Date().toISOString(),
      };
      saveLocalRules([...existing, next]);
      setRuleNotice(
        `Rule saved on this device: always categorise ${merchant} as ${category}. Manage it on the Rules page.`,
      );
    }
  }

  return (
    <FvDialog eyebrow="Transactions" title="Transaction" onClose={onClose}>
      <div className="space-y-4">
        <div>
          <p className="font-mono text-2xl font-semibold">
            {transaction.amount < 0 ? "−" : "+"}
            {<Money value={Math.abs(transaction.amount)} />}
          </p>
          <p className="mt-1 text-xs text-fv-muted">
            {new Date(`${transaction.date}T12:00:00`).toLocaleDateString(
              "en-IN",
              { day: "numeric", month: "long", year: "numeric" },
            )}
            {" · "}
            {transaction.amount < 0 ? "Money out" : "Money in"}
          </p>
        </div>
        {ruleApplied && rule && (
          <p className="rounded-lg border border-fv-hairline bg-fv-canvas px-3 py-2 text-sm text-fv-muted">
            Rule applied: “{rule.merchant}” is always categorised as{" "}
            {rule.category}.{" "}
            <Link className="text-fv-ink" href="/transactions/rules">
              Manage rules
            </Link>
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-fv-muted">
            Merchant
            <input
              className="fv-input mt-1 block w-full"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
            />
          </label>
          <label className="text-sm text-fv-muted">
            Amount (₹)
            <input
              className="fv-input mt-1 block w-full font-mono"
              type="number"
              min={0.01}
              step={0.01}
              value={amount}
              onChange={(event) => setAmount(Number(event.target.value))}
            />
          </label>
          <label className="text-sm text-fv-muted">
            Category
            <select
              className="fv-input mt-1 block w-full"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {transactionCategories.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-fv-muted">
            Date
            <input
              className="fv-input mt-1 block w-full"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
        </div>
        {error && (
          <p role="alert" className="text-sm leading-6 text-fv-loss">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm leading-6 text-fv-muted">
            {notice}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <FvVoltButton
            disabled={busy}
            onClick={() =>
              run(async () => {
                await onUpdate(transaction.id, currentInput());
              })
            }
          >
            {busy ? "Saving…" : "Save changes"}
          </FvVoltButton>
          <button
            type="button"
            className="dash-small-button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await onDuplicate(
                  {
                    ...currentInput(),
                    name: `${name.trim() || transaction.name} (copy)`,
                  },
                  { idempotencyKey: duplicateKey.key() },
                );
                duplicateKey.reset();
                setNotice("Duplicated as a new transaction.");
              })
            }
          >
            Duplicate
          </button>
          <button
            type="button"
            className="dash-small-button"
            disabled={busy}
            onClick={() => setSplitMode((current) => !current)}
            aria-expanded={splitMode}
          >
            {splitMode ? "Hide split" : "Split"}
          </button>
          <button
            type="button"
            className="dash-small-button"
            disabled={busy}
            onClick={() => {
              if (confirmDelete) {
                run(async () => {
                  await onDelete(transaction.id, currentInput());
                });
              } else {
                setConfirmDelete(true);
              }
            }}
          >
            {confirmDelete ? "Confirm delete" : "Delete"}
          </button>
          {confirmDelete && (
            <button
              type="button"
              className="dash-small-button"
              onClick={() => setConfirmDelete(false)}
            >
              Cancel delete
            </button>
          )}
        </div>
        {confirmDelete && (
          <p className="text-sm text-fv-muted">
            Deleting removes this transaction from spending analysis too. You
            get 5 seconds to undo after it is gone.
          </p>
        )}
        <button
          type="button"
          className="dash-small-button"
          disabled={busy}
          onClick={createRule}
        >
          Always categorise “{transaction.name}” as {category}
        </button>
        {ruleNotice && (
          <p role="status" className="text-sm leading-6 text-fv-muted">
            {ruleNotice}
          </p>
        )}
        {splitMode && (
          <div className="space-y-3 border-t border-fv-hairline pt-4">
            <p className="text-xl font-medium">
              Split {<Money value={Math.abs(transaction.amount)} />} across two
              categories
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm text-fv-muted">
                First part (₹) · {category}
                <input
                  className="fv-input mt-1 block w-full font-mono"
                  type="number"
                  min={0.01}
                  step={0.01}
                  value={splitFirst}
                  onChange={(event) =>
                    setSplitFirst(Number(event.target.value))
                  }
                />
              </label>
              <label className="text-sm text-fv-muted">
                Second part category ·{" "}
                {
                  <Money
                    value={Math.max(
                      0,
                      Math.abs(transaction.amount) - splitFirst,
                    )}
                  />
                }
                <select
                  className="fv-input mt-1 block w-full"
                  value={splitCategory}
                  onChange={(event) => setSplitCategory(event.target.value)}
                >
                  {transactionCategories
                    .filter((option) => option !== category)
                    .map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <p className="text-sm text-fv-muted">
              The two parts always add up to{" "}
              {<Money value={Math.abs(transaction.amount)} />}. The second part
              is saved as a linked transaction named “
              {name.trim() || transaction.name} (split)”.
            </p>
            <button
              type="button"
              className="dash-small-button"
              disabled={busy}
              onClick={saveSplit}
            >
              Save split
            </button>
          </div>
        )}
      </div>
    </FvDialog>
  );
}
