-- Revamp item 73: monthly readiness-score history store.
CREATE TABLE "readiness_score_history" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "month" VARCHAR(7) NOT NULL,
  "score" INTEGER NOT NULL,
  "factors" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "readiness_score_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "readiness_score_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "readiness_score_history_user_id_month_key" UNIQUE ("user_id", "month")
);
CREATE INDEX "readiness_score_history_user_id_month_idx" ON "readiness_score_history"("user_id", "month");
