/**
 * Command-palette user-data search (missing-functionality audit, item
 * 6): the palette used to search only a static page list and stocks.
 * It now also searches the user's own transactions, bills, goals and
 * watchlist, fetched from the account APIs and filtered client-side.
 * The matching is pure (and unit-tested) so the component stays thin.
 */

export type UserSearchData = {
  transactions: {
    id: string;
    name: string;
    category: string;
    amount: number;
    date: string;
  }[];
  bills: { id: string; name: string; amount: number; dueDate: string }[];
  goals: { id?: string; name: string; target_amount: string }[];
  watchlist: { id: string; symbol: string; name?: string | null }[];
};

export type UserSearchItem = {
  kind: "transaction" | "bill" | "goal" | "watchlist";
  id: string;
  label: string;
  hint: string;
  href: string;
};

const CAPS: Record<UserSearchItem["kind"], number> = {
  transaction: 4,
  bill: 3,
  goal: 3,
  watchlist: 3,
};

function money(amount: number): string {
  return `₹${Math.abs(amount).toLocaleString("en-IN")}`;
}

/** Filter the user's data by a query (name / category / symbol) and
 * map the matches to palette items. A goal without an id has no
 * detail page, so it is never offered. */
export function searchUserData(
  data: UserSearchData,
  query: string,
): UserSearchItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const matches = (text: string) => text.toLowerCase().includes(needle);
  const items: UserSearchItem[] = [
    ...data.transactions
      .filter((item) => matches(item.name) || matches(item.category ?? ""))
      .slice(0, CAPS.transaction)
      .map((item): UserSearchItem => ({
        kind: "transaction",
        id: item.id,
        label: item.name,
        hint: `${item.category} · ${money(item.amount)} · ${item.date}`,
        href: `/dashboard?dialog=edit-transaction&id=${encodeURIComponent(item.id)}`,
      })),
    ...data.bills
      .filter((item) => matches(item.name))
      .slice(0, CAPS.bill)
      .map((item): UserSearchItem => ({
        kind: "bill",
        id: item.id,
        label: item.name,
        hint: `${money(item.amount)} · due ${item.dueDate}`,
        href: `/dashboard?dialog=bill-edit&id=${encodeURIComponent(item.id)}`,
      })),
    ...data.goals
      .filter((item) => item.id && matches(item.name))
      .slice(0, CAPS.goal)
      .map((item): UserSearchItem => ({
        kind: "goal",
        id: item.id as string,
        label: item.name,
        hint: `Goal · target ${money(Number(item.target_amount) || 0)}`,
        href: `/goals/${encodeURIComponent(item.id as string)}`,
      })),
    ...data.watchlist
      .filter(
        (item) =>
          matches(item.symbol) || (item.name ? matches(item.name) : false),
      )
      .slice(0, CAPS.watchlist)
      .map((item): UserSearchItem => ({
        kind: "watchlist",
        id: item.id,
        label: item.symbol,
        hint: item.name ? `${item.name} · set price alert` : "Set price alert",
        href: `/market/watchlist?alert=${encodeURIComponent(item.symbol)}`,
      })),
  ];
  return items;
}

/** Defensively shape an unknown API payload into user-search data:
 * a failed or oddly-shaped fetch yields empty lists, never a crash. */
export function toUserSearchData(
  transactions: unknown,
  bills: unknown,
  goals: unknown,
  watchlist: unknown,
): UserSearchData {
  const text = (value: unknown): string =>
    typeof value === "string" ? value : "";
  const num = (value: unknown): number =>
    typeof value === "number" && Number.isFinite(value) ? value : 0;
  const list = (value: unknown): Record<string, unknown>[] =>
    Array.isArray(value)
      ? value.filter(
          (item): item is Record<string, unknown> =>
            !!item && typeof item === "object",
        )
      : [];
  return {
    transactions: list(transactions)
      .filter((item) => text(item.id) && text(item.name))
      .map((item) => ({
        id: text(item.id),
        name: text(item.name),
        category: text(item.category),
        amount: num(item.amount),
        date: text(item.date),
      })),
    bills: list(bills)
      .filter((item) => text(item.id) && text(item.name))
      .map((item) => ({
        id: text(item.id),
        name: text(item.name),
        amount: num(item.amount),
        dueDate: text(item.dueDate),
      })),
    goals: list(goals)
      .filter((item) => text(item.name))
      .map((item) => ({
        ...(text(item.id) ? { id: text(item.id) } : {}),
        name: text(item.name),
        target_amount: text(item.target_amount),
      })),
    watchlist: list(watchlist)
      .filter((item) => text(item.symbol))
      .map((item) => ({
        id: text(item.id) || text(item.symbol),
        symbol: text(item.symbol),
        name: typeof item.name === "string" && item.name ? item.name : null,
      })),
  };
}
