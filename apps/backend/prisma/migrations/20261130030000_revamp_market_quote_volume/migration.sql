-- Revamp item 38: day volume on cached quotes, for "most active" rankings.
ALTER TABLE "market_quotes" ADD COLUMN "volume" BIGINT;
