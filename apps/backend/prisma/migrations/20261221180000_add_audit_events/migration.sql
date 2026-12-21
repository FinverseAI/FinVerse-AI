-- CreateTable
CREATE TABLE "audit_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "detail" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_events_user_id_created_at_idx" ON "audit_events"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Only the event types the app records (apps/backend/src/privacy/audit.ts).
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_type_check" CHECK ("type" IN ('account_created', 'sign_in', 'password_changed', 'password_reset', 'two_factor_enabled', 'two_factor_disabled', 'data_exported', 'payment'));
