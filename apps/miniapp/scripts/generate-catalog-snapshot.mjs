import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@libsql/client";
import { classifySnapshotFallback } from "./lib/snapshot-freshness.mjs";
import { pruneObsoleteVersionedSnapshots } from "./lib/snapshot-files.mjs";

const miniappRoot = process.cwd();
const repoRoot = path.resolve(miniappRoot, "..", "..");
const outputDir = path.join(miniappRoot, "public", "data");
const outputPath = path.join(outputDir, "catalog.json");
const overviewOutputPath = path.join(outputDir, "catalog-overview.json");
const doctorsListOutputPath = path.join(outputDir, "catalog-list.json");
const promotionsOutputPath = path.join(outputDir, "promotions.json");
const generatedDir = path.join(miniappRoot, "lib", "generated");
const snapshotVersionModulePath = path.join(
  generatedDir,
  "snapshot-version.ts",
);
const envFiles = [
  path.join(repoRoot, ".env.local"),
  path.join(repoRoot, ".env"),
  path.join(repoRoot, ".env.txt"),
];

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const raw = fs.readFileSync(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

for (const envFile of envFiles) {
  loadEnvFile(envFile);
}

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !authToken) {
  console.error(
    'BLOCKER: TURSO_DATABASE_URL or TURSO_AUTH_TOKEN is missing. Add them to ".env" or ".env.txt" at repo root before building the mini app.',
  );
  process.exit(1);
}

const client = createClient({ url, authToken });

const NON_MEDICAL_SPECIALTY_PATTERNS = [
  /парикмах/u,
  /барбер/u,
  /бровист/u,
  /визаж/u,
  /стилист/u,
  /мастер/u,
  /маникюр/u,
  /педикюр/u,
  /шугар/u,
  /депиляц/u,
  /эпиляц/u,
  /ресниц/u,
  /перманентн/u,
  /макияж/u,
  /косметик/u,
  /косметолог/u,
  /дерматокосмет/u,
  /массаж/u,
  /йог/u,
  /инструктор/u,
  /администратор/u,
  /медрегистратор/u,
  /нутрициолог/u,
  /подолог/u,
  /подиатр/u,
  /липокоррек/u,
  /пирсинг/u,
  /узкопрофильн/u,
  /специалист по/u,
  /^специалист$/u,
  /уходу за телом/u,
  /грудному вскармливанию/u,
  /тренер/u,
  /преподавател/u,
  /воспитател/u,
  /спа/u,
  /тату/u,
  /ветеринар/u,
];

const NON_MEDICAL_CLINIC_PATTERNS = [
  /ветеринар/u,
  /ветцентр/u,
  /ветклиник/u,
  /ветмед/u,
  /ветмир/u,
  /доктор вет/u,
  /альфа-вет/u,
  /wellvet/u,
  /animal clinic/u,
  /энимал/u,
  /pets?\s*health/u,
  /zoohelp/u,
  /зооклиник/u,
  /зоовет/u,
  /девять жизней/u,
  /питомец/u,
  /главное хвост/u,
  /базылевск/u,
  /умная ветеринар/u,
];

const CYRILLIC_MAP = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ы: "y",
  э: "e",
  ю: "yu",
  я: "ya",
  ь: "",
  ъ: "",
};

function normalizeSpecialtyName(value) {
  return String(value ?? "")
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replaceAll("ё", "е")
    .replace(/\s+/g, " ");
}

function decodeEscapedUnicode(value) {
  return String(value ?? "").replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
}

function normalizeHumanText(value) {
  return decodeEscapedUnicode(value).replace(/\s+/g, " ").trim();
}

function slugify(value, fallback = "item") {
  const normalized = normalizeSpecialtyName(value)
    .split("")
    .map((char) => CYRILLIC_MAP[char] ?? char)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || fallback;
}

function normalizeSpecialtySlug(value, name, id) {
  const rawSlug = String(value ?? "").trim();
  if (!/^u[0-9a-fA-F]{4}/.test(rawSlug)) {
    return rawSlug || `${slugify(name, "specialty")}-${String(id).slice(0, 8)}`;
  }

  return `${slugify(name, "specialty")}-${String(id).slice(0, 8)}`;
}

function isMedicalSpecialtyName(value) {
  const normalized = normalizeSpecialtyName(normalizeHumanText(value));
  if (!normalized) {
    return false;
  }

  return !NON_MEDICAL_SPECIALTY_PATTERNS.some((pattern) => pattern.test(normalized));
}

function isMedicalClinicName(value) {
  const normalized = normalizeSpecialtyName(value);
  if (!normalized) {
    return false;
  }

  return !NON_MEDICAL_CLINIC_PATTERNS.some((pattern) => pattern.test(normalized));
}

function normalizeLocationText(value) {
  return String(value ?? "")
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replaceAll("ё", "е")
    .replace(/[.,/№()"«»-]+/g, " ")
    .replace(/\s+/g, " ");
}

function splitLocationSegments(value) {
  return String(value ?? "")
    .split(/[;,]/)
    .map((segment) => normalizeLocationText(segment))
    .filter(Boolean);
}

function hasNormalizedWord(value, word) {
  return new RegExp(`(^|\\s)${word}($|\\s)`, "u").test(value);
}

const OUTSIDE_MINSK_AREA_PATTERNS = [
  /минск(?:ий|ого)?\s+район/u,
  /район\s+минск/u,
  /минский\s*р[-\s]*н/u,
  /минск(?:ая)?\s+обл/u,
  /боровлян/u,
  /жданович/u,
  /копищ/u,
  /лесн(?:ой|ого)/u,
  /тарасов/u,
  /колодищ/u,
  /аксаковщин/u,
  /юхновк/u,
  /королев\s*стан/u,
  /валерьянов/u,
  /сельсовет/u,
  /сениц/u,
];

const OUTSIDE_MINSK_SEGMENT_PATTERNS = [
  /(^|\s)(аг|агрогородок|дер|деревня|пос|поселок|с\/с)($|\s)/u,
  /(^|\s)(брест|витебск|гомель|гродно|могилев|борисов|жодино|заславль|дзержинск|столбцы|смолевичи|фаниполь|барановичи|пинск|молодечно|нарочь)($|\s)/u,
];

const STREET_SEGMENT_PATTERN =
  /^(ул|улица|пр|просп|проспект|пер|переулок|тракт|бульвар|б\s*р|пл|площадь|наб|набережная|шоссе|мкад)\b/u;

function isMinskClinicAddress(value) {
  const normalized = normalizeLocationText(value);
  if (!normalized) {
    return false;
  }

  if (OUTSIDE_MINSK_AREA_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return false;
  }

  const segments = splitLocationSegments(value);
  if (
    segments.some((segment) =>
      OUTSIDE_MINSK_SEGMENT_PATTERNS.some((pattern) => pattern.test(segment)),
    )
  ) {
    return false;
  }

  if (hasNormalizedWord(normalized, "минск")) {
    return true;
  }

  return segments.length > 0 && STREET_SEGMENT_PATTERN.test(segments[0]);
}

function hasValidDoctorName(value) {
  return String(value ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length >= 2;
}

function toSnapshotVersion(value) {
  return String(value ?? "")
    .trim()
    .replace(/[^0-9a-z]+/gi, "")
    .toLowerCase();
}

function getExistingSnapshotFreshness() {
  try {
    const overview = JSON.parse(fs.readFileSync(overviewOutputPath, "utf8"));
    const versionModule = fs.readFileSync(snapshotVersionModulePath, "utf8");
    const actualVersion =
      versionModule.match(/SNAPSHOT_VERSION\s*=\s*["']([^"']+)["']/u)?.[1] ??
      null;
    const expectedVersion = toSnapshotVersion(overview.generated_at);
    const versionedPaths = actualVersion
      ? [
          path.join(outputDir, `catalog.${actualVersion}.json`),
          path.join(outputDir, `catalog-overview.${actualVersion}.json`),
          path.join(outputDir, `catalog-list.${actualVersion}.json`),
          path.join(outputDir, `promotions.${actualVersion}.json`),
        ]
      : [];
    const requiredPaths = [
      outputPath,
      overviewOutputPath,
      doctorsListOutputPath,
      promotionsOutputPath,
      ...versionedPaths,
    ];
    const hasAllSnapshotFiles =
      versionedPaths.length === 4 && requiredPaths.every(fs.existsSync);
    const versionedOverview = hasAllSnapshotFiles
      ? JSON.parse(fs.readFileSync(versionedPaths[1], "utf8"))
      : null;

    return classifySnapshotFallback({
      generatedAt: overview.generated_at,
      versionedGeneratedAt: versionedOverview?.generated_at,
      expectedVersion,
      actualVersion,
      hasAllSnapshotFiles,
    });
  } catch {
    return "unknown";
  }
}

function reuseExistingSnapshotsOrThrow(error) {
  const snapshotFreshness = getExistingSnapshotFreshness();
  if (snapshotFreshness !== "fresh") {
    const reason =
      snapshotFreshness === "stale"
        ? "the active versioned snapshot is older than 24 hours"
        : "the canonical and versioned snapshot files are missing, out of sync, or have no trustworthy generation time";
    throw new Error(
      `Cannot reuse an old catalog snapshot after live generation failed: ${reason}.`,
      { cause: error },
    );
  }

  const message = error instanceof Error ? error.message : String(error);
  console.warn(
    JSON.stringify({
      warning:
        "Falling back to existing snapshot files because live snapshot generation failed.",
      output: outputPath,
      overview_output: overviewOutputPath,
      error: message,
    }),
  );
  process.exit(0);
}

async function executeQuery(sql) {
  try {
    return await client.execute(sql);
  } catch (error) {
    reuseExistingSnapshotsOrThrow(error);
  }
}

const visibleDoctorsResult = await executeQuery(`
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
      captured_at,
      ROW_NUMBER() OVER (
        PARTITION BY doctor_id, source_name
        ORDER BY captured_at DESC
      ) AS row_num
    FROM reviews_summary
    WHERE doctor_id IS NOT NULL
  ),
  aggregated_reviews AS (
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
      SUM(reviews_count) AS reviews_count
    FROM latest_reviews
    WHERE row_num = 1
    GROUP BY doctor_id
  )
  SELECT
    d.id,
    d.slug,
    d.full_name,
    d.description_short,
    ar.rating_avg,
    COALESCE(ar.reviews_count, 0) AS reviews_count
  FROM doctors d
  LEFT JOIN aggregated_reviews ar ON ar.doctor_id = d.id
  WHERE d.is_hidden = 0
    AND d.opt_out = 0
  ORDER BY COALESCE(ar.reviews_count, 0) DESC, d.full_name ASC
`);

const specialtiesResult = await executeQuery(`
  SELECT
    ds.doctor_id,
    s.id,
    s.slug,
    s.name,
    ds.is_primary
  FROM doctor_specialties ds
  INNER JOIN specialties s ON s.id = ds.specialty_id
  INNER JOIN doctors d ON d.id = ds.doctor_id
  WHERE d.is_hidden = 0
    AND d.opt_out = 0
  ORDER BY ds.doctor_id ASC, ds.is_primary DESC, s.sort_order ASC, s.name ASC
`);

const clinicsResult = await executeQuery(`
  SELECT
    dc.doctor_id,
    c.id AS clinic_id,
    c.slug AS clinic_slug,
    c.name AS clinic_name,
    c.address,
    c.site_url,
    COALESCE(dc.official_booking_url, dc.booking_url, dc.aggregator_booking_url) AS booking_url,
    COALESCE(dc.official_profile_url, dc.profile_url, dc.aggregator_profile_url) AS profile_url,
    dc.official_booking_url,
    dc.official_profile_url,
    dc.aggregator_booking_url,
    dc.aggregator_profile_url,
    dc.verification_status,
    dc.verified_on_clinic_site,
    dc.last_verified_at
  FROM doctor_clinics dc
  INNER JOIN clinics c ON c.id = dc.clinic_id
  INNER JOIN doctors d ON d.id = dc.doctor_id
  WHERE dc.is_active = 1
    AND c.is_hidden = 0
    AND c.opt_out = 0
    AND d.is_hidden = 0
    AND d.opt_out = 0
  ORDER BY dc.doctor_id ASC, c.name ASC
`);

const doctorSourcesResult = await executeQuery(`
  SELECT
    ds.doctor_id,
    ds.source_name,
    ds.source_url,
    MAX(ds.last_seen_at) AS last_seen_at
  FROM doctor_sources ds
  INNER JOIN doctors d ON d.id = ds.doctor_id
  LEFT JOIN clinics c ON c.id = ds.clinic_id
  WHERE d.is_hidden = 0
    AND d.opt_out = 0
    AND (ds.clinic_id IS NULL OR (c.is_hidden = 0 AND c.opt_out = 0))
  GROUP BY ds.doctor_id, ds.source_name, ds.source_url
  ORDER BY ds.doctor_id ASC, ds.source_name ASC, ds.source_url ASC
`);

const reviewsResult = await executeQuery(`
  WITH ranked_reviews AS (
    SELECT
      r.doctor_id,
      r.source_name,
      r.source_page_url,
      r.rating_avg,
      CASE
        WHEN LOWER(r.source_name) = 'ydoc'
          AND r.rating_avg IS NULL
          AND r.reviews_count >= 100
          THEN 0
        ELSE r.reviews_count
      END AS reviews_count,
      r.captured_at,
      ROW_NUMBER() OVER (
        PARTITION BY r.doctor_id, r.source_name
        ORDER BY r.captured_at DESC
      ) AS row_num
    FROM reviews_summary r
    INNER JOIN doctors d ON d.id = r.doctor_id
    WHERE r.doctor_id IS NOT NULL
      AND d.is_hidden = 0
      AND d.opt_out = 0
  )
SELECT
  doctor_id,
  source_name,
  source_page_url,
  CASE
    WHEN reviews_count > 0 THEN rating_avg
    ELSE NULL
  END AS rating_avg,
  reviews_count,
  captured_at
FROM ranked_reviews
WHERE row_num = 1
ORDER BY doctor_id ASC, reviews_count DESC, source_name ASC
`);

const doctorPromotionsResult = await executeQuery(`
  SELECT
    dc.doctor_id,
    p.id,
    p.title,
    p.source_url,
    p.ends_at,
    c.id AS clinic_id,
    c.slug AS clinic_slug,
    c.name AS clinic_name,
    c.address AS clinic_address
  FROM doctor_clinics dc
  INNER JOIN promotions p ON p.clinic_id = dc.clinic_id
  INNER JOIN clinics c ON c.id = p.clinic_id
  INNER JOIN doctors d ON d.id = dc.doctor_id
  WHERE dc.is_active = 1
    AND p.is_active = 1
    AND p.is_hidden = 0
    AND c.is_hidden = 0
    AND c.opt_out = 0
    AND d.is_hidden = 0
    AND d.opt_out = 0
    AND (p.doctor_id = dc.doctor_id OR p.doctor_id IS NULL)
  ORDER BY dc.doctor_id ASC, COALESCE(p.ends_at, '9999-12-31T00:00:00Z') ASC, p.updated_at DESC
`);

const promotionsResult = await executeQuery(`
  SELECT
    p.id,
    p.title,
    p.source_url,
    p.ends_at,
    c.id AS clinic_id,
    c.slug AS clinic_slug,
    c.name AS clinic_name,
    c.address AS clinic_address,
    d.id AS doctor_id,
    d.slug AS doctor_slug,
    d.full_name AS doctor_name
  FROM promotions p
  INNER JOIN clinics c ON c.id = p.clinic_id
  LEFT JOIN doctors d ON d.id = p.doctor_id
  WHERE p.is_active = 1
    AND p.is_hidden = 0
    AND c.is_hidden = 0
    AND c.opt_out = 0
    AND (d.id IS NULL OR (d.is_hidden = 0 AND d.opt_out = 0))
  ORDER BY COALESCE(p.ends_at, '9999-12-31T00:00:00Z') ASC, p.updated_at DESC
`);

const specialtiesByDoctorId = new Map();
for (const row of specialtiesResult.rows) {
  const specialtyName = normalizeHumanText(row.name);
  if (!isMedicalSpecialtyName(specialtyName)) {
    continue;
  }

  const doctorId = String(row.doctor_id);
  const current = specialtiesByDoctorId.get(doctorId) ?? [];
  if (current.some((item) => item.id === String(row.id) || item.name === specialtyName)) {
    continue;
  }

  current.push({
    id: String(row.id),
    slug: normalizeSpecialtySlug(row.slug, specialtyName, row.id),
    name: specialtyName,
    is_primary: Number(row.is_primary ?? 0) === 1,
  });
  specialtiesByDoctorId.set(doctorId, current);
}

const clinicsByDoctorId = new Map();
for (const row of clinicsResult.rows) {
  if (
    !isMedicalClinicName(row.clinic_name) ||
    !isMinskClinicAddress(row.address)
  ) {
    continue;
  }

  const doctorId = String(row.doctor_id);
  const current = clinicsByDoctorId.get(doctorId) ?? [];
  const clinicId = String(row.clinic_id);
  if (current.some((item) => item.id === clinicId)) {
    continue;
  }

  current.push({
    id: clinicId,
    slug: String(row.clinic_slug),
    name: String(row.clinic_name),
    address: row.address ? String(row.address) : null,
    site_url: row.site_url ? String(row.site_url) : null,
    booking_url: row.booking_url ? String(row.booking_url) : null,
    profile_url: row.profile_url ? String(row.profile_url) : null,
    official_booking_url: row.official_booking_url
      ? String(row.official_booking_url)
      : null,
    official_profile_url: row.official_profile_url
      ? String(row.official_profile_url)
      : null,
    aggregator_booking_url: row.aggregator_booking_url
      ? String(row.aggregator_booking_url)
      : null,
    aggregator_profile_url: row.aggregator_profile_url
      ? String(row.aggregator_profile_url)
      : null,
    verification_status: row.verification_status
      ? String(row.verification_status)
      : "aggregator_only",
    verified_on_clinic_site: Number(row.verified_on_clinic_site ?? 0) === 1,
    last_verified_at: row.last_verified_at ? String(row.last_verified_at) : null,
  });
  clinicsByDoctorId.set(doctorId, current);
}

const sourcesByDoctorId = new Map();
for (const row of doctorSourcesResult.rows) {
  if (!row.source_url) {
    continue;
  }

  const doctorId = String(row.doctor_id);
  const current = sourcesByDoctorId.get(doctorId) ?? [];
  current.push({
    source_name: String(row.source_name),
    source_url: String(row.source_url),
    last_seen_at: row.last_seen_at ? String(row.last_seen_at) : null,
  });
  sourcesByDoctorId.set(doctorId, current);
}

const reviewsByDoctorId = new Map();
for (const row of reviewsResult.rows) {
  const doctorId = String(row.doctor_id);
  const current = reviewsByDoctorId.get(doctorId) ?? [];
  current.push({
    source_name: String(row.source_name),
    source_page_url: String(row.source_page_url),
    rating_avg: row.rating_avg === null ? null : Number(row.rating_avg),
    reviews_count: Number(row.reviews_count ?? 0),
    captured_at: String(row.captured_at),
  });
  reviewsByDoctorId.set(doctorId, current);
}

const doctorPromotionsByDoctorId = new Map();
for (const row of doctorPromotionsResult.rows) {
  if (
    !isMedicalClinicName(row.clinic_name) ||
    !isMinskClinicAddress(row.clinic_address)
  ) {
    continue;
  }

  const doctorId = String(row.doctor_id);
  const current = doctorPromotionsByDoctorId.get(doctorId) ?? [];
  const promotionId = String(row.id);
  if (current.some((item) => item.id === promotionId)) {
    continue;
  }

  current.push({
    id: promotionId,
    title: String(row.title),
    source_url: String(row.source_url),
    ends_at: row.ends_at ? String(row.ends_at) : null,
    clinic: {
      id: String(row.clinic_id),
      slug: String(row.clinic_slug),
      name: String(row.clinic_name),
    },
  });
  doctorPromotionsByDoctorId.set(doctorId, current);
}

const allowedDoctorIds = new Set(
  Array.from(specialtiesByDoctorId.entries())
    .filter(([doctorId, specialties]) =>
      specialties.length > 0 && (clinicsByDoctorId.get(doctorId)?.length ?? 0) > 0,
    )
    .map(([doctorId]) => doctorId),
);

const doctors = visibleDoctorsResult.rows
  .filter((row) => allowedDoctorIds.has(String(row.id)))
  .filter((row) => hasValidDoctorName(row.full_name))
  .map((row) => {
    const doctorId = String(row.id);

    return {
      id: doctorId,
      slug: String(row.slug),
      full_name: String(row.full_name),
      description_short: row.description_short ? String(row.description_short) : null,
      rating_avg: row.rating_avg === null ? null : Number(row.rating_avg),
      reviews_count: Number(row.reviews_count ?? 0),
      specialties: specialtiesByDoctorId.get(doctorId) ?? [],
      clinics: clinicsByDoctorId.get(doctorId) ?? [],
      sources: sourcesByDoctorId.get(doctorId) ?? [],
      reviews: reviewsByDoctorId.get(doctorId) ?? [],
      promotions: doctorPromotionsByDoctorId.get(doctorId) ?? [],
    };
  });

const promotions = promotionsResult.rows
  .filter((row) => isMedicalClinicName(row.clinic_name))
  .filter((row) => isMinskClinicAddress(row.clinic_address))
  .filter((row) => !row.doctor_id || allowedDoctorIds.has(String(row.doctor_id)))
  .map((row) => ({
    id: String(row.id),
    title: String(row.title),
    source_url: String(row.source_url),
    ends_at: row.ends_at ? String(row.ends_at) : null,
    clinic: {
      id: String(row.clinic_id),
      slug: String(row.clinic_slug),
      name: String(row.clinic_name),
    },
    doctor: row.doctor_id
      ? {
          id: String(row.doctor_id),
          slug: String(row.doctor_slug),
          full_name: String(row.doctor_name),
        }
      : null,
  }));

const clinicIds = new Set();
const specialtyMap = new Map();

for (const doctor of doctors) {
  for (const clinic of doctor.clinics) {
    clinicIds.add(clinic.id);
  }

  for (const specialty of doctor.specialties) {
    const key = specialty.slug || specialty.name.trim().toLowerCase();
    const current = specialtyMap.get(key);
    if (current) {
      current.count += 1;
      continue;
    }

    specialtyMap.set(key, {
      slug: specialty.slug || key,
      name: specialty.name,
      count: 1,
    });
  }
}

const overviewPayload = {
  generated_at: new Date().toISOString(),
  doctors_total: doctors.length,
  promotions_total: promotions.length,
  clinics_total: clinicIds.size,
  specialties: Array.from(specialtyMap.values()).sort((left, right) => {
    if (right.count !== left.count) {
      return right.count - left.count;
    }

    return left.name.localeCompare(right.name, "ru");
  }),
};

const payload = {
  generated_at: overviewPayload.generated_at,
  doctors,
  promotions,
};

const doctorsListPayload = {
  generated_at: overviewPayload.generated_at,
  items: doctors.map((doctor) => ({
    id: doctor.id,
    slug: doctor.slug,
    full_name: doctor.full_name,
    specialties: doctor.specialties.map((item) => item.name),
    clinics: doctor.clinics.map((item) => item.name),
    rating_avg: doctor.rating_avg,
    reviews_count: doctor.reviews_count,
    verified_clinic: doctor.clinics.some(
      (clinic) =>
        clinic.verified_on_clinic_site ||
        clinic.verification_status === "official_source",
    ),
    promo_title: doctor.promotions[0]?.title ?? null,
  })),
};

const promotionsPayload = {
  generated_at: overviewPayload.generated_at,
  items: promotions,
};

const snapshotVersion =
  toSnapshotVersion(overviewPayload.generated_at) || String(Date.now());
const versionedOutputPath = path.join(
  outputDir,
  `catalog.${snapshotVersion}.json`,
);
const versionedOverviewOutputPath = path.join(
  outputDir,
  `catalog-overview.${snapshotVersion}.json`,
);
const versionedDoctorsListOutputPath = path.join(
  outputDir,
  `catalog-list.${snapshotVersion}.json`,
);
const versionedPromotionsOutputPath = path.join(
  outputDir,
  `promotions.${snapshotVersion}.json`,
);

fs.mkdirSync(outputDir, { recursive: true });
fs.mkdirSync(generatedDir, { recursive: true });
fs.writeFileSync(outputPath, JSON.stringify(payload));
fs.writeFileSync(overviewOutputPath, JSON.stringify(overviewPayload));
fs.writeFileSync(doctorsListOutputPath, JSON.stringify(doctorsListPayload));
fs.writeFileSync(promotionsOutputPath, JSON.stringify(promotionsPayload));
fs.writeFileSync(versionedOutputPath, JSON.stringify(payload));
fs.writeFileSync(versionedOverviewOutputPath, JSON.stringify(overviewPayload));
fs.writeFileSync(versionedDoctorsListOutputPath, JSON.stringify(doctorsListPayload));
fs.writeFileSync(versionedPromotionsOutputPath, JSON.stringify(promotionsPayload));
fs.writeFileSync(
  snapshotVersionModulePath,
  `export const SNAPSHOT_VERSION = ${JSON.stringify(snapshotVersion)};\n`,
);
const prunedSnapshotCount = pruneObsoleteVersionedSnapshots(
  outputDir,
  snapshotVersion,
);

console.log(
  JSON.stringify({
    output: outputPath,
    overview_output: overviewOutputPath,
    doctors_list_output: doctorsListOutputPath,
    promotions_output: promotionsOutputPath,
    versioned_output: versionedOutputPath,
    versioned_overview_output: versionedOverviewOutputPath,
    versioned_doctors_list_output: versionedDoctorsListOutputPath,
    versioned_promotions_output: versionedPromotionsOutputPath,
    snapshot_version: snapshotVersion,
    pruned_obsolete_snapshots: prunedSnapshotCount,
    doctors: doctors.length,
    promotions: promotions.length,
  }),
);
