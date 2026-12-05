export type GoalMilestoneEvent = {
  milestone: number;
  crossed_at: string;
};

export type FinancialGoal = {
  id?: string;
  name: string;
  target_amount: string;
  target_date: string;
  priority: "low" | "medium" | "high";
  // Total of the goal's contributions, as an exact-paise string ("0.00"
  // when none). Set by the server; the profile form never sends it.
  saved_amount?: string;
  // Start of the savings schedule (missing-functionality audit, 4 Dec
  // 2026): null for goals created before the field existed. goalPace()
  // measures ahead/behind against the straight line from here to
  // target_date; without it the old verdict stands.
  start_date?: string | null;
  created_at?: string;
  // Recorded milestone crossings (GET /api/goals/:id only — the
  // profile list does not carry them).
  milestones?: GoalMilestoneEvent[];
};

export type FinancialProfile = {
  payday?: number | null;
  budget_split?: Record<string, number> | null;
  employment_type: "salaried" | "self-employed" | "student" | "other" | null;
  monthly_income: string;
  other_monthly_income: string | null;
  fixed_expenses: string;
  variable_expenses: string;
  existing_debt_total: string | null;
  current_savings: string | null;
  monthly_savings_target: string;
  investment_experience:
    "none" | "beginner" | "intermediate" | "advanced" | null;
  risk_tolerance: "low" | "medium" | "high" | null;
  already_investing: boolean;
  invested_amount: string | null;
  emergency_fund_months: "0" | "1-3" | "3-6" | "6+" | null;
  // Bank-account fields (missing-functionality audit, 4 Dec 2026):
  // identification only — no bank connection, no validation against
  // any bank. masked_account_number is server-derived (last 4 digits)
  // and never sent by the client.
  bank_name?: string | null;
  account_number?: string | null;
  masked_account_number?: string | null;
  ifsc?: string | null;
  upi_id?: string | null;
};

/**
 * The masked display form of an account number ("•••• 9012") from
 * its last 4 digits. Null when there is nothing to mask. The server
 * computes the stored value; this is the same rule for the live
 * preview in the settings form.
 */
export function maskAccountNumber(
  accountNumber: string | null | undefined,
): string | null {
  const digits = (accountNumber ?? "").replace(/\D/g, "");
  if (digits.length < 4) return null;
  return `•••• ${digits.slice(-4)}`;
}

export type ProfileInput = FinancialProfile & {
  goals: FinancialGoal[];
  display_name?: string;
};
export type ProfileResponse = {
  profile:
    (FinancialProfile & { created_at: string; updated_at: string }) | null;
  goals: FinancialGoal[];
  onboarding_completed: boolean;
};

export const profileKeys = [
  "payday",
  "budget_split",
  "employment_type",
  "monthly_income",
  "other_monthly_income",
  "fixed_expenses",
  "variable_expenses",
  "existing_debt_total",
  "current_savings",
  "monthly_savings_target",
  "investment_experience",
  "risk_tolerance",
  "already_investing",
  "invested_amount",
  "emergency_fund_months",
  // Bank fields round-trip through PUT /api/profile; the masked
  // number is deliberately NOT here — the server derives it, so a
  // client can never send (or forge) it.
  "bank_name",
  "account_number",
  "ifsc",
  "upi_id",
] as const;

export function profileInput(data: ProfileResponse): ProfileInput {
  if (!data.profile) throw new Error("Financial profile is missing.");
  return {
    ...(Object.fromEntries(
      profileKeys
        .filter(
          (key) =>
            !["payday", "budget_split"].includes(key) ||
            data.profile![key] != null,
        )
        .map((key) => [key, data.profile![key]]),
    ) as FinancialProfile),
    // Goal ids are kept so a profile save updates goals in place instead
    // of recreating them (which would wipe their contributions). New
    // goals have no id and are created by the server.
    goals: data.goals.map(
      ({ id, name, target_amount, target_date, priority, start_date }) => ({
        ...(id ? { id } : {}),
        name,
        target_amount,
        target_date,
        priority,
        // Kept so a profile save never wipes a goal's start date (the
        // server leaves it untouched when omitted, but echoing it is
        // the honest round-trip).
        ...(start_date ? { start_date } : {}),
      }),
    ),
  };
}

export function cents(value: string | null): number {
  // The sign is handled separately: "-5.50" is -(500 + 50), not
  // -500 + 50, and the fraction is truncated to two digits, so "10.125"
  // is 1012 paise — never 1125.
  const text = (value || "0").trim();
  const sign = text.startsWith("-") ? -1 : 1;
  const unsigned = text.replace(/^[+-]/, "");
  const [whole = "0", fraction = ""] = unsigned.split(".");
  return (
    sign * (Number(whole) * 100 + Number(fraction.slice(0, 2).padEnd(2, "0")))
  );
}

export function profileTotals(profile: FinancialProfile) {
  const income =
    cents(profile.monthly_income) + cents(profile.other_monthly_income);
  const expenses =
    cents(profile.fixed_expenses) + cents(profile.variable_expenses);
  const target = cents(profile.monthly_savings_target);
  return {
    income: income / 100,
    expenses: expenses / 100,
    target: target / 100,
    savings: cents(profile.current_savings) / 100,
    surplus: (income - expenses - target) / 100,
  };
}

/**
 * Net worth (Phase 6 single definition): cash + holdings at CURRENT
 * value − reported debt. This is the one derivation every surface
 * reads — the dashboard hero, the Account Snapshot card, the
 * login/sign-up preview, the landing strip and the proof strip all
 * come from here, so they can never disagree again. The old
 * cost-basis figure (cash + the reported invested amount) understated
 * net worth by the unrealised gain — for the demo persona, ₹2,79,700
 * instead of ₹2,89,194.50 — and let the portfolio page (current
 * value) and the dashboard (cost) show different totals for the same
 * money. `holdingsCurrentValue` is null while the portfolio summary
 * is still loading or failed to price, and the net worth is unknown
 * until it is known — never silently cost-basis. A non-investing
 * profile does not need a holdings value at all. Returns null when
 * the profile is incomplete (a missing balance, or an investing user
 * with no holdings value yet).
 */
export function netWorth(
  profile: FinancialProfile,
  holdingsCurrentValue: number | null,
): number | null {
  const { current_savings, existing_debt_total, already_investing } = profile;
  if (
    current_savings === null ||
    existing_debt_total === null ||
    (already_investing && holdingsCurrentValue === null)
  ) {
    return null;
  }
  return (
    (cents(current_savings) +
      (already_investing ? Math.round((holdingsCurrentValue ?? 0) * 100) : 0) -
      cents(existing_debt_total)) /
    100
  );
}

export class ProfileApiError extends Error {
  status: number;
  fields: Record<string, string>;
  constructor(
    message: string,
    status: number,
    fields: Record<string, string> = {},
  ) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export async function readProfileResponse(
  response: Response,
): Promise<ProfileResponse> {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ProfileApiError(
      "The server returned an invalid response. Please try again.",
      response.status,
    );
  }
  if (!response.ok) {
    throw new ProfileApiError(
      typeof data?.message === "string"
        ? data.message
        : "Unable to load or save your financial profile.",
      response.status,
      data?.errors ?? {},
    );
  }
  if (
    !data ||
    typeof data.onboarding_completed !== "boolean" ||
    !Array.isArray(data.goals) ||
    (!data.profile && data.profile !== null) ||
    (data.onboarding_completed && !data.profile)
  ) {
    throw new ProfileApiError(
      "The server returned an incomplete profile. Please try again.",
      502,
    );
  }
  return data as ProfileResponse;
}

export async function fetchProfile(
  method: "GET" | "POST" | "PUT" = "GET",
  body?: ProfileInput,
): Promise<ProfileResponse> {
  let response: Response;
  try {
    response = await fetch(
      method === "POST" ? "/api/onboarding" : "/api/profile",
      {
        method,
        credentials: "same-origin",
        cache: "no-store",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000),
      },
    );
  } catch {
    throw new ProfileApiError(
      "Could not reach the server. Your answers are still here; please try again.",
      503,
    );
  }
  return readProfileResponse(response);
}
