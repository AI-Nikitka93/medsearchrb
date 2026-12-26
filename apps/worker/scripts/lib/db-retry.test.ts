import { strict as assert } from "node:assert";
import { test } from "node:test";

import { isTransientDbError, withDbRetry } from "./db-retry";

test("retries transient socket hang up errors and eventually succeeds", async () => {
  let calls = 0;
  const delays: number[] = [];

  const result = await withDbRetry(
    async () => {
      calls += 1;
      if (calls < 3) {
        const err = new Error("request to https://turso.io/v2/pipeline failed, reason: socket hang up");
        err.name = "FetchError";
        throw err;
      }
      return "ok";
    },
    {
      attempts: 4,
      baseDelayMs: 10,
      randomFn: () => 0,
      sleepFn: async (ms) => {
        delays.push(ms);
      },
    },
  );

  assert.equal(result, "ok");
  assert.equal(calls, 3);
  assert.deepEqual(delays, [10, 20]);
});

test("does not retry permanent SQL errors", async () => {
  let calls = 0;

  await assert.rejects(
    () =>
      withDbRetry(
        async () => {
          calls += 1;
          throw new Error("SQLITE_ERROR: no such column: bogus");
        },
        {
          attempts: 4,
          baseDelayMs: 10,
          sleepFn: async () => undefined,
        },
      ),
    /no such column/,
  );

  assert.equal(calls, 1);
  assert.equal(isTransientDbError(new Error("SQLITE_CONSTRAINT_UNIQUE")), false);
});

test("stops after configured attempts on persistent transient failures", async () => {
  let calls = 0;

  await assert.rejects(
    () =>
      withDbRetry(
        async () => {
          calls += 1;
          throw new Error("ECONNRESET");
        },
        {
          attempts: 3,
          baseDelayMs: 5,
          randomFn: () => 0,
          sleepFn: async () => undefined,
        },
      ),
    /ECONNRESET/,
  );

  assert.equal(calls, 3);
});

test("detects nested transient cause errors", () => {
  const err = new Error("query failed", { cause: { code: "ETIMEDOUT" } });
  assert.equal(isTransientDbError(err), true);
  assert.equal(isTransientDbError({ status: 503, message: "unavailable" }), true);
});
