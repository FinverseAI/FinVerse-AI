import { formatINR } from "../../../lib/money-format.ts";

export type Tone = "accent" | "green" | "blue" | "warning" | "red" | "muted";
export type Budget = { name: string; spent: number; limit: number };
export type Transaction = {
  id: string;
  name: string;
  category: string;
  amount: number;
  date: string;
  customCategory?: boolean;
};

export const incomeCategories = [
  "Income",
  "Salary",
  "Freelancing",
  "Business",
  "Investment income",
  "Other income",
];

/**
 * Back-compat alias for the canonical formatter in lib/money.
 * Recorded amounts and totals render through formatINR (0 decimals for
 * whole rupees, 2 for paise); per-unit market prices use formatPrice
 * (2dp) in lib/market instead.
 */
export function money(value: number) {
  return formatINR(value);
}

/**
 * The transaction categories: the twelve setup labels
 * (apps/web/lib/onboarding.ts) plus Income for money coming in.
 * Transaction entry, the budget match, and the spending breakdown all
 * use this one list.
 */
export const transactionCategories = [
  "Income",
  "Food & Dining",
  "Groceries",
  "Transport",
  "Shopping",
  "Bills & Utilities",
  "Rent",
  "Health",
  "Entertainment",
  "Travel",
  "Education",
  "Investments",
  "Others",
];

/**
 * Labels saved before the categories were unified (November 2026).
 * They still map to their canonical label, so older records keep
 * matching budgets and breakdowns.
 */
const LEGACY_CATEGORIES: Record<string, string> = {
  Housing: "Rent",
  Transportation: "Transport",
  Utilities: "Bills & Utilities",
  Other: "Others",
};

/** Map a saved category label to its canonical form. */
export function normalizeCategory(category: string): string {
  return Object.hasOwn(LEGACY_CATEGORIES, category)
    ? LEGACY_CATEGORIES[category]!
    : category;
}
