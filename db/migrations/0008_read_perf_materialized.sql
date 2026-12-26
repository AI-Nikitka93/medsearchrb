CREATE TABLE IF NOT EXISTS doctor_review_stats (
  doctor_id TEXT PRIMARY KEY REFERENCES doctors(id) ON DELETE CASCADE,
  rating_avg REAL,
  reviews_count INTEGER NOT NULL DEFAULT 0,
  review_sources_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_doctor_review_stats_rank
  ON doctor_review_stats(reviews_count DESC, doctor_id);

CREATE TABLE IF NOT EXISTS doctor_search_docs (
  doctor_id TEXT PRIMARY KEY REFERENCES doctors(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  full_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  specialties_csv TEXT NOT NULL DEFAULT '',
  specialty_keys TEXT NOT NULL DEFAULT '',
  clinics_csv TEXT NOT NULL DEFAULT '',
  clinic_keys TEXT NOT NULL DEFAULT '',
  verified_clinic INTEGER NOT NULL DEFAULT 0,
  promo_title TEXT,
  rating_avg REAL,
  reviews_count INTEGER NOT NULL DEFAULT 0,
  search_blob TEXT NOT NULL DEFAULT '',
  search_blob_no_clinics TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_doctor_search_docs_rank
  ON doctor_search_docs(reviews_count DESC, full_name ASC);

CREATE INDEX IF NOT EXISTS idx_doctor_search_docs_slug
  ON doctor_search_docs(slug);

CREATE INDEX IF NOT EXISTS idx_doctor_search_docs_norm_name
  ON doctor_search_docs(normalized_name);

CREATE INDEX IF NOT EXISTS idx_promotions_active_ends
  ON promotions(is_active, is_hidden, ends_at, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_scrape_runs_started_at
  ON scrape_runs(started_at DESC);
