-- CreateTable
CREATE TABLE "reconciliation_runs" (
    "id" TEXT NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "ran_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checked" INTEGER NOT NULL,
    "issue_count" INTEGER NOT NULL,
    "issues" JSONB NOT NULL,
    "ok" BOOLEAN NOT NULL,

    CONSTRAINT "reconciliation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reconciliation_runs_kind_ran_at_idx" ON "reconciliation_runs"("kind", "ran_at");


-- Week 8: the two job kinds.
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_kind_check" CHECK ("kind" IN ('reconcile', 'sweep'));
