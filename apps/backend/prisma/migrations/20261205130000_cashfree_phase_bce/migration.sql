-- Cashfree Phases B/C/E (5 Dec 2026): wallet ledger, Pro
-- subscriptions, refunds, payouts, plus audit columns linking
-- payments to the goals/bills/transactions they funded. Amounts are
-- stored in minor units (paise); ledger amounts are SIGNED (credits
-- positive, debits negative). Hand-written: `prisma migrate dev`
-- cannot run on this VM (Prisma CDN unreachable); CI applies
-- migrations against the real database.
CREATE TABLE "wallet_ledger" (
  "id" VARCHAR(30) NOT NULL,
  "user_id" VARCHAR(30) NOT NULL,
  "kind" VARCHAR(40) NOT NULL,
  "amount_minor" INTEGER NOT NULL,
  "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
  "payment_id" VARCHAR(30),
  "goal_id" VARCHAR(30),
  "bill_id" VARCHAR(30),
  "note" VARCHAR(140),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "wallet_ledger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "wallet_ledger_nonzero_amount" CHECK ("amount_minor" <> 0)
);

CREATE INDEX "wallet_ledger_user_id_created_at_idx" ON "wallet_ledger"("user_id", "created_at");

CREATE TABLE "subscriptions" (
  "id" VARCHAR(30) NOT NULL,
  "user_id" VARCHAR(30) NOT NULL,
  "subscription_id" VARCHAR(250) NOT NULL,
  "cf_subscription_id" VARCHAR(250),
  "plan_id" VARCHAR(100) NOT NULL,
  "plan_amount_minor" INTEGER,
  "status" VARCHAR(40) NOT NULL DEFAULT 'INITIALIZED',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancelled_at" TIMESTAMP(3),
  CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscriptions_positive_amount" CHECK ("plan_amount_minor" IS NULL OR "plan_amount_minor" > 0)
);

CREATE UNIQUE INDEX "subscriptions_subscription_id_key" ON "subscriptions"("subscription_id");
CREATE INDEX "subscriptions_user_id_created_at_idx" ON "subscriptions"("user_id", "created_at");

CREATE TABLE "subscription_payments" (
  "id" VARCHAR(30) NOT NULL,
  "subscription_id" VARCHAR(30) NOT NULL,
  "cf_payment_id" VARCHAR(30),
  "amount_minor" INTEGER,
  "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
  "status" VARCHAR(40) NOT NULL,
  "charged_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscription_payments_positive_amount" CHECK ("amount_minor" IS NULL OR "amount_minor" > 0)
);

CREATE UNIQUE INDEX "subscription_payments_cf_payment_id_key" ON "subscription_payments"("cf_payment_id");
CREATE INDEX "subscription_payments_subscription_id_created_at_idx" ON "subscription_payments"("subscription_id", "created_at");

CREATE TABLE "refunds" (
  "id" VARCHAR(30) NOT NULL,
  "user_id" VARCHAR(30) NOT NULL,
  "payment_id" VARCHAR(30) NOT NULL,
  "refund_id" VARCHAR(64) NOT NULL,
  "cf_refund_id" VARCHAR(30),
  "amount_minor" INTEGER NOT NULL,
  "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "reason" VARCHAR(200),
  "reversal_applied" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "refunds_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "refunds_positive_amount" CHECK ("amount_minor" > 0)
);

CREATE UNIQUE INDEX "refunds_refund_id_key" ON "refunds"("refund_id");
CREATE INDEX "refunds_user_id_created_at_idx" ON "refunds"("user_id", "created_at");
CREATE INDEX "refunds_payment_id_idx" ON "refunds"("payment_id");

CREATE TABLE "payouts" (
  "id" VARCHAR(30) NOT NULL,
  "user_id" VARCHAR(30) NOT NULL,
  "transfer_id" VARCHAR(40) NOT NULL,
  "cf_reference_id" VARCHAR(30),
  "amount_minor" INTEGER NOT NULL,
  "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
  "mode" VARCHAR(20) NOT NULL,
  "bene_name" VARCHAR(120) NOT NULL,
  "bene_vpa" VARCHAR(120),
  "bene_account" VARCHAR(40),
  "bene_ifsc" VARCHAR(20),
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "utr" VARCHAR(40),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payouts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payouts_positive_amount" CHECK ("amount_minor" > 0)
);

CREATE UNIQUE INDEX "payouts_transfer_id_key" ON "payouts"("transfer_id");
CREATE INDEX "payouts_user_id_created_at_idx" ON "payouts"("user_id", "created_at");

ALTER TABLE "payment_orders" ADD COLUMN "reference_id" VARCHAR(250);
ALTER TABLE "user_goal_contributions" ADD COLUMN "payment_id" VARCHAR(30);
ALTER TABLE "user_bills" ADD COLUMN "payment_status" VARCHAR(20) NOT NULL DEFAULT 'UNFUNDED';
ALTER TABLE "user_bills" ADD COLUMN "funded_at" TIMESTAMP(3);
ALTER TABLE "user_bill_payments" ADD COLUMN "payment_order_id" VARCHAR(45);
ALTER TABLE "user_transactions" ADD COLUMN "payment_id" VARCHAR(30);
CREATE INDEX "user_goal_contributions_payment_id_idx" ON "user_goal_contributions"("payment_id");

ALTER TABLE "wallet_ledger" ADD CONSTRAINT "wallet_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_goal_contributions" ADD CONSTRAINT "user_goal_contributions_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
