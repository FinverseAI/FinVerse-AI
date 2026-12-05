"use client";

import { useEffect, useState } from "react";
import type { AuthUser } from "../../../auth/types";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { transactionCategories } from "../../(module-one)/dashboard/data";
import AppShell from "../../(module-one)/dashboard/app-shell";
import { activityRequest } from "../../(module-one)/dashboard/use-activity";
import {
  loadLocalRules,
  newRuleId,
  RULES_API_PATH,
  saveLocalRules,
  type CategoryRule,
} from "../../../lib/category-rules";

/**
 * Categorisation rules (item 88). The server rules store is live:
 * the page reads the server list and bulk-saves edits with PUT; when
 * the server cannot be reached (or in the guest demo) it falls back
 * to rules stored on this device (localStorage) and says so plainly.
 * Rules apply going forward only and never rewrite history.
 */
export default function RulesView({
  user,
  initialTheme = "light",
  prefillMerchant = "",
  prefillCategory = "",
}: {
  user?: AuthUser;
  initialTheme?: WorkspaceTheme;
  prefillMerchant?: string;
  prefillCategory?: string;
}) {
  const [rules, setRules] = useState<CategoryRule[]>([]);
  const [source, setSource] = useState<"loading" | "server" | "local">(
    "loading",
  );
  const [merchant, setMerchant] = useState(prefillMerchant);
  const [category, setCategory] = useState(
    prefillCategory && transactionCategories.includes(prefillCategory)
      ? prefillCategory
      : "Food & Dining",
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    activityRequest<CategoryRule[]>(RULES_API_PATH)
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data)) {
          setRules(data);
          setSource("server");
        } else {
          setRules(loadLocalRules());
          setSource("local");
        }
      })
      .catch(() => {
        if (!active) return;
        setRules(loadLocalRules());
        setSource("local");
      });
    return () => {
      active = false;
    };
  }, []);

  function persist(next: CategoryRule[]) {
    setRules(next);
    if (source !== "server") saveLocalRules(next);
    if (source === "server") {
      activityRequest(RULES_API_PATH, {
        method: "PUT",
        body: JSON.stringify(next),
      })
        .then(() => {
          // Mirror the saved list to this device: the transactions
          // list reads local rules for its "Rule applied" tag, so
          // edits and deletes made here must reach it too.
          saveLocalRules(next);
        })
        .catch(() => {
          setNotice(
            "The server could not save the change — the rules shown are the last saved copy.",
          );
        });
    }
  }

  function saveRule() {
    const name = merchant.trim();
    if (!name) {
      setNotice("Enter a merchant name for the rule.");
      return;
    }
    const next = editingId
      ? rules.map((rule) =>
          rule.id === editingId ? { ...rule, merchant: name, category } : rule,
        )
      : [
          ...rules,
          {
            id: newRuleId(),
            merchant: name,
            category,
            createdAt: new Date().toISOString(),
          },
        ];
    persist(next);
    setNotice(
      editingId
        ? "Rule updated. It applies to new transactions from now on."
        : `Rule saved: always categorise ${name} as ${category}. It applies to new transactions from now on — past transactions are untouched.`,
    );
    setMerchant("");
    setEditingId(null);
  }

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      title="Categorisation rules"
      subtitle="From any transaction, “always categorise this merchant like this” — new matching transactions are categorised automatically."
    >
      {source === "local" && (
        <p
          role="note"
          className="rounded-lg border border-fv-hairline bg-fv-paper px-3 py-2 text-sm leading-5 text-fv-muted"
        >
          Rules are saved on this device for now — the server rules store
          couldn&rsquo;t be reached, so they don&rsquo;t sync to other devices.
        </p>
      )}
      <section
        className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
        aria-label="Add a rule"
      >
        <h2 className="finance-panel-title">
          {editingId ? "Edit rule" : "New rule"}
        </h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1 text-sm text-fv-muted">
            Merchant contains
            <input
              className="fv-input mt-1 block w-full"
              value={merchant}
              onChange={(event) => setMerchant(event.target.value)}
              placeholder="e.g. Zomato"
              maxLength={120}
            />
          </label>
          <label className="min-w-48 flex-1 text-sm text-fv-muted">
            Always categorise as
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
          <button
            type="button"
            className="fv-on-volt inline-flex min-h-11 items-center justify-center rounded-full bg-fv-volt px-5 py-2.5 text-sm font-bold"
            onClick={saveRule}
          >
            {editingId ? "Save rule" : "Create rule"}
          </button>
          {editingId && (
            <button
              type="button"
              className="dash-small-button"
              onClick={() => {
                setEditingId(null);
                setMerchant("");
              }}
            >
              Cancel
            </button>
          )}
        </div>
        {notice && (
          <p role="status" className="mt-3 text-sm leading-6 text-fv-muted">
            {notice}
          </p>
        )}
      </section>
      <section
        className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
        aria-label="Your rules"
      >
        <h2 className="finance-panel-title">Your rules</h2>
        {source === "loading" ? (
          <p role="status" className="mt-3 text-sm text-fv-muted">
            Loading rules…
          </p>
        ) : rules.length === 0 ? (
          <p className="mt-3 text-sm text-fv-muted">
            No rules yet. Create one above, or open any transaction and choose
            “Always categorise” — matching transactions will carry a “Rule
            applied” tag you can undo.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {rules.map((rule) => (
              <li
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-fv-hairline/50 pb-3 text-sm"
              >
                <p>
                  <strong className="font-medium">
                    Always categorise “{rule.merchant}”
                  </strong>{" "}
                  as <span className="text-fv-muted">{rule.category}</span>
                </p>
                <span className="flex gap-2">
                  <button
                    type="button"
                    className="dash-small-button"
                    onClick={() => {
                      setEditingId(rule.id);
                      setMerchant(rule.merchant);
                      setCategory(rule.category);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="dash-small-button"
                    onClick={() => {
                      persist(rules.filter((item) => item.id !== rule.id));
                      setNotice(
                        "Rule deleted. Transactions it already categorised keep their category.",
                      );
                    }}
                  >
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-sm leading-5 text-fv-muted">
          Rules apply going forward only — they never rewrite history silently.
        </p>
      </section>
    </AppShell>
  );
}
