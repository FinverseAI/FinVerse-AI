-- AI companion (16 Dec 2026): daily run marker, proactive updates,
-- conversation history and user-approved memories. All cascade from
-- "User", so account deletion removes them.

-- CreateTable
CREATE TABLE "companion_runs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companion_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "companion_updates" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "dedupe_key" VARCHAR(120) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "body" VARCHAR(600) NOT NULL,
    "link" VARCHAR(120),
    "facts" JSONB NOT NULL,
    "source" TEXT NOT NULL,
    "model" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMP(3),
    "dismissed_at" TIMESTAMP(3),

    CONSTRAINT "companion_updates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "companion_updates_kind_check" CHECK ("kind" IN ('DAILY_BRIEFING', 'BILL_DUE', 'GOAL_BEHIND', 'GOAL_MILESTONE', 'SPENDING_SPIKE', 'HOLDING_MOVE')),
    CONSTRAINT "companion_updates_source_check" CHECK ("source" IN ('model', 'template'))
);

-- CreateTable
CREATE TABLE "companion_messages" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" VARCHAR(4000) NOT NULL,
    "source" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companion_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "companion_messages_role_check" CHECK ("role" IN ('user', 'assistant'))
);

-- CreateTable
CREATE TABLE "companion_memories" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "fact" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companion_memories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "companion_runs_user_id_day_key" ON "companion_runs"("user_id", "day");
CREATE UNIQUE INDEX "companion_updates_user_id_dedupe_key_key" ON "companion_updates"("user_id", "dedupe_key");
CREATE INDEX "companion_updates_user_id_created_at_idx" ON "companion_updates"("user_id", "created_at");
CREATE INDEX "companion_messages_user_id_created_at_idx" ON "companion_messages"("user_id", "created_at");
CREATE INDEX "companion_memories_user_id_idx" ON "companion_memories"("user_id");

-- AddForeignKey
ALTER TABLE "companion_runs" ADD CONSTRAINT "companion_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "companion_updates" ADD CONSTRAINT "companion_updates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "companion_messages" ADD CONSTRAINT "companion_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "companion_memories" ADD CONSTRAINT "companion_memories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
