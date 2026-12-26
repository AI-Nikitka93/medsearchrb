import { readFileSync } from "node:fs";
import path from "node:path";
import type { CatalogSnapshot, DoctorClinic } from "@/lib/api";

export type PublicDoctor = CatalogSnapshot["doctors"][number];

export type PublicClinic = DoctorClinic & {
  doctors: PublicDoctor[];
};

const PUBLIC_SLUG_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}._~-]*$/u;

function isPublicSlug(value: string) {
  return PUBLIC_SLUG_PATTERN.test(value);
}

let snapshotCache: CatalogSnapshot | null = null;
let doctorsCache: PublicDoctor[] | null = null;
let clinicsCache: PublicClinic[] | null = null;

export function getPublicCatalogSnapshot(): CatalogSnapshot {
  if (snapshotCache) {
    return snapshotCache;
  }

  const snapshotPath = path.join(process.cwd(), "public", "data", "catalog.json");
  let parsed: unknown;

  try {
    parsed = JSON.parse(readFileSync(snapshotPath, "utf8"));
  } catch (error) {
    throw new Error(
      "Could not read the public catalog snapshot at " +
        snapshotPath +
        ". Run the catalog snapshot generator before building.",
      { cause: error },
    );
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray((parsed as CatalogSnapshot).doctors)
  ) {
    throw new Error("The public catalog snapshot at " + snapshotPath + " is invalid.");
  }

  snapshotCache = parsed as CatalogSnapshot;
  return snapshotCache;
}

export function getPublicDoctors() {
  if (doctorsCache) {
    return doctorsCache;
  }

  const doctors = getPublicCatalogSnapshot().doctors;
  const seenSlugs = new Set<string>();

  for (const doctor of doctors) {
    if (!doctor.slug || !isPublicSlug(doctor.slug)) {
      throw new Error("Doctor " + doctor.id + " has an invalid public slug.");
    }
    if (seenSlugs.has(doctor.slug)) {
      throw new Error("Duplicate doctor slug in public catalog: " + doctor.slug);
    }
    seenSlugs.add(doctor.slug);
  }

  doctorsCache = doctors;
  return doctorsCache;
}

export function getPublicClinics() {
  if (clinicsCache) {
    return clinicsCache;
  }

  const clinicsBySlug = new Map<string, PublicClinic>();

  for (const doctor of getPublicDoctors()) {
    for (const clinic of doctor.clinics ?? []) {
      if (!clinic.slug || !isPublicSlug(clinic.slug)) {
        throw new Error("Clinic " + clinic.id + " has an invalid public slug.");
      }

      const existing = clinicsBySlug.get(clinic.slug);
      if (existing && existing.id !== clinic.id) {
        throw new Error("Duplicate clinic slug in public catalog: " + clinic.slug);
      }

      if (existing) {
        if (!existing.doctors.some((item) => item.id === doctor.id)) {
          existing.doctors.push(doctor);
        }
        continue;
      }

      clinicsBySlug.set(clinic.slug, { ...clinic, doctors: [doctor] });
    }
  }

  clinicsCache = Array.from(clinicsBySlug.values()).sort((left, right) =>
    left.name.localeCompare(right.name, "ru"),
  );
  return clinicsCache;
}

export function findPublicDoctor(slug: string) {
  return getPublicDoctors().find((doctor) => doctor.slug === slug) ?? null;
}

export function findPublicClinic(slug: string) {
  return getPublicClinics().find((clinic) => clinic.slug === slug) ?? null;
}
