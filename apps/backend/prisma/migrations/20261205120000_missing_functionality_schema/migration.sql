-- Missing-functionality audit (4 Dec 2026) schema changes:
--   1. user_bills.category — bills can be categorised/filtered/budgeted
--      by category, same style as user_transactions.category.
--   2. user_goals.start_date — start of the savings schedule, for a
--      true goal-pace verdict (null for pre-existing goals).
--   3. monthly_plan_allocations — persist the planning hub's monthly
--      plan allocations (previously useState-only, lost on reload).
--   4. goal_milestone_events — record when a goal first crosses a
--      25/50/75% milestone (previously display-only ticks).
--   5. user_financial_profile bank fields — identification only; no
--      bank connection, no validation, no money movement.
-- Hand-written: `prisma migrate dev` cannot run on this VM (Prisma CDN
-- unreachable); CI applies migrations against the real database.
ALTER TABLE "user_bills" ADD COLUMN "category" VARCHAR(40);
CREATE INDEX "user_bills_user_id_category_idx" ON "user_bills"("user_id", "category");

ALTER TABLE "user_goals" ADD COLUMN "start_date" DATE;

ALTER TABLE "user_financial_profile" ADD COLUMN "bank_name" TEXT,
ADD COLUMN "account_number" TEXT,
ADD COLUMN "masked_account_number" TEXT,
ADD COLUMN "ifsc" TEXT,
ADD COLUMN "upi_id" TEXT;

CREATE TABLE "monthly_plan_allocations" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "month" VARCHAR(7) NOT NULL,
  "key" VARCHAR(40) NOT NULL,
  "label" VARCHAR(120) NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "monthly_plan_allocations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "monthly_plan_allocations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "monthly_plan_allocations_user_id_month_key_key" UNIQUE ("user_id", "month", "key")
);
CREATE INDEX "monthly_plan_allocations_user_id_month_idx" ON "monthly_plan_allocations"("user_id", "month");

CREATE TABLE "goal_milestone_events" (
  "id" TEXT NOT NULL,
  "goal_id" TEXT NOT NULL,
  "milestone" INTEGER NOT NULL,
  "crossed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "goal_milestone_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "goal_milestone_events_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "user_goals"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "goal_milestone_events_goal_id_milestone_key" UNIQUE ("goal_id", "milestone")
);
CREATE INDEX "goal_milestone_events_goal_id_idx" ON "goal_milestone_events"("goal_id");
