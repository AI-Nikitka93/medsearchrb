import type { SqlExecutor } from "../lib/db";
import {
  countNameTokens,
  decodeEscapedUnicode,
  isMedicalClinicName,
  isMedicalSpecialtyName,
  isMinskClinicAddress,
  normalizeText,
} from "../utils/normalize";

export type RefreshReadModelsResult = {
  reviewStatsRows: number;
  searchDocsRows: number;
  removedStaleDocs: number;
  mode: "full" | "partial";
  durationMs: number;
};

type RefreshOptions = {
  doctorIds?: string[];
  chunkSize?: number;
  nowIso?: string;
};

type ReviewStatRow = {
  doctor_id: string;
  rating_avg: number | null;
  reviews_count: number;
  review_sources_count: number;
};

type DoctorBaseRow = {
  id: string;
  slug: string;
  full_name: string;
  normalized_name: string | null;
};

type SpecialtyRow = {
  doctor_id: string;
  slug: string;
  name: string;
  normalized_name: string | null;
  is_primary: number;
  sort_order: number;
};

type ClinicRow = {
  doctor_id: string;
  slug: string;
  name: string;
  normalized_name: string | null;
  address: string | null;
  verification_status: string | null;
  verified_on_clinic_site: number | null;
};

type PromoRow = {
  doctor_id: string;
  title: string;
  address: string | null;
};

type BatchableExecutor = SqlExecutor & {
  batch?: (
    statements: Array<{ sql: string; args?: Array<string | number | null> }>,
    mode?: "write" | "read" | "deferred",
  ) => Promise<unknown>;
};

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

function encodeKeys(values: Iterable<string>): string {
  const unique = new Set<string>();
  for (const raw of values) {
    const trimmed = raw.trim();
    if (trimmed) {
      unique.add(trimmed);
    }
  }
  if (unique.size === 0) {
    return "";
  }
  return `|${Array.from(unique).join("|")}|`;
}

async function execStatements(
  db: BatchableExecutor,
  statements: Array<{ sql: string; args: Array<string | number | null> }>,
) {
  if (statements.length === 0) {
    return;
  }

  if (typeof db.batch === "function") {
    await db.batch(statements, "write");
    return;
  }

  for (const statement of statements) {
    await db.execute(statement);
  }
}

export async function refreshDoctorReadModels(
  db: BatchableExecutor,
  options: RefreshOptions = {},
): Promise<RefreshReadModelsResult> {
  const startedAt = Date.now();
  const nowIso = options.nowIso ?? new Date().toISOString();
  const chunkSize = Math.max(50, Math.min(500, Math.floor(options.chunkSize ?? 200)));
  const requestedIds = options.doctorIds
    ? Array.from(new Set(options.doctorIds.filter(Boolean)))
    : null;
  const mode: "full" | "partial" = requestedIds ? "partial" : "full";

  // 1. Load target visible doctors
  let doctors: DoctorBaseRow[];
  if (requestedIds) {
    if (requestedIds.length === 0) {
      return {
        reviewStatsRows: 0,
        searchDocsRows: 0,
        removedStaleDocs: 0,
        mode,
        durationMs: Date.now() - startedAt,
      };
    }

    doctors = [];
    for (let i = 0; i < requestedIds.length; i += chunkSize) {
      const slice = requestedIds.slice(i, i + chunkSize);
      const res = await db.execute({
        sql: `
          SELECT id, slug, full_name, normalized_name
          FROM doctors
          WHERE id IN (${placeholders(slice.length)})
            AND is_hidden = 0
            AND opt_out = 0
        `,
        args: slice,
      });
      doctors.push(...(res.rows as unknown as DoctorBaseRow[]));
    }
  } else {
    const res = await db.execute({
      sql: `
        SELECT id, slug, full_name, normalized_name
        FROM doctors
        WHERE is_hidden = 0
          AND opt_out = 0
        ORDER BY id ASC
      `,
      args: [],
    });
    doctors = res.rows as unknown as DoctorBaseRow[];
  }

  // 2. Refresh doctor_review_stats for full or partial set
  let reviewStatsRows = 0;
  let searchDocsRows = 0;
  const keptDoctorIds = new Set<string>();

  for (let i = 0; i < doctors.length; i += chunkSize) {
    const chunk = doctors.slice(i, i + chunkSize);
    const ids = chunk.map((row) => String(row.id));
    const inSql = placeholders(ids.length);

    const [reviewsRes, specialtiesRes, clinicsRes, promosRes] = await Promise.all([
      db.execute({
        sql: `
          WITH latest_reviews AS (
            SELECT
              doctor_id,
              source_name,
              rating_avg,
              CASE
                WHEN LOWER(source_name) = 'ydoc'
                  AND rating_avg IS NULL
                  AND reviews_count >= 100
                  THEN 0
                ELSE reviews_count
              END AS reviews_count,
              ROW_NUMBER() OVER (
                PARTITION BY doctor_id, source_name
                ORDER BY captured_at DESC
              ) AS row_num
            FROM reviews_summary
            WHERE doctor_id IN (${inSql})
          )
          SELECT
            doctor_id,
            CASE
              WHEN SUM(CASE WHEN rating_avg IS NOT NULL AND reviews_count > 0 THEN reviews_count ELSE 0 END) > 0
                THEN ROUND(
                  SUM(CASE WHEN rating_avg IS NOT NULL THEN rating_avg * reviews_count ELSE 0 END) * 1.0 /
                  SUM(CASE WHEN rating_avg IS NOT NULL AND reviews_count > 0 THEN reviews_count ELSE 0 END),
                  1
                )
              ELSE ROUND(MAX(CASE WHEN rating_avg IS NOT NULL AND reviews_count > 0 THEN rating_avg END), 1)
            END AS rating_avg,
            SUM(reviews_count) AS reviews_count,
            COUNT(*) AS review_sources_count
          FROM latest_reviews
          WHERE row_num = 1
          GROUP BY doctor_id
        `,
        args: ids,
      }),
      db.execute({
        sql: `
          SELECT ds.doctor_id, s.slug, s.name, s.normalized_name, ds.is_primary, s.sort_order
          FROM doctor_specialties ds
          INNER JOIN specialties s ON s.id = ds.specialty_id
          WHERE ds.doctor_id IN (${inSql})
          ORDER BY ds.doctor_id ASC, ds.is_primary DESC, s.sort_order ASC, s.name ASC
        `,
        args: ids,
      }),
      db.execute({
        sql: `
          SELECT
            dc.doctor_id,
            c.slug,
            c.name,
            c.normalized_name,
            c.address,
            dc.verification_status,
            dc.verified_on_clinic_site
          FROM doctor_clinics dc
          INNER JOIN clinics c ON c.id = dc.clinic_id
          WHERE dc.doctor_id IN (${inSql})
            AND dc.is_active = 1
            AND c.is_hidden = 0
            AND c.opt_out = 0
          ORDER BY dc.doctor_id ASC, c.name ASC
        `,
        args: ids,
      }),
      db.execute({
        sql: `
          SELECT dc.doctor_id, p.title, c.address
          FROM doctor_clinics dc
          INNER JOIN promotions p ON p.clinic_id = dc.clinic_id
          INNER JOIN clinics c ON c.id = p.clinic_id
          WHERE dc.doctor_id IN (${inSql})
            AND dc.is_active = 1
            AND p.is_active = 1
            AND p.is_hidden = 0
            AND (p.ends_at IS NULL OR date(p.ends_at) >= date('now'))
            AND c.is_hidden = 0
            AND c.opt_out = 0
            AND (p.doctor_id = dc.doctor_id OR p.doctor_id IS NULL)
          ORDER BY dc.doctor_id ASC, COALESCE(p.ends_at, '9999-12-31T00:00:00Z') ASC, p.updated_at DESC
        `,
        args: ids,
      }),
    ]);

    const reviewMap = new Map<string, ReviewStatRow>();
    for (const raw of reviewsRes.rows as unknown as ReviewStatRow[]) {
      reviewMap.set(String(raw.doctor_id), {
        doctor_id: String(raw.doctor_id),
        rating_avg: raw.rating_avg === null ? null : Number(raw.rating_avg),
        reviews_count: Number(raw.reviews_count ?? 0),
        review_sources_count: Number(raw.review_sources_count ?? 0),
      });
    }

    const specNamesByDoc = new Map<string, string[]>();
    const specKeysByDoc = new Map<string, Set<string>>();
    for (const raw of specialtiesRes.rows as unknown as SpecialtyRow[]) {
      const doctorId = String(raw.doctor_id);
      const decodedName = decodeEscapedUnicode(String(raw.name)).trim();
      if (!decodedName || !isMedicalSpecialtyName(decodedName)) {
        continue;
      }

      const names = specNamesByDoc.get(doctorId) ?? [];
      if (!names.includes(decodedName)) {
        names.push(decodedName);
      }
      specNamesByDoc.set(doctorId, names);

      const keys = specKeysByDoc.get(doctorId) ?? new Set<string>();
      keys.add(normalizeText(String(raw.slug)));
      keys.add(normalizeText(String(raw.normalized_name ?? decodedName)));
      specKeysByDoc.set(doctorId, keys);
    }

    const clinicsByDoc = new Map<
      string,
      { names: string[]; keys: Set<string>; verified: boolean }
    >();
    for (const raw of clinicsRes.rows as unknown as ClinicRow[]) {
      const clinicName = String(raw.name).trim();
      if (!clinicName || !isMedicalClinicName(clinicName)) {
        continue;
      }
      if (!isMinskClinicAddress(raw.address ? String(raw.address) : null)) {
        continue;
      }

      const doctorId = String(raw.doctor_id);
      const entry = clinicsByDoc.get(doctorId) ?? {
        names: [],
        keys: new Set<string>(),
        verified: false,
      };
      if (!entry.names.includes(clinicName)) {
        entry.names.push(clinicName);
      }
      entry.keys.add(normalizeText(String(raw.slug)));
      entry.keys.add(normalizeText(String(raw.normalized_name ?? clinicName)));
      if (
        Number(raw.verified_on_clinic_site ?? 0) === 1 ||
        String(raw.verification_status ?? "") === "official_source"
      ) {
        entry.verified = true;
      }
      clinicsByDoc.set(doctorId, entry);
    }

    const promoByDoc = new Map<string, string>();
    for (const raw of promosRes.rows as unknown as PromoRow[]) {
      const doctorId = String(raw.doctor_id);
      if (promoByDoc.has(doctorId)) {
        continue;
      }
      if (!isMinskClinicAddress(raw.address ? String(raw.address) : null)) {
        continue;
      }
      const title = String(raw.title).trim();
      if (title) {
        promoByDoc.set(doctorId, title);
      }
    }

    const statements: Array<{ sql: string; args: Array<string | number | null> }> = [];
    const docsToDeleteFromIndex: string[] = [];

    for (const doctor of chunk) {
      const doctorId = String(doctor.id);
      const review = reviewMap.get(doctorId);
      if (review) {
        statements.push({
          sql: `
            INSERT INTO doctor_review_stats (doctor_id, rating_avg, reviews_count, review_sources_count, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(doctor_id) DO UPDATE SET
              rating_avg = excluded.rating_avg,
              reviews_count = excluded.reviews_count,
              review_sources_count = excluded.review_sources_count,
              updated_at = excluded.updated_at
          `,
          args: [
            doctorId,
            review.rating_avg,
            review.reviews_count,
            review.review_sources_count,
            nowIso,
          ],
        });
        reviewStatsRows += 1;
      } else {
        statements.push({
          sql: `DELETE FROM doctor_review_stats WHERE doctor_id = ?`,
          args: [doctorId],
        });
      }

      const fullName = String(doctor.full_name).trim();
      const specNames = specNamesByDoc.get(doctorId) ?? [];
      const clinicInfo = clinicsByDoc.get(doctorId);

      // Same visibility rules as DoctorsService.list() + DoctorsReadRepository.list()
      const isPublicSearchable =
        specNames.length > 0 &&
        countNameTokens(fullName) >= 2 &&
        Boolean(clinicInfo && clinicInfo.names.length > 0);

      if (!isPublicSearchable) {
        docsToDeleteFromIndex.push(doctorId);
        continue;
      }

      const slug = String(doctor.slug);
      const normName = normalizeText(String(doctor.normalized_name ?? fullName));
      const specialtiesCsv = specNames.join(",");
      const specialtyKeys = encodeKeys(specKeysByDoc.get(doctorId) ?? []);
      const clinicsCsv = clinicInfo!.names.join(",");
      const clinicKeys = encodeKeys(clinicInfo!.keys);
      const specsNorm = specNames.map((n) => normalizeText(n)).join(" ");
      const clinicsNorm = clinicInfo!.names.map((n) => normalizeText(n)).join(" ");
      const searchBlobNoClinics = normalizeText([slug, normName, specsNorm].join(" "));
      const searchBlob = normalizeText([searchBlobNoClinics, clinicsNorm].join(" "));
      const promoTitle = promoByDoc.get(doctorId) ?? null;

      statements.push({
        sql: `
          INSERT INTO doctor_search_docs (
            doctor_id, slug, full_name, normalized_name,
            specialties_csv, specialty_keys, clinics_csv, clinic_keys,
            verified_clinic, promo_title, rating_avg, reviews_count,
            search_blob, search_blob_no_clinics, updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(doctor_id) DO UPDATE SET
            slug = excluded.slug,
            full_name = excluded.full_name,
            normalized_name = excluded.normalized_name,
            specialties_csv = excluded.specialties_csv,
            specialty_keys = excluded.specialty_keys,
            clinics_csv = excluded.clinics_csv,
            clinic_keys = excluded.clinic_keys,
            verified_clinic = excluded.verified_clinic,
            promo_title = excluded.promo_title,
            rating_avg = excluded.rating_avg,
            reviews_count = excluded.reviews_count,
            search_blob = excluded.search_blob,
            search_blob_no_clinics = excluded.search_blob_no_clinics,
            updated_at = excluded.updated_at
        `,
        args: [
          doctorId,
          slug,
          fullName,
          normName,
          specialtiesCsv,
          specialtyKeys,
          clinicsCsv,
          clinicKeys,
          clinicInfo!.verified ? 1 : 0,
          promoTitle,
          review?.rating_avg ?? null,
          review?.reviews_count ?? 0,
          searchBlob,
          searchBlobNoClinics,
          nowIso,
        ],
      });
      keptDoctorIds.add(doctorId);
      searchDocsRows += 1;
    }

    if (docsToDeleteFromIndex.length > 0) {
      statements.push({
        sql: `DELETE FROM doctor_search_docs WHERE doctor_id IN (${placeholders(docsToDeleteFromIndex.length)})`,
        args: docsToDeleteFromIndex,
      });
    }

    await execStatements(db, statements);
  }

  // 3. Remove stale rows (hidden/opt_out/deleted doctors)
  let removedStaleDocs = 0;
  if (mode === "full") {
    const deleteRes = await db.execute({
      sql: `DELETE FROM doctor_search_docs WHERE updated_at <> ?`,
      args: [nowIso],
    });
    removedStaleDocs += Number(deleteRes.rowsAffected ?? 0);
    await db.execute({
      sql: `DELETE FROM doctor_review_stats WHERE updated_at <> ?`,
      args: [nowIso],
    });
  } else if (requestedIds) {
    const missingIds = requestedIds.filter((id) => !keptDoctorIds.has(id));
    for (let i = 0; i < missingIds.length; i += chunkSize) {
      const slice = missingIds.slice(i, i + chunkSize);
      const delRes = await db.execute({
        sql: `DELETE FROM doctor_search_docs WHERE doctor_id IN (${placeholders(slice.length)})`,
        args: slice,
      });
      removedStaleDocs += Number(delRes.rowsAffected ?? 0);
    }
  }

  return {
    reviewStatsRows,
    searchDocsRows,
    removedStaleDocs,
    mode,
    durationMs: Date.now() - startedAt,
  };
}
