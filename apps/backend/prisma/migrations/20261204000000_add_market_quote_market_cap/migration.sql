-- Groww gap audit G10: market capitalisation on cached quotes, for the
-- Global Top 10 ranking. Mirrors the volume column (revamp item 38):
-- BIGINT, null when Yahoo did not report one, never zero-filled.
-- Hand-written: `prisma migrate dev` cannot run on this VM (Prisma CDN
-- unreachable); CI applies migrations against the real database.
ALTER TABLE "market_quotes" ADD COLUMN "marketCap" BIGINT;
