-- App sync v1 (9 Dec 2026): device-token sync for the local-first phone
-- app (profile + transactions only). ADDITIVE ONLY — no column is
-- dropped, no row is modified, no data is wiped:
--   * devices: one row per registered phone (secret hash only, never
--     the plaintext secret); revision is the per-device sync counter.
--   * app_sync_idempotency_keys: a sync attempt's stored response, so
--     a replayed X-Idempotency-Key within 24h returns the stored
--     response instead of re-applying the delta.
--   * user_transactions.client_id: the phone-generated stable id,
--     unique per device owner; NULL for web-created rows (Postgres
--     treats NULLs as distinct in a unique index, so legacy rows
--     never collide).
--   * user_transactions.deleted_at: soft-delete tombstone for phone
--     deletes, so a concurrent web edit can still conflict.
--   * user_transactions.updated_at: last-write time, returned as
--     updatedAt in sync snapshots; backfilled to now for legacy rows
--     (their first-seen time). The application also maintains it via
--     Prisma @updatedAt on every update.
CREATE TABLE "devices" (
    "device_id" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "owner_user_id" TEXT,
    "device_name" TEXT,
    "app_version" TEXT,
    "platform" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("device_id")
);

CREATE TABLE "app_sync_idempotency_keys" (
    "id" TEXT NOT NULL,
    "device_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "status" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_sync_idempotency_keys_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "user_transactions" ADD COLUMN "client_id" TEXT;
ALTER TABLE "user_transactions" ADD COLUMN "deleted_at" TIMESTAMP(3);
ALTER TABLE "user_transactions" ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX "user_transactions_user_id_client_id_key" ON "user_transactions"("user_id", "client_id");
CREATE INDEX "devices_owner_user_id_idx" ON "devices"("owner_user_id");
CREATE UNIQUE INDEX "app_sync_idempotency_keys_device_id_key_key" ON "app_sync_idempotency_keys"("device_id", "key");
CREATE INDEX "app_sync_idempotency_keys_device_id_created_at_idx" ON "app_sync_idempotency_keys"("device_id", "created_at");

ALTER TABLE "devices" ADD CONSTRAINT "devices_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "app_sync_idempotency_keys" ADD CONSTRAINT "app_sync_idempotency_keys_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("device_id") ON DELETE CASCADE ON UPDATE CASCADE;
