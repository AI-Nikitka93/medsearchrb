import { strict as assert } from "node:assert";
import { test } from "node:test";

import type { Client } from "@libsql/client/web";

import { ensureForeignKeysInitialized, probeDatabase } from "./db";

test("retries foreign-key initialization after a transient database failure", async () => {
  let calls = 0;
  const client = {
    execute: async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error("temporary database failure");
      }
      return {};
    },
  } as unknown as Pick<Client, "execute">;

  await assert.rejects(
    ensureForeignKeysInitialized(client),
    /temporary database failure/u,
  );
  await ensureForeignKeysInitialized(client);
  await ensureForeignKeysInitialized(client);

  assert.equal(calls, 2);
});

test("database readiness uses a lightweight read probe", async () => {
  let statement = "";
  const client = {
    execute: async (sql: string) => {
      statement = sql;
      return {};
    },
  } as unknown as Pick<Client, "execute">;

  await probeDatabase(client);

  assert.equal(statement, "SELECT 1 AS ready");
});
