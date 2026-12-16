import "server-only";

import type { CompanionUpdate, CompanionUpdatesResponse } from "./companion";
import { guestBills, guestTransactions } from "./guest";
import { todayIst } from "./market";

/**
 * TEMPORARY dev-only guest demo — remove before shipping. Companion
 * updates for the guest, built from the same demo data the guest sees
 * everywhere else, as code-built templates (no model runs for a
 * guest). Mirrors the backend's briefing and bill rules in short form.
 */
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

function dayDiff(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
}

export function guestCompanionUpdates(
  today = todayIst(),
): CompanionUpdatesResponse {
  const created = `${today}T03:30:00.000Z`;
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const spentYesterday = guestTransactions()
    .filter((t) => t.amount < 0 && t.date === yesterday)
    .reduce((sum, t) => sum - t.amount, 0);
  const open = guestBills()
    .map((bill) => ({
      bill,
      owed: Math.round((bill.amount - (bill.paidTotal ?? 0)) * 100) / 100,
      days: dayDiff(today, bill.dueDate),
    }))
    .filter(({ owed }) => owed > 0);
  const week = open.filter(({ days }) => days >= 0 && days <= 7);
  const weekTotal = week.reduce((sum, { owed }) => sum + owed, 0);
  const updates: CompanionUpdate[] = [
    {
      id: "guest-briefing",
      kind: "DAILY_BRIEFING",
      title: "Your money today",
      body: [
        spentYesterday > 0
          ? `You spent ${inr.format(spentYesterday)} yesterday.`
          : "You recorded no spending yesterday.",
        week.length > 0
          ? `${week.length} bill${week.length === 1 ? "" : "s"} worth ${inr.format(weekTotal)} ${week.length === 1 ? "is" : "are"} due this week.`
          : "No bills are due this week.",
      ].join(" "),
      link: "/dashboard",
      source: "template",
      createdAt: created,
      read: false,
    },
    ...open
      .filter(({ days }) => days <= 3 && days >= -7)
      .map(({ bill, owed, days }) => ({
        id: `guest-bill-${bill.id}`,
        kind: "BILL_DUE" as const,
        title:
          days < 0 ? `${bill.name} is overdue` : `${bill.name} is due soon`,
        body:
          days < 0
            ? `${inr.format(owed)} for ${bill.name} was due ${-days} day${days === -1 ? "" : "s"} ago.`
            : `${inr.format(owed)} for ${bill.name} is due ${days === 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}`}.`,
        link: "/bills",
        source: "template" as const,
        createdAt: created,
        read: false,
      })),
  ];
  return { updates, unread: updates.length };
}
