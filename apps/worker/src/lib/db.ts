import { createClient, type Client } from "@libsql/client/web";

import type { WorkerBindings } from "../env";
import { requireBinding } from "../env";

let clientCache: Client | null = null;
const pragmaCache = new WeakMap<object, Promise<void>>();

export type SqlExecutor = {
  execute: Client["execute"];
};

export function getClient(env: WorkerBindings): Client {
  if (!clientCache) {
    clientCache = createClient({
      url: requireBinding(env, "TURSO_DATABASE_URL"),
      authToken: requireBinding(env, "TURSO_AUTH_TOKEN"),
    });
  }

  return clientCache;
}

export async function ensureDbReady(env: WorkerBindings): Promise<Client> {
  const client = getClient(env);
  await ensureForeignKeysInitialized(client);
  return client;
}

export async function ensureForeignKeysInitialized(
  client: Pick<Client, "execute">,
): Promise<void> {
  let initialization = pragmaCache.get(client);
  if (!initialization) {
    initialization = Promise.resolve()
      .then(() => client.execute("PRAGMA foreign_keys = ON"))
      .then(() => undefined);
    pragmaCache.set(client, initialization);
  }

  try {
    await initialization;
  } catch (error) {
    if (pragmaCache.get(client) === initialization) {
      pragmaCache.delete(client);
    }
    throw error;
  }
}

export async function probeDatabase(
  client: Pick<Client, "execute">,
): Promise<void> {
  await client.execute("SELECT 1 AS ready");
}
