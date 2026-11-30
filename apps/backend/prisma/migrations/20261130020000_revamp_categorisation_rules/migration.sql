-- Revamp item 88: recurring categorisation rules.
CREATE TABLE "categorisation_rules" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "merchant_pattern" VARCHAR(80) NOT NULL,
  "category" VARCHAR(40) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "categorisation_rules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "categorisation_rules_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "categorisation_rules_user_id_merchant_pattern_key" UNIQUE ("user_id", "merchant_pattern")
);
CREATE INDEX "categorisation_rules_user_id_idx" ON "categorisation_rules"("user_id");
