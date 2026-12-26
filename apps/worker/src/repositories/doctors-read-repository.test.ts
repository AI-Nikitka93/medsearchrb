import { strict as assert } from "node:assert";
import { test } from "node:test";

import type { SqlExecutor } from "../lib/db";
import { DoctorsReadRepository } from "./doctors-read-repository";

test("marks list doctors verified only for verified links to active Minsk clinics", async (t) => {
  const scenarios = [
    {
      name: "unverified Minsk clinic link",
      address: "г. Минск, ул. Примерная, 1",
      verificationStatus: "aggregator_only",
      verifiedOnClinicSite: 0,
      expectedVerified: false,
      expectedClinic: "Медцентр Тест",
    },
    {
      name: "clinic-site verified Minsk link",
      address: "г. Минск, ул. Примерная, 1",
      verificationStatus: "aggregator_only",
      verifiedOnClinicSite: 1,
      expectedVerified: true,
      expectedClinic: "Медцентр Тест",
    },
    {
      name: "official source Minsk link",
      address: "г. Минск, ул. Примерная, 1",
      verificationStatus: "official_source",
      verifiedOnClinicSite: 0,
      expectedVerified: true,
      expectedClinic: "Медцентр Тест",
    },
    {
      name: "verified link outside Minsk",
      address: "г. Брест, ул. Примерная, 1",
      verificationStatus: "official_source",
      verifiedOnClinicSite: 1,
      expectedVerified: false,
      expectedClinic: "",
    },
  ];

  for (const scenario of scenarios) {
    await t.test(scenario.name, async () => {
      const db = {
        execute: async (statement: string | { sql: string }) => {
          const sql = typeof statement === "string" ? statement : statement.sql;

          if (sql.includes("FROM doctor_search_docs")) {
            throw new Error("SQLITE_ERROR: no such table: doctor_search_docs");
          }

          if (sql.includes("COUNT(*) AS total")) {
            return { rows: [{ total: 1 }] };
          }

          if (sql.includes("WITH latest_reviews")) {
            return {
              rows: [
                {
                  id: "doctor-1",
                  slug: "doctor-one",
                  full_name: "Иван Иванов",
                  rating_avg: 4.9,
                  reviews_count: 18,
                },
              ],
            };
          }

          if (sql.includes("FROM doctor_specialties ds")) {
            return {
              rows: [
                {
                  doctor_id: "doctor-1",
                  name: "Кардиолог",
                  is_primary: 1,
                  sort_order: 1,
                },
              ],
            };
          }

          if (sql.includes("SELECT\n          dc.doctor_id,")) {
            return {
              rows: [
                {
                  doctor_id: "doctor-1",
                  name: "Медцентр Тест",
                  address: scenario.address,
                  verification_status: scenario.verificationStatus,
                  verified_on_clinic_site: scenario.verifiedOnClinicSite,
                },
              ],
            };
          }

          if (sql.includes("FROM doctor_clinics dc") && sql.includes("promotions p")) {
            return { rows: [] };
          }

          throw new Error(`Unexpected query in test: ${sql.slice(0, 80)}`);
        },
      } as unknown as SqlExecutor;

      const result = await new DoctorsReadRepository().list(db, {
        page: 1,
        perPage: 20,
      });

      assert.equal(result.rows[0]?.clinics_csv, scenario.expectedClinic);
      assert.equal(result.rows[0]?.verified_clinic, scenario.expectedVerified);
    });
  }
});

test("uses materialized doctor_search_docs fast path in 1 round-trip and escapes LIKE wildcards", async () => {
  const captured: Array<{ sql: string; args: unknown[] }> = [];
  const db = {
    execute: async (statement: string | { sql: string; args?: unknown[] }) => {
      const sql = typeof statement === "string" ? statement : statement.sql;
      const args = typeof statement === "string" ? [] : (statement.args ?? []);
      captured.push({ sql, args });
      return {
        rows: [
          {
            id: "doc-fast-1",
            slug: "ivan-ivanov-1",
            full_name: "Иван Иванов",
            specialties_csv: "Хирург",
            clinics_csv: "ЛОДЭ",
            verified_clinic: 1,
            promo_title: "Скидка 10%",
            rating_avg: 4.9,
            reviews_count: 42,
            total_count: 1,
          },
        ],
      };
    },
  } as unknown as SqlExecutor;

  const result = await new DoctorsReadRepository().list(db, {
    q: "100%_тест",
    specialty: "hirurg",
    clinic: "lode",
    page: 1,
    perPage: 20,
  });

  assert.equal(captured.length, 1);
  assert.ok(captured[0]!.sql.includes("FROM doctor_search_docs"));
  assert.ok(captured[0]!.sql.includes("ESCAPE '\\'"));
  assert.equal(captured[0]!.args[0], "%100\\%\\_тест%");
  assert.equal(captured[0]!.args[1], "|hirurg|");
  assert.equal(captured[0]!.args[2], "|lode|");
  assert.equal(result.total, 1);
  assert.equal(result.rows[0]?.verified_clinic, true);
  assert.equal(result.rows[0]?.promo_title, "Скидка 10%");
});

test("handles excluded catalog queries on fast path using search_blob_no_clinics", async () => {
  let capturedSql = "";
  const db = {
    execute: async (statement: string | { sql: string }) => {
      const sql = typeof statement === "string" ? statement : statement.sql;
      if (sql.includes("SELECT 1 AS ok FROM doctor_search_docs LIMIT 1")) {
        return { rows: [{ ok: 1 }] };
      }
      capturedSql = sql;
      return { rows: [] };
    },
  } as unknown as SqlExecutor;

  const result = await new DoctorsReadRepository().list(db, {
    q: "ветеринар",
    page: 1,
    perPage: 20,
  });

  assert.ok(capturedSql.includes("search_blob_no_clinics LIKE ?"));
  assert.equal(result.total, 0);
  assert.deepEqual(result.rows, []);
});

test("issues accurate count query when fast-path page is past the end", async () => {
  const calls: string[] = [];
  const db = {
    execute: async (statement: string | { sql: string }) => {
      const sql = typeof statement === "string" ? statement : statement.sql;
      calls.push(sql);
      if (sql.includes("COUNT(*) OVER()")) {
        return { rows: [] };
      }
      return { rows: [{ total: 12 }] };
    },
  } as unknown as SqlExecutor;

  const result = await new DoctorsReadRepository().list(db, {
    page: 5,
    perPage: 20,
  });

  assert.equal(calls.length, 2);
  assert.equal(result.total, 12);
  assert.deepEqual(result.rows, []);
});

test("falls back to legacy query when doctor_search_docs exists but is empty", async () => {
  let fellBackToLegacy = false;
  const db = {
    execute: async (statement: string | { sql: string }) => {
      const sql = typeof statement === "string" ? statement : statement.sql;
      if (sql.includes("FROM doctor_search_docs")) {
        return { rows: [] };
      }
      if (sql.includes("COUNT(*) AS total")) {
        fellBackToLegacy = true;
        return { rows: [{ total: 1 }] };
      }
      if (sql.includes("WITH latest_reviews")) {
        return {
          rows: [
            {
              id: "legacy-1",
              slug: "legacy-doc",
              full_name: "Петр Петров",
              rating_avg: 5,
              reviews_count: 10,
            },
          ],
        };
      }
      return { rows: [] };
    },
  } as unknown as SqlExecutor;

  const result = await new DoctorsReadRepository().list(db, {
    q: "хирург",
    page: 1,
    perPage: 20,
  });

  assert.equal(fellBackToLegacy, true);
  assert.equal(result.total, 1);
  assert.equal(result.rows[0]?.id, "legacy-1");
});
