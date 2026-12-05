-- Cashfree Phase A (Foundation): orders created with Cashfree plus one
-- row per payment attempt reported on an order. Amounts are stored in
-- minor units (paise). Hand-written: `prisma migrate dev` cannot run
-- on this VM (Prisma CDN unreachable); CI applies migrations against
-- the real database.
CREATE TABLE "payment_orders" (
  "id" VARCHAR(30) NOT NULL,
  "user_id" VARCHAR(30) NOT NULL,
  "order_id" VARCHAR(45) NOT NULL,
  "cf_order_id" VARCHAR(30),
  "amount_minor" INTEGER NOT NULL,
  "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
  "purpose" VARCHAR(64) NOT NULL DEFAULT 'general',
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "payment_session_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payment_orders_positive_amount" CHECK ("amount_minor" > 0)
);

CREATE UNIQUE INDEX "payment_orders_order_id_key" ON "payment_orders"("order_id");
CREATE INDEX "payment_orders_user_id_created_at_idx" ON "payment_orders"("user_id", "created_at");

CREATE TABLE "payments" (
  "id" VARCHAR(30) NOT NULL,
  "payment_order_id" VARCHAR(30) NOT NULL,
  "cf_payment_id" VARCHAR(30) NOT NULL,
  "amount_minor" INTEGER NOT NULL,
  "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
  "status" VARCHAR(20) NOT NULL,
  "method" VARCHAR(40),
  "event_type" VARCHAR(60),
  "raw_payload" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payments_positive_amount" CHECK ("amount_minor" > 0)
);

CREATE UNIQUE INDEX "payments_cf_payment_id_key" ON "payments"("cf_payment_id");
CREATE INDEX "payments_payment_order_id_created_at_idx" ON "payments"("payment_order_id", "created_at");

ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_payment_order_id_fkey" FOREIGN KEY ("payment_order_id") REFERENCES "payment_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
