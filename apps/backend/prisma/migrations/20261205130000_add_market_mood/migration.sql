-- Market Mood Index (5 Dec 2026): single-row payload cache for the
-- computed mood document (see MarketService.mood). 15-min TTL like the
-- quote cache; the stored document IS the HTTP response shape, so a
-- cache hit needs no re-mapping. Hand-written: `prisma migrate dev`
-- cannot run on this VM (Prisma CDN unreachable); CI applies
-- migrations against the real database.
CREATE TABLE "market_mood" (
  "id" VARCHAR(20) NOT NULL,
  "data" JSONB NOT NULL,
  "fetched_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "market_mood_pkey" PRIMARY KEY ("id")
);
