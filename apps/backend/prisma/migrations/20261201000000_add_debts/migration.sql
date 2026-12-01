-- Debts: itemised loans / credit balances the user is paying down.
-- Separate from user_financial_profile.existing_debt_total, which
-- stays the single onboarding total the readiness debt-to-income
-- ratio reads; nothing here writes back to the profile total.
CREATE TYPE "DebtStatus" AS ENUM ('active', 'paidOff');

CREATE TABLE "debts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "lender" VARCHAR(100),
    "total_amount" DECIMAL(12,2) NOT NULL,
    "remaining_amount" DECIMAL(12,2) NOT NULL,
    "interest_rate_apr" DECIMAL(5,2),
    "emi_amount" DECIMAL(12,2),
    "due_day" INTEGER,
    "status" "DebtStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "debts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "debts_positive_total" CHECK ("total_amount" > 0),
    CONSTRAINT "debts_remaining_range" CHECK ("remaining_amount" >= 0 AND "remaining_amount" <= "total_amount"),
    CONSTRAINT "debts_interest_range" CHECK ("interest_rate_apr" IS NULL OR ("interest_rate_apr" >= 0 AND "interest_rate_apr" <= 100)),
    CONSTRAINT "debts_emi_positive" CHECK ("emi_amount" IS NULL OR "emi_amount" > 0),
    CONSTRAINT "debts_due_day_range" CHECK ("due_day" IS NULL OR ("due_day" BETWEEN 1 AND 31))
);

CREATE INDEX "debts_user_id_idx" ON "debts"("user_id");
ALTER TABLE "debts" ADD CONSTRAINT "debts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
