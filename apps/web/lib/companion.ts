/**
 * AI companion (16 Dec 2026): the shapes the companion routes return.
 * Every update's figures were computed by the backend's rules; `source`
 * says whether the text shown was written by the companion model (and
 * passed the guardrail) or is the code-built template.
 */

export type CompanionUpdateKind =
  | "DAILY_BRIEFING"
  | "BILL_DUE"
  | "GOAL_BEHIND"
  | "GOAL_MILESTONE"
  | "SPENDING_SPIKE"
  | "HOLDING_MOVE";

export type CompanionUpdate = {
  id: string;
  kind: CompanionUpdateKind;
  title: string;
  body: string;
  link: string | null;
  source: "model" | "template";
  createdAt: string;
  read: boolean;
};

export type CompanionUpdatesResponse = {
  updates: CompanionUpdate[];
  unread: number;
};

export type CompanionMemory = { id: string; fact: string; createdAt: string };

export type CompanionMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** model = verified model text; template = code-built; fallback = no narrative. */
  source: "model" | "template" | "fallback" | null;
  createdAt: string;
};

/** Short label for each kind, shown above the update. */
export const COMPANION_KIND_LABEL: Record<CompanionUpdateKind, string> = {
  DAILY_BRIEFING: "Today",
  BILL_DUE: "Bill",
  GOAL_BEHIND: "Goal",
  GOAL_MILESTONE: "Milestone",
  SPENDING_SPIKE: "Spending",
  HOLDING_MOVE: "Market",
};

/**
 * Bill reminders already have their own rows in the bell (from the
 * bills feed), so the bell shows every other unread companion update
 * and leaves BILL_DUE to the sidebar, never listing a bill twice.
 */
export function bellCompanionUpdates(
  updates: CompanionUpdate[],
): CompanionUpdate[] {
  return updates.filter((u) => !u.read && u.kind !== "BILL_DUE");
}

/** Send a small JSON mutation to a companion route. */
export async function companionMutation(
  path: string,
  method: "POST" | "DELETE",
  body?: unknown,
): Promise<unknown> {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body:
      body === undefined
        ? method === "POST"
          ? "{}"
          : undefined
        : JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
  });
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message =
      data &&
      typeof data === "object" &&
      typeof (data as { message?: unknown }).message === "string"
        ? (data as { message: string }).message
        : "Something went wrong. Please try again.";
    throw new Error(message);
  }
  return data;
}
