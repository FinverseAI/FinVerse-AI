-- Revamp items 50/80/83: named watchlist groups, profile preferences,
-- per-step onboarding progress. New columns/tables only; no data is
-- rewritten and no existing constraint changes.
ALTER TABLE "watchlist_items" ADD COLUMN "group_name" VARCHAR(40);
ALTER TABLE "user_financial_profile" ADD COLUMN "preferences" JSONB;
CREATE TABLE "onboarding_progress" (
  "user_id" TEXT NOT NULL,
  "step" INTEGER NOT NULL DEFAULT 0,
  "data" JSONB,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "onboarding_progress_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "onboarding_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
