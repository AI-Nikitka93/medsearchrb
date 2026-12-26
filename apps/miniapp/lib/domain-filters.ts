import type {
  CatalogOverview,
  CatalogSnapshot,
  DoctorDetailResponse,
  DoctorsListResponse,
  DoctorSpecialty,
  SmartSearchClinicItem,
  SmartSearchIntent,
  SmartSearchPromotionItem,
  SmartSearchSpecialtyItem,
} from "@/lib/api";

type SearchProblemRule = {
  keywords: string[];
  specialties: string[];
};


const SPECIALTY_ALIAS_MAP: Record<string, string[]> = {
  лор: ["ЛОР", "детский ЛОР"],
  узи: ["Врач УЗИ", "Врач УЗД", "детский врач УЗИ"],
  мрт: ["МРТ-диагност", "Рентгенолог"],
  кт: ["КТ-диагност", "Рентгенолог"],
  сердце: ["Кардиолог", "Кардиолог/аритмолог"],
  щитовидка: ["Эндокринолог"],
  желудок: ["гастроэнтеролог"],
  кожа: ["Дерматолог", "дерматовенеролог"],
  варикоз: ["флеболог", "сосудистый хирург (ангиохирург)"],
  спина: ["Невролог", "Ортопед", "Травматолог"],
  суставы: ["Ортопед", "Травматолог", "Ревматолог"],
  давление: ["Кардиолог", "Терапевт"],
  ребенок: ["Педиатр", "детский ЛОР", "Детский невролог"],
  дети: ["Педиатр", "детский ЛОР", "Детский невролог"],
  анализы: ["Терапевт"],
  попа: ["Проктолог", "Проктолог (колопроктолог)", "детский проктолог"],
  геморрой: ["Проктолог", "Проктолог (колопроктолог)"],
  анус: ["Проктолог", "Проктолог (колопроктолог)"],
  задница: ["Проктолог", "Проктолог (колопроктолог)"],
  "прямая кишка": ["Проктолог", "Проктолог (колопроктолог)"],
};

const PROBLEM_RULES: SearchProblemRule[] = [
  {
    keywords: ["щитовид", "гормон"],
    specialties: ["Эндокринолог"],
  },
  {
    keywords: ["сердц", "давлен", "пульс"],
    specialties: ["Кардиолог", "Терапевт"],
  },
  {
    keywords: ["кожа", "родин", "сып", "акне"],
    specialties: ["Дерматолог", "дерматовенеролог"],
  },
  {
    keywords: ["варик", "вены", "сосуд"],
    specialties: ["флеболог", "сосудистый хирург (ангиохирург)"],
  },
  {
    keywords: ["спин", "поясниц", "шея"],
    specialties: ["Невролог", "Ортопед", "Травматолог"],
  },
  {
    keywords: ["живот", "желуд", "кишеч"],
    specialties: ["гастроэнтеролог", "Терапевт"],
  },
  {
    keywords: ["поп", "гемор", "анус", "прямой кишк", "задниц", "колопрокт"],
    specialties: ["Проктолог", "Проктолог (колопроктолог)", "детский проктолог"],
  },
  {
    keywords: ["ребен", "дет"],
    specialties: ["Педиатр", "детский ЛОР", "Детский невролог"],
  },
];

export const PROMO_INTENT_TERMS = ["акци", "скидк", "дешев", "выгод", "чек-ап", "чекап"];
const CLINIC_INTENT_TERMS = ["клиник", "центр", "медцентр", "медицинский"];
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

export const NON_MEDICAL_CLINIC_PATTERNS = [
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


export function normalizeText(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replaceAll("ё", "е")
    .replace(/\s+/g, " ");
}

export function isMedicalSpecialtyName(value: string) {
  const normalized = normalizeText(value);
  if (!normalized) {
    return false;
  }

  return !NON_MEDICAL_SPECIALTY_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function isMedicalClinicName(value: string) {
  const normalized = normalizeText(value);
  if (!normalized) {
    return false;
  }

  return !NON_MEDICAL_CLINIC_PATTERNS.some((pattern) => pattern.test(normalized));
}

function normalizeLocationText(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replaceAll("ё", "е")
    .replace(/[.,/№()"«»-]+/g, " ")
    .replace(/\s+/g, " ");
}

function splitLocationSegments(value: string) {
  return value
    .split(/[;,]/u)
    .map((segment) => normalizeLocationText(segment))
    .filter(Boolean);
}

function hasNormalizedWord(value: string, word: string) {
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

export function isMinskClinicAddress(value: string | null | undefined) {
  const normalized = normalizeLocationText(value ?? "");
  if (!normalized) {
    return false;
  }

  if (OUTSIDE_MINSK_AREA_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return false;
  }

  const segments = splitLocationSegments(value ?? "");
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

export function isExcludedCatalogQuery(value: string) {
  const normalized = normalizeText(value);
  if (!normalized) {
    return false;
  }

  return (
    NON_MEDICAL_SPECIALTY_PATTERNS.some((pattern) => pattern.test(normalized)) ||
    NON_MEDICAL_CLINIC_PATTERNS.some((pattern) => pattern.test(normalized))
  );
}

export function sanitizeDoctorSpecialties(specialties: DoctorSpecialty[]) {
  return specialties.filter((item) => isMedicalSpecialtyName(item.name));
}

export function getSearchableClinicNames(clinics: Array<{ name: string }>) {
  return clinics
    .map((item) => item.name)
    .filter((name) => isMedicalClinicName(name) && !isExcludedCatalogQuery(name));
}

export function hasValidDoctorName(fullName: string) {
  return normalizeText(fullName)
    .split(/\s+/u)
    .filter(Boolean).length >= 2;
}

export function sanitizeCatalogSnapshot(snapshot: CatalogSnapshot): CatalogSnapshot {
  const doctors = snapshot.doctors
    .map((doctor) => ({
      ...doctor,
      specialties: sanitizeDoctorSpecialties(doctor.specialties),
      clinics: doctor.clinics.filter(
        (clinic) =>
          isMedicalClinicName(clinic.name) && isMinskClinicAddress(clinic.address),
      ),
      promotions: doctor.promotions.filter((promotion) =>
        isMedicalClinicName(promotion.clinic.name),
      ),
    }))
    .filter((doctor) => doctor.specialties.length > 0)
    .filter((doctor) => doctor.clinics.length > 0)
    .filter((doctor) => hasValidDoctorName(doctor.full_name));

  const allowedDoctorIds = new Set(doctors.map((doctor) => doctor.id));
  const allowedClinicIds = new Set(
    doctors.flatMap((doctor) => doctor.clinics.map((clinic) => clinic.id)),
  );

  const sanitizedDoctors = doctors.map((doctor) => ({
    ...doctor,
    promotions: doctor.promotions.filter((promotion) =>
      allowedClinicIds.has(promotion.clinic.id),
    ),
  }));

  return {
    ...snapshot,
    doctors: sanitizedDoctors,
    promotions: snapshot.promotions
      .filter((promotion) => isMedicalClinicName(promotion.clinic.name))
      .filter((promotion) => allowedClinicIds.has(promotion.clinic.id))
      .map((promotion) => ({
        ...promotion,
        doctor:
          promotion.doctor && !allowedDoctorIds.has(promotion.doctor.id)
            ? null
            : promotion.doctor,
      })),
  };
}

export function sanitizeDoctorsListResponse(response: DoctorsListResponse): DoctorsListResponse {
  const items = response.items
    .map((item) => ({
      ...item,
      specialties: item.specialties.filter((specialty) => isMedicalSpecialtyName(specialty)),
      clinics: item.clinics.filter((clinic) => isMedicalClinicName(clinic)),
    }))
    .filter((item) => item.specialties.length > 0)
    .filter((item) => hasValidDoctorName(item.full_name));

  return {
    ...response,
    total:
      items.length < response.items.length
        ? Math.max(items.length, response.total - (response.items.length - items.length))
        : response.total,
    items,
  };
}

export function sanitizeDoctorDetailResponse(
  response: DoctorDetailResponse,
): DoctorDetailResponse | null {
  const specialties = sanitizeDoctorSpecialties(response.item.specialties);
  if (specialties.length === 0 || !hasValidDoctorName(response.item.full_name)) {
    return null;
  }

  const clinics = response.item.clinics.filter(
    (clinic) =>
      isMedicalClinicName(clinic.name) && isMinskClinicAddress(clinic.address),
  );
  if (clinics.length === 0) {
    return null;
  }
  const allowedClinicIds = new Set(clinics.map((clinic) => clinic.id));

  return {
    item: {
      ...response.item,
      specialties,
      clinics,
      promotions: response.item.promotions.filter(
        (promotion) =>
          isMedicalClinicName(promotion.clinic.name) &&
          allowedClinicIds.has(promotion.clinic.id),
      ),
    },
  };
}

export function tokenizeSearch(value: string) {
  return normalizeText(value)
    .split(/[^a-zа-я0-9]+/u)
    .map((token) => token.trim())
    .filter(Boolean);
}

export function uniqueItems<T>(items: T[]) {
  return Array.from(new Set(items));
}

function queryHasAlias(normalizedQuery: string, tokens: string[], alias: string) {
  const normalizedAlias = normalizeText(alias);
  if (!normalizedAlias) {
    return false;
  }

  if (normalizedAlias.includes(" ")) {
    return normalizedQuery.includes(normalizedAlias);
  }

  return tokens.includes(normalizedAlias);
}

export function compareByDoctorPriority(
  left: { full_name: string; reviews_count: number },
  right: { full_name: string; reviews_count: number },
) {
  if (right.reviews_count !== left.reviews_count) {
    return right.reviews_count - left.reviews_count;
  }

  return left.full_name.localeCompare(right.full_name, "ru");
}

function stringContainsAllTokens(value: string, tokens: string[]) {
  return tokens.every((token) => value.includes(token));
}

export function inferIntent(
  query: string,
  mappedSpecialties: string[],
  doctorHits: number,
  clinicHits: number,
  promotionHits: number,
) {
  const tokens = tokenizeSearch(query);

  if (tokens.some((token) => PROMO_INTENT_TERMS.some((term) => token.includes(term)))) {
    return "promo" satisfies SmartSearchIntent;
  }

  if (tokens.some((token) => CLINIC_INTENT_TERMS.some((term) => token.includes(term)))) {
    return "clinic" satisfies SmartSearchIntent;
  }

  if (mappedSpecialties.length > 0) {
    return "problem" satisfies SmartSearchIntent;
  }

  if (doctorHits > 0 && clinicHits === 0 && promotionHits === 0) {
    return "doctor" satisfies SmartSearchIntent;
  }

  if (clinicHits > 0 && doctorHits === 0) {
    return "clinic" satisfies SmartSearchIntent;
  }

  if (promotionHits > 0 && doctorHits === 0) {
    return "promo" satisfies SmartSearchIntent;
  }

  return "mixed" satisfies SmartSearchIntent;
}

export function mapProblemSpecialties(query: string) {
  const normalizedQuery = normalizeText(query);
  const tokens = tokenizeSearch(query);
  const mapped = new Set<string>();

  for (const [alias, specialties] of Object.entries(SPECIALTY_ALIAS_MAP)) {
    if (queryHasAlias(normalizedQuery, tokens, alias)) {
      specialties.forEach((specialty) => mapped.add(specialty));
    }
  }

  for (const rule of PROBLEM_RULES) {
    if (rule.keywords.some((keyword) => normalizedQuery.includes(keyword))) {
      rule.specialties.forEach((specialty) => mapped.add(specialty));
    }
  }

  return Array.from(mapped);
}

export function scoreTextMatch(haystack: string, query: string, tokens: string[]) {
  let score = 0;
  if (!query) {
    return score;
  }

  if (haystack === query) {
    score += 120;
  } else if (haystack.startsWith(query)) {
    score += 75;
  } else if (haystack.includes(query)) {
    score += 45;
  }

  for (const token of tokens) {
    if (haystack.includes(token)) {
      score += 12;
    }
  }

  if (tokens.length > 1 && stringContainsAllTokens(haystack, tokens)) {
    score += 28;
  }

  return score;
}

export function paginate<T>(items: T[], page: number, perPage: number) {
  const start = Math.max(page - 1, 0) * perPage;
  return items.slice(start, start + perPage);
}

export function buildCatalogOverview(snapshot: CatalogSnapshot): CatalogOverview {
  const clinicIds = new Set<string>();
  const specialtyMap = new Map<
    string,
    {
      slug: string;
      name: string;
      count: number;
    }
  >();

  for (const doctor of snapshot.doctors) {
    for (const clinic of doctor.clinics) {
      clinicIds.add(clinic.id);
    }

    for (const specialty of doctor.specialties) {
      const key = specialty.slug || normalizeText(specialty.name);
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

  return {
    generated_at: snapshot.generated_at,
    doctors_total: snapshot.doctors.length,
    promotions_total: snapshot.promotions.length,
    clinics_total: clinicIds.size,
    specialties: Array.from(specialtyMap.values()).sort((left, right) => {
      if (right.count !== left.count) {
        return right.count - left.count;
      }

      return left.name.localeCompare(right.name, "ru");
    }),
  };
}

export function buildSmartClinicIndex(snapshot: CatalogSnapshot) {
  const clinicMap = new Map<
    string,
    {
      id: string;
      slug: string;
      name: string;
      normalized_name: string;
      address: string | null;
      site_url: string | null;
      doctors_count: number;
      promotions_count: number;
      verified: boolean;
    }
  >();

  for (const doctor of snapshot.doctors) {
    for (const clinic of doctor.clinics) {
      const key = clinic.id || clinic.slug || normalizeText(clinic.name);
      const current = clinicMap.get(key);

      if (current) {
        current.doctors_count += 1;
        current.verified =
          current.verified ||
          Boolean(
            clinic.verified_on_clinic_site ||
              clinic.verification_status === "official_source",
          );
        continue;
      }

      clinicMap.set(key, {
        id: clinic.id,
        slug: clinic.slug,
        name: clinic.name,
        normalized_name: normalizeText(clinic.name),
        address: clinic.address,
        site_url: clinic.site_url,
        doctors_count: 1,
        promotions_count: 0,
        verified: Boolean(
          clinic.verified_on_clinic_site || clinic.verification_status === "official_source",
        ),
      });
    }
  }

  for (const promotion of snapshot.promotions) {
    const clinic = Array.from(clinicMap.values()).find(
      (item) =>
        item.id === promotion.clinic.id ||
        item.slug === promotion.clinic.slug ||
        item.normalized_name === normalizeText(promotion.clinic.name),
    );

    if (clinic) {
      clinic.promotions_count += 1;
    }
  }

  return Array.from(clinicMap.values());
}

export function buildSmartSpecialtyIndex(snapshot: CatalogSnapshot): SmartSearchSpecialtyItem[] {
  return buildCatalogOverview(snapshot).specialties.map((specialty) => ({
    kind: "specialty",
    slug: specialty.slug,
    name: specialty.name,
    count: specialty.count,
    score: 0,
  }));
}

export function buildSmartSuggestions(
  query: string,
  intent: SmartSearchIntent,
  mappedSpecialties: string[],
  specialties: SmartSearchSpecialtyItem[],
  clinics: SmartSearchClinicItem[],
  promotions: SmartSearchPromotionItem[],
) {
  const suggestions = new Set<string>();

  mappedSpecialties.slice(0, 3).forEach((item) => suggestions.add(item));
  specialties.slice(0, 2).forEach((item) => suggestions.add(item.name));
  clinics.slice(0, 2).forEach((item) => suggestions.add(item.name));

  if (intent !== "promo" && promotions.length > 0) {
    suggestions.add(`Акции по запросу «${query.trim()}»`);
  }

  if (intent === "problem" && mappedSpecialties.length > 0) {
    suggestions.add(`Лучшие врачи: ${mappedSpecialties[0]}`);
  }

  return Array.from(suggestions).slice(0, 5);
}
