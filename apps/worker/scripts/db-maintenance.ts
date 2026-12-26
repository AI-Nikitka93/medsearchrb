import type { WorkerBindings } from "../src/env";
import { ensureDbReady } from "../src/lib/db";
import { withDbRetry } from "./lib/db-retry";
import { loadRootEnvFiles } from "./lib/load-root-env";

type RuntimeEnv = WorkerBindings & {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
};

type MaintenanceOptions = {
  apply: boolean;
  scrapeRunsDays: number;
  verificationRunsDays: number;
  outboxDays: number;
};

function parseArgs(): MaintenanceOptions {
  const args = process.argv.slice(2);
  const options: MaintenanceOptions = {
    apply: false,
    scrapeRunsDays: 30,
    verificationRunsDays: 60,
    outboxDays: 60,
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--apply") {
      options.apply = true;
    } else if (arg === "--dry-run") {
      options.apply = false;
    } else if (arg === "--scrape-runs-days" && args[i + 1]) {
      const n = Number(args[i + 1]);
      if (Number.isFinite(n) && n >= 7) {
        options.scrapeRunsDays = Math.floor(n);
      }
      i += 1;
    }
  }

  return options;
}

function loadRootEnv(): RuntimeEnv {
  const fileEnv = loadRootEnvFiles(import.meta.url) as Partial<RuntimeEnv>;
  const env = {
    ...fileEnv,
    TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL ?? fileEnv.TURSO_DATABASE_URL,
    TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN ?? fileEnv.TURSO_AUTH_TOKEN,
  };

  if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN) {
    throw new Error("Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN");
  }

  return env as RuntimeEnv;
}

async function getDbMetrics(client: Awaited<ReturnType<typeof ensureDbReady>>) {
  const [pc, ps, sr, vr, ob, docs, clinics, promos, reviews] = await Promise.all([
    client.execute("PRAGMA page_count"),
    client.execute("PRAGMA page_size"),
    client.execute("SELECT COUNT(*) FROM scrape_runs"),
    client.execute("SELECT COUNT(*) FROM clinic_verification_runs"),
    client.execute("SELECT COUNT(*) FROM notification_outbox"),
    client.execute("SELECT COUNT(*) FROM doctors"),
    client.execute("SELECT COUNT(*) FROM clinics"),
    client.execute("SELECT COUNT(*) FROM promotions"),
    client.execute("SELECT COUNT(*) FROM reviews_summary"),
  ]);

  const pages = Number(pc.rows[0]?.[0] ?? 0);
  const pageSize = Number(ps.rows[0]?.[0] ?? 0);
  return {
    db_size_mb: Number(((pages * pageSize) / 1048576).toFixed(2)),
    pages,
    page_size: pageSize,
    counts: {
      scrape_runs: Number(sr.rows[0]?.[0] ?? 0),
      clinic_verification_runs: Number(vr.rows[0]?.[0] ?? 0),
      notification_outbox: Number(ob.rows[0]?.[0] ?? 0),
      doctors: Number(docs.rows[0]?.[0] ?? 0),
      clinics: Number(clinics.rows[0]?.[0] ?? 0),
      promotions: Number(promos.rows[0]?.[0] ?? 0),
      reviews_summary: Number(reviews.rows[0]?.[0] ?? 0),
    },
  };
}

async function deleteInChunks(
  client: Awaited<ReturnType<typeof ensureDbReady>>,
  table: string,
  whereSql: string,
  chunkSize = 5000,
): Promise<number> {
  let totalDeleted = 0;
  let chunkIndex = 0;

  while (true) {
    chunkIndex += 1;
    const res = await withDbRetry(
      () =>
        client.execute(
          `DELETE FROM ${table} WHERE id IN (SELECT id FROM ${table} WHERE ${whereSql} LIMIT ${chunkSize})`,
        ),
      { attempts: 4, baseDelayMs: 600 },
    );
    const affected = Number(res.rowsAffected ?? 0);
    totalDeleted += affected;
    if (affected > 0) {
      console.log(
        JSON.stringify({
          event: "db_maintenance_chunk",
          table,
          chunk: chunkIndex,
          deleted: affected,
          total_deleted: totalDeleted,
        }),
      );
    }
    if (affected < chunkSize) {
      break;
    }
  }

  return totalDeleted;
}

async function main() {
  const options = parseArgs();
  const env = loadRootEnv();
  const client = await ensureDbReady(env);

  const before = await withDbRetry(() => getDbMetrics(client));

  const scrapeCutoffSql = `
    started_at < datetime('now', '-${options.scrapeRunsDays} day')
    AND id NOT IN (
      SELECT id FROM scrape_runs ORDER BY started_at DESC LIMIT 500
    )
    AND id NOT IN (
      SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY source_name ORDER BY started_at DESC) AS rn
        FROM scrape_runs
      ) WHERE rn <= 10
    )
  `;

  const verificationCutoffSql = `
    created_at < datetime('now', '-${options.verificationRunsDays} day')
    AND id NOT IN (
      SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY clinic_id ORDER BY created_at DESC) AS rn
        FROM clinic_verification_runs
      ) WHERE rn <= 3
    )
  `;

  const outboxCutoffSql = `
    status IN ('sent', 'failed', 'discarded', 'superseded')
    AND created_at < datetime('now', '-${options.outboxDays} day')
    AND (channel_message_id IS NULL OR status <> 'sent')
  `;

  const [srCand, vrCand, obCand] = await Promise.all([
    client.execute(`SELECT COUNT(*) FROM scrape_runs WHERE ${scrapeCutoffSql}`),
    client.execute(`SELECT COUNT(*) FROM clinic_verification_runs WHERE ${verificationCutoffSql}`),
    client.execute(`SELECT COUNT(*) FROM notification_outbox WHERE ${outboxCutoffSql}`),
  ]);

  const candidates = {
    scrape_runs_to_delete: Number(srCand.rows[0]?.[0] ?? 0),
    clinic_verification_runs_to_delete: Number(vrCand.rows[0]?.[0] ?? 0),
    notification_outbox_to_delete: Number(obCand.rows[0]?.[0] ?? 0),
  };

  if (!options.apply) {
    console.log(JSON.stringify({ mode: "dry-run", options, before, candidates }, null, 2));
    return;
  }

  const deletedScrapeRuns =
    candidates.scrape_runs_to_delete > 0
      ? await deleteInChunks(client, "scrape_runs", scrapeCutoffSql, 5000)
      : 0;

  const deletedVerificationRuns =
    candidates.clinic_verification_runs_to_delete > 0
      ? await deleteInChunks(client, "clinic_verification_runs", verificationCutoffSql, 5000)
      : 0;

  const deletedOutbox =
    candidates.notification_outbox_to_delete > 0
      ? await deleteInChunks(client, "notification_outbox", outboxCutoffSql, 5000)
      : 0;

  let optimizeStatus = "ok";
  try {
    await client.execute("PRAGMA optimize");
  } catch (error) {
    optimizeStatus = `skipped: ${error instanceof Error ? error.message : String(error)}`;
  }

  const after = await withDbRetry(() => getDbMetrics(client));

  console.log(
    JSON.stringify(
      {
        mode: "apply",
        options,
        before,
        candidates,
        deleted: {
          scrape_runs: deletedScrapeRuns,
          clinic_verification_runs: deletedVerificationRuns,
          notification_outbox: deletedOutbox,
        },
        optimizeStatus,
        after,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
