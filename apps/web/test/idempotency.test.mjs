import assert from "node:assert/strict";
import test from "node:test";
import { idempotencyHeaders, mintIdempotencyKey } from "../lib/idempotency.ts";

test("mintIdempotencyKey returns a UUID-shaped key", () => {
  const key = mintIdempotencyKey();
  assert.match(
    key,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );
});

test("two minted keys differ", () => {
  assert.notEqual(mintIdempotencyKey(), mintIdempotencyKey());
});

test("idempotencyHeaders attaches the key under x-idempotency-key", () => {
  assert.deepEqual(idempotencyHeaders("abc-123"), {
    "x-idempotency-key": "abc-123",
  });
  assert.deepEqual(idempotencyHeaders(undefined), {});
  assert.deepEqual(idempotencyHeaders(""), {});
});
