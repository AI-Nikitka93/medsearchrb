import type { WorkerBindings } from "../src/env";
import { ensureDbReady } from "../src/lib/db";
import { refreshDoctorReadModels } from "../src/repositories/read-model-refresh";
import { withDbRetry } from "./lib/db-retry";
import { loadRootEnvFiles } from "./lib/load-root-env";

type RuntimeEnv = WorkerBindings & {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
};

function loadRootEnv(): RuntimeEnv {
  const fileEnv = loadRootEnvFiles(import.meta.url) as Partial<RuntimeEnv>;
  const env = {
    ...fileEnv,
    TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL ?? fileEnv.TURSO_DATABASE_URL,
    TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN ?? fileEnv.TURSO_AUTH_TOKEN,
  };

  if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN) {
    throw new Error(
      "Missing Turso bindings. Provide TURSO_DATABASE_URL and TURSO_AUTH_TOKEN via env or root .env.local/.env/.env.txt",
    );
  }

  return env as RuntimeEnv;
}

async function main() {
  const env = loadRootEnv();
  const client = await ensureDbReady(env);

  const result = await withDbRetry(
    () => refreshDoctorReadModels(client, { chunkSize: 150 }),
    {
      attempts: 3,
      baseDelayMs: 1000,
      onRetry: (error, attempt, delayMs) => {
        console.warn(
          JSON.stringify({
            event: "refresh_read_models_retry",
            attempt,
            delayMs,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      },
    },
  );

  console.log(JSON.stringify({ ok: true, result }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
