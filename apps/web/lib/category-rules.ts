/**
 * Recurring categorisation rules (item 88).
 *
 * The server store is live (5 Dec 2026): signed-in users' rules are
 * persisted via PUT /api/transactions/rules and mirrored to
 * localStorage so the transactions list's "Rule applied" tag (which
 * reads local rules) stays in sync. Rules created while offline or
 * as a guest stay device-local only. Matching applies going
 * forward only: matching new transactions are tagged "Rule applied"
 * and the tag can be undone per transaction.
 */

export type CategoryRule = {
  id: string;
  /** Merchant / payee text to match (case-insensitive substring). */
  merchant: string;
  category: string;
  createdAt: string;
};

export const RULES_STORAGE_KEY = "finverse-category-rules";
export const RULES_API_PATH = "/api/transactions/rules";

export function matchRule(
  rules: CategoryRule[],
  merchantName: string,
): CategoryRule | null {
  const name = merchantName.trim().toLowerCase();
  if (!name) return null;
  return (
    rules.find((rule) => name.includes(rule.merchant.trim().toLowerCase())) ??
    null
  );
}

export function loadLocalRules(): CategoryRule[] {
  try {
    const raw = localStorage.getItem(RULES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is CategoryRule =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as CategoryRule).id === "string" &&
        typeof (entry as CategoryRule).merchant === "string" &&
        typeof (entry as CategoryRule).category === "string",
    );
  } catch {
    return [];
  }
}

export function saveLocalRules(rules: CategoryRule[]): void {
  try {
    localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // Storage full or unavailable: rules stay in memory for the session.
  }
}

export function newRuleId(): string {
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Week 9: learning from corrections. After a user changes a
 * transaction's category, FinVerse offers to make that correction a
 * rule, unless a rule already covers the merchant (the server allows
 * one rule per merchant). Returns the rule to offer, or null.
 */
export function ruleToOffer(
  rules: CategoryRule[],
  merchantName: string,
  before: string,
  after: string,
): { merchant: string; category: string } | null {
  const merchant = merchantName.trim();
  if (!merchant || before === after) return null;
  if (matchRule(rules, merchant)) return null;
  return { merchant, category: after };
}
