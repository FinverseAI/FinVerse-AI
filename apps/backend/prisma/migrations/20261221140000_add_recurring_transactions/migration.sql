-- AlterTable
ALTER TABLE "user_transactions" ADD COLUMN     "recurring_id" TEXT;

-- CreateTable
CREATE TABLE "recurring_transactions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "category" VARCHAR(40) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "frequency" VARCHAR(10) NOT NULL,
    "start_date" DATE NOT NULL,
    "next_date" DATE NOT NULL,
    "end_date" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recurring_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recurring_transactions_user_id_active_next_date_idx" ON "recurring_transactions"("user_id", "active", "next_date");

-- CreateIndex
CREATE UNIQUE INDEX "user_transactions_recurring_id_date_key" ON "user_transactions"("recurring_id", "date");

-- AddForeignKey
ALTER TABLE "user_transactions" ADD CONSTRAINT "user_transactions_recurring_id_fkey" FOREIGN KEY ("recurring_id") REFERENCES "recurring_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Week 6: only the three supported frequencies, and an end date never before the start.
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_frequency_check" CHECK ("frequency" IN ('weekly', 'monthly', 'yearly'));
ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_end_after_start_check" CHECK ("end_date" IS NULL OR "end_date" >= "start_date");
