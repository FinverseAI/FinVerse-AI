-- Fix (9 Dec 2026): hand-written payment migrations sized ID columns
-- VARCHAR(30), but Better Auth user IDs are 32 characters and demo
-- payment IDs (demo_pay_ + 32 hex) are 41 — every payment insert
-- overflowed ("value too long") and surfaced as the friendly
-- "database is waking up" 503, including the 7 Dec wallet top-up.
-- Widen every ID column in the payment tables to TEXT, matching
-- User.id. ALTER ... TYPE TEXT keeps indexes and foreign keys.
ALTER TABLE "payment_orders" ALTER COLUMN "id" TYPE TEXT;
ALTER TABLE "payment_orders" ALTER COLUMN "user_id" TYPE TEXT;
ALTER TABLE "payment_orders" ALTER COLUMN "order_id" TYPE TEXT;
ALTER TABLE "payment_orders" ALTER COLUMN "cf_order_id" TYPE TEXT;
ALTER TABLE "payment_orders" ALTER COLUMN "reference_id" TYPE TEXT;

ALTER TABLE "payments" ALTER COLUMN "id" TYPE TEXT;
ALTER TABLE "payments" ALTER COLUMN "payment_order_id" TYPE TEXT;
ALTER TABLE "payments" ALTER COLUMN "cf_payment_id" TYPE TEXT;

ALTER TABLE "wallet_ledger" ALTER COLUMN "id" TYPE TEXT;
ALTER TABLE "wallet_ledger" ALTER COLUMN "user_id" TYPE TEXT;
ALTER TABLE "wallet_ledger" ALTER COLUMN "payment_id" TYPE TEXT;
ALTER TABLE "wallet_ledger" ALTER COLUMN "goal_id" TYPE TEXT;
ALTER TABLE "wallet_ledger" ALTER COLUMN "bill_id" TYPE TEXT;

ALTER TABLE "subscriptions" ALTER COLUMN "id" TYPE TEXT;
ALTER TABLE "subscriptions" ALTER COLUMN "user_id" TYPE TEXT;
ALTER TABLE "subscriptions" ALTER COLUMN "subscription_id" TYPE TEXT;
ALTER TABLE "subscriptions" ALTER COLUMN "cf_subscription_id" TYPE TEXT;
ALTER TABLE "subscriptions" ALTER COLUMN "plan_id" TYPE TEXT;

ALTER TABLE "subscription_payments" ALTER COLUMN "id" TYPE TEXT;
ALTER TABLE "subscription_payments" ALTER COLUMN "subscription_id" TYPE TEXT;
ALTER TABLE "subscription_payments" ALTER COLUMN "cf_payment_id" TYPE TEXT;

ALTER TABLE "refunds" ALTER COLUMN "id" TYPE TEXT;
ALTER TABLE "refunds" ALTER COLUMN "user_id" TYPE TEXT;
ALTER TABLE "refunds" ALTER COLUMN "payment_id" TYPE TEXT;
ALTER TABLE "refunds" ALTER COLUMN "refund_id" TYPE TEXT;
ALTER TABLE "refunds" ALTER COLUMN "cf_refund_id" TYPE TEXT;

ALTER TABLE "payouts" ALTER COLUMN "id" TYPE TEXT;
ALTER TABLE "payouts" ALTER COLUMN "user_id" TYPE TEXT;
ALTER TABLE "payouts" ALTER COLUMN "transfer_id" TYPE TEXT;

ALTER TABLE "user_goal_contributions" ALTER COLUMN "payment_id" TYPE TEXT;
ALTER TABLE "user_transactions" ALTER COLUMN "payment_id" TYPE TEXT;
ALTER TABLE "user_bill_payments" ALTER COLUMN "payment_order_id" TYPE TEXT;
