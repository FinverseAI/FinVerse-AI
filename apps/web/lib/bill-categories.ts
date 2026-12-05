/**
 * Bill categories (missing-functionality audit, 4 Dec 2026): bills
 * use the same canonical list as transactions
 * (apps/web/app/(module-one)/dashboard/data.ts `transactionCategories`),
 * minus Income — a bill is money out. A bill with no category is
 * stored NULL and shown as "Uncategorised".
 */

export const BILL_CATEGORIES = [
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
] as const;

export const UNCATEGORISED_LABEL = "Uncategorised";

/** Display label for a stored bill category (null → Uncategorised). */
export function billCategoryLabel(category: string | null | undefined) {
  return category?.trim() ? category : UNCATEGORISED_LABEL;
}

export type BillCategoryTotal = {
  category: string;
  /** Bills in the category. */
  count: number;
  /** Sum of the bills' amounts, ₹. */
  total: number;
  /** Sum of what is already paid on them, ₹. */
  paidTotal: number;
};

/**
 * Grouped totals by category for a list of bills — the bills page's
 * per-category view. Sorted by total, largest first; the
 * "Uncategorised" row sorts with the rest by its own total.
 */
export function groupBillsByCategory<
  T extends { category?: string | null; amount: number; paidTotal?: number },
>(bills: T[]): BillCategoryTotal[] {
  const byCategory = new Map<string, BillCategoryTotal>();
  for (const bill of bills) {
    const category = billCategoryLabel(bill.category);
    const row = byCategory.get(category) ?? {
      category,
      count: 0,
      total: 0,
      paidTotal: 0,
    };
    row.count += 1;
    row.total = Math.round((row.total + bill.amount) * 100) / 100;
    row.paidTotal =
      Math.round((row.paidTotal + (bill.paidTotal ?? 0)) * 100) / 100;
    byCategory.set(category, row);
  }
  return [...byCategory.values()].sort((a, b) => b.total - a.total);
}
