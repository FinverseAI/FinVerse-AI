// TEMPORARY dev-only guest demo — remove before shipping.
//
// Guest demo debts, in the same shape the backend serves (see
// apps/backend/src/activity/activity.service.ts debtResponse): the
// dashboard debt card and the /debts page parse them with
// lib/debts.ts, so guest and signed-in responses must stay identical
// in shape. Static, plausible Indian sample data; nothing is
// persisted and every mutation in guest mode is refused as read-only.
import type { Debt } from "./debts";

/** The backend GET /api/debts/summary shape, payoff progress as a 0–1 fraction. */
export type GuestDebtSummary = {
  totalRemaining: number;
  totalOriginal: number;
  totalMonthlyEmi: number;
  /** 0–1 fraction, as the backend serves it; the card normalises it to a percent. */
  payoffProgress: number;
  activeCount: number;
  paidOffCount: number;
};

/** Four sample debts: three being paid off, one already cleared. */
export function guestDebts(): Debt[] {
  return [
    {
      id: "guest-debt-home-loan",
      name: "Home loan",
      lender: "HDFC Bank",
      totalAmount: 4500000,
      remainingAmount: 3820000,
      interestRateApr: 8.5,
      emiAmount: 42500,
      dueDay: 5,
      status: "active",
    },
    {
      id: "guest-debt-car-loan",
      name: "Car loan",
      lender: "State Bank of India",
      totalAmount: 850000,
      remainingAmount: 410000,
      interestRateApr: 9.2,
      emiAmount: 16800,
      dueDay: 10,
      status: "active",
    },
    {
      id: "guest-debt-credit-card",
      name: "Credit card",
      lender: "ICICI Bank",
      totalAmount: 125000,
      remainingAmount: 62000,
      interestRateApr: 42,
      emiAmount: 0,
      dueDay: 18,
      status: "active",
    },
    {
      id: "guest-debt-personal-loan",
      name: "Personal loan",
      lender: "HDFC Bank",
      totalAmount: 300000,
      remainingAmount: 0,
      interestRateApr: 11.5,
      emiAmount: 9450,
      dueDay: 2,
      status: "paidOff",
    },
  ];
}

/**
 * The guest summary, computed from the fixtures with the backend's
 * own formula (active debts only; progress is 1 − remaining/total,
 * 1 when nothing is owed).
 */
export function guestDebtSummary(): GuestDebtSummary {
  const debts = guestDebts();
  const active = debts.filter((debt) => debt.status === "active");
  const totalRemaining = active.reduce(
    (sum, debt) => sum + debt.remainingAmount,
    0,
  );
  const totalOriginal = active.reduce((sum, debt) => sum + debt.totalAmount, 0);
  const totalMonthlyEmi = active.reduce((sum, debt) => sum + debt.emiAmount, 0);
  return {
    totalRemaining,
    totalOriginal,
    totalMonthlyEmi,
    payoffProgress:
      totalOriginal === 0 ? 1 : 1 - totalRemaining / totalOriginal,
    activeCount: active.length,
    paidOffCount: debts.length - active.length,
  };
}
