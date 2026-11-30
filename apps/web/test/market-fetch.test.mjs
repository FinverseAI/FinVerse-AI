import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";

await register("./tsx-loader.mjs", import.meta.url);

const { fetchJsonWithRetry, marketFetchStatus } =
  await import("../lib/market-fetch.ts");

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function withFetch(stub, run) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  return run().finally(() => {
    globalThis.fetch = original;
  });
}

test("fetchJsonWithRetry returns the first good response without retrying", async () => {
  let calls = 0;
  await withFetch(
    async () => {
      calls++;
      return jsonResponse({ ok: true });
    },
    async () => {
      const data = await fetchJsonWithRetry("/api/market/overview", {
        delaysMs: [0, 0],
      });
      assert.deepEqual(data, { ok: true });
    },
  );
  assert.equal(calls, 1);
});

test("fetchJsonWithRetry retries failed attempts and returns the late success (L1)", async () => {
  let calls = 0;
  const retried = [];
  await withFetch(
    async () => {
      calls++;
      if (calls < 3) return jsonResponse({ message: "warming up" }, 500);
      return jsonResponse({ ok: true });
    },
    async () => {
      const data = await fetchJsonWithRetry("/api/market/overview", {
        delaysMs: [0, 0],
        onRetry: (attempt) => retried.push(attempt),
      });
      assert.deepEqual(data, { ok: true });
    },
  );
  assert.equal(calls, 3);
  assert.deepEqual(retried, [1, 2]);
});

test("fetchJsonWithRetry throws only after the attempts are exhausted (L1)", async () => {
  let calls = 0;
  await withFetch(
    async () => {
      calls++;
      return jsonResponse({ message: "still down" }, 500);
    },
    async () => {
      await assert.rejects(
        fetchJsonWithRetry("/api/market/overview", { delaysMs: [0, 0] }),
        (error) => {
          assert.equal(error.message, "still down");
          return true;
        },
      );
    },
  );
  assert.equal(calls, 3);
});

test("fetchJsonWithRetry times out a hung attempt and retries it (L1)", async () => {
  let calls = 0;
  await withFetch(
    (input, init) =>
      new Promise((resolve, reject) => {
        calls++;
        const signal = init?.signal;
        if (calls < 3) {
          // Never resolves on its own: the per-attempt timeout must
          // abort it so the retry can happen.
          signal?.addEventListener("abort", () =>
            reject(signal.reason ?? new Error("aborted")),
          );
          return;
        }
        resolve(jsonResponse({ ok: true }));
      }),
    async () => {
      const data = await fetchJsonWithRetry("/api/market/overview", {
        timeoutMs: 50,
        delaysMs: [0, 0],
      });
      assert.deepEqual(data, { ok: true });
    },
  );
  assert.equal(calls, 3);
});

test("fetchJsonWithRetry stops on a caller abort instead of retrying", async () => {
  const controller = new AbortController();
  let calls = 0;
  await withFetch(
    (input, init) =>
      new Promise((resolve, reject) => {
        calls++;
        init?.signal?.addEventListener("abort", () =>
          reject(init.signal.reason ?? new Error("aborted")),
        );
      }),
    async () => {
      const pending = fetchJsonWithRetry("/api/market/overview", {
        timeoutMs: 10000,
        delaysMs: [0, 0],
        signal: controller.signal,
      });
      controller.abort();
      await assert.rejects(pending);
    },
  );
  assert.equal(calls, 1);
});

test("fetchJsonWithRetry fails fast on 401 and carries the status (Phase 6)", async () => {
  let calls = 0;
  await withFetch(
    async () => {
      calls++;
      return jsonResponse({ message: "unauthorized" }, 401);
    },
    async () => {
      await assert.rejects(
        fetchJsonWithRetry("/api/market/overview", { delaysMs: [0, 0] }),
        (error) => {
          assert.equal(error.message, "unauthorized");
          assert.equal(marketFetchStatus(error), 401);
          return true;
        },
      );
    },
  );
  // A 401 never resolves by retrying: exactly one attempt.
  assert.equal(calls, 1);
});

test("marketFetchStatus returns undefined for plain errors", () => {
  assert.equal(marketFetchStatus(new Error("boom")), undefined);
  assert.equal(marketFetchStatus(null), undefined);
  assert.equal(marketFetchStatus({ status: "401" }), undefined);
});

test("landing sections and the market hook fetch through the retry helper (L1)", () => {
  const root = path.dirname(fileURLToPath(import.meta.url));
  for (const file of [
    "../components/landing-market.tsx",
    "../app/(module-two)/market/market-data.ts",
  ]) {
    const source = readFileSync(path.join(root, file), "utf8");
    assert.ok(
      source.includes("fetchJsonWithRetry"),
      `${file} must fetch through the retry helper`,
    );
  }
  const landing = readFileSync(
    path.join(root, "../components/landing-market.tsx"),
    "utf8",
  );
  assert.ok(
    landing.includes("warming up, retrying"),
    "the loading state must say the service is warming up while retrying",
  );
  assert.ok(
    landing.includes("after several tries"),
    "the unavailable state must only appear after the retries are exhausted",
  );
  assert.ok(
    !landing.includes('fetch("/api/market/overview"'),
    "no landing fetch may bypass the retry helper",
  );
});
