-- Groww gap audit G22/G24 (Phase 4): valuation-history and news-hub
-- payload caches — one JSON document per symbol (valuation) and one
-- single-row document (news hub), mirroring the G2 MarketFinancials
-- pattern. 24h TTL for valuation, 6h for the news hub; the stored
-- document IS the HTTP response shape, so a cache hit needs no
-- re-mapping. Hand-written: `prisma migrate dev` cannot run on this VM
-- (Prisma CDN unreachable); CI applies migrations against the real
-- database.
CREATE TABLE "market_valuation" (
  "symbol" VARCHAR(20) NOT NULL,
  "data" JSONB NOT NULL,
  "fetched_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "market_valuation_pkey" PRIMARY KEY ("symbol")
);

CREATE TABLE "market_news_hub" (
  "id" VARCHAR(20) NOT NULL,
  "data" JSONB NOT NULL,
  "fetched_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "market_news_hub_pkey" PRIMARY KEY ("id")
);
