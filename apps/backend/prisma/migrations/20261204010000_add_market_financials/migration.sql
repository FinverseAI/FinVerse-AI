-- Groww gap audit G2: financials payload cache — one JSON document per
-- symbol (quarterly/annual results + balance-sheet/cash-flow series
-- when Yahoo covers them), 24h TTL like market_history. The document
-- is the HTTP response shape, so a cache hit needs no re-mapping.
-- Hand-written: `prisma migrate dev` cannot run on this VM (Prisma CDN
-- unreachable); CI applies migrations against the real database.
CREATE TABLE "market_financials" (
  "symbol" VARCHAR(20) NOT NULL,
  "data" JSONB NOT NULL,
  "fetched_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "market_financials_pkey" PRIMARY KEY ("symbol")
);
