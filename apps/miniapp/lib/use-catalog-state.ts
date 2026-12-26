"use client";

import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import {
  fetchCatalogSnapshot,
  fetchCatalogOverview,
  fetchDoctorDetail,
  fetchDoctors,
  fetchPromotions,
  fetchSmartSearch,
  fetchTelegramSession,
  type CatalogSnapshot,
  type CatalogOverview,
  type SmartSearchBestMatch,
  type SmartSearchResponse,
} from "@/lib/api";
import {
  extractHost,
  hashTelemetryValue,
  normalizeTelemetrySourceName,
  trackEvent,
} from "@/lib/telemetry";
import { type DoctorCardData } from "@/components/ui/doctor-card";

export type Screen = "home" | "list" | "detail" | "clinic";
export type LoadStatus = "idle" | "loading" | "success" | "error";

export type DoctorDetailRecord = {
  id: string;
  full_name: string;
  description_short: string | null;
  specialties: string[];
  clinics: Array<{
    id: string;
    name: string;
    address: string | null;
    site_url: string | null;
    booking_url: string | null;
    profile_url: string | null;
    official_booking_url?: string | null;
    official_profile_url?: string | null;
    aggregator_booking_url?: string | null;
    aggregator_profile_url?: string | null;
    verification_status?: string | null;
    verified_on_clinic_site?: boolean;
    last_verified_at?: string | null;
  }>;
  promotions: Array<{
    id: string;
    title: string;
    ends_at: string | null;
    clinic_name: string;
    source_url: string;
  }>;
  reviews: Array<{
    source_name: string;
    source_page_url: string;
    rating_avg: number | null;
    reviews_count: number;
  }>;
  rating_avg: number | null;
  reviews_count: number;
};

export type DoctorDetailState = {
  doctorId: string | null;
  status: LoadStatus;
  error: string | null;
};

export type ClinicLinkAction = {
  key: string;
  label: string;
  url: string;
  sourceName: string;
  style: "primary" | "secondary";
};

export type ExternalLinkToast = {
  id: number;
  status: "pending" | "blocked";
  url: string;
  sourceName: string;
};

export type ReviewSummaryItem = {
  source_name: string;
  source_page_url: string;
  rating_avg: number | null;
  reviews_count: number;
};

export type SmartSearchState = {
  status: LoadStatus;
  error: string | null;
  results: SmartSearchResponse | null;
};

const SMART_SEARCH_DEBOUNCE_MS = 450;

type NavigationEntry = {
  screen: Screen;
  selectedDoctorId: string | null;
  currentClinicName: string | null;
};

export type ClinicRecord = {
  name: string;
  address: string | null;
  site_url: string | null;
  doctors: DoctorCardData[];
  promotions: Array<{
    id: string;
    clinic: string;
    title: string;
    deadline?: string;
    source_url: string;
  }>;
};

export type ClinicState = {
  clinicName: string | null;
  status: LoadStatus;
  error: string | null;
  record: ClinicRecord | null;
};

const FALLBACK_SPECIALTIES = [
  { slug: "ginekolog", name: "Гинеколог", count: 0 },
  { slug: "uzi", name: "УЗИ", count: 0 },
  { slug: "dermatolog", name: "Дерматолог", count: 0 },
  { slug: "lor", name: "ЛОР", count: 0 },
  { slug: "kardiolog", name: "Кардиолог", count: 0 },
  { slug: "nevrolog", name: "Невролог", count: 0 },
] as const;

function aggregateReviewSummary(reviews: ReviewSummaryItem[]) {
  const base = reviews.reduce(
    (acc, review) => {
      acc.reviews_count += review.reviews_count;
      if (review.rating_avg !== null && review.reviews_count > 0) {
        acc.weighted_score += review.rating_avg * review.reviews_count;
        acc.weighted_count += review.reviews_count;
      }
      return acc;
    },
    {
      weighted_score: 0,
      weighted_count: 0,
      reviews_count: 0,
    },
  );

  return {
    rating_avg:
      base.weighted_count > 0
        ? Number((base.weighted_score / base.weighted_count).toFixed(1))
        : null,
    reviews_count: base.reviews_count,
  };
}

export function formatReviewSourceName(sourceName: string) {
  switch (sourceName) {
    case "ydoc":
      return "YDoc";
    case "103.by":
      return "103.by";
    case "doktora.by":
      return "Doktora.by";
    default:
      return sourceName;
  }
}

export function formatReviewCtaLabel(sourceName: string) {
  const normalized = sourceName.trim().toLocaleLowerCase("ru-RU");

  if (normalized === "ydoc" || normalized.includes("ydoc")) {
    return "Отзывы на YDoc.by ↗";
  }

  if (normalized === "103.by" || normalized.includes("103")) {
    return "Профиль на 103.by ↗";
  }

  if (normalized.includes("doktora")) {
    return "Отзывы на Doktora.by ↗";
  }

  return "Открыть источник отзывов ↗";
}

export function formatSearchIntent(intent: SmartSearchResponse["intent"]) {
  switch (intent) {
    case "doctor":
      return "Похоже, вы ищете врача";
    case "specialty":
      return "Похоже, вы ищете специальность";
    case "clinic":
      return "Похоже, вы ищете клинику";
    case "promo":
      return "Похоже, вы ищете акцию";
    case "problem":
      return "Похоже, вы ищете врача по проблеме";
    default:
      return "Лучшие совпадения";
  }
}

export function formatSearchMatchTitle(match: SmartSearchBestMatch) {
  switch (match.kind) {
    case "doctor":
      return match.full_name;
    case "clinic":
      return match.name;
    case "promotion":
      return match.title;
    case "specialty":
      return match.name;
  }
}

export function formatSearchMatchSubtitle(match: SmartSearchBestMatch) {
  switch (match.kind) {
    case "doctor":
      return `${match.specialty} • ${match.clinic}`;
    case "clinic":
      return match.address ?? `${match.doctors_count} врачей в каталоге`;
    case "promotion":
      return match.clinic_name;
    case "specialty":
      return `${formatCount(match.count)} врачей`;
  }
}

export function toInitials(fullName: string) {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((chunk) => chunk[0]?.toUpperCase() ?? "")
    .join("");
}

export function formatCount(value: number) {
  return value.toLocaleString("ru-BY");
}

export function formatCountWord(value: number, one: string, few: string, many: string) {
  const normalized = Math.abs(value) % 100;
  const lastDigit = normalized % 10;

  if (normalized > 10 && normalized < 20) {
    return many;
  }

  if (lastDigit === 1) {
    return one;
  }

  if (lastDigit >= 2 && lastDigit <= 4) {
    return few;
  }

  return many;
}

export function formatCountWithWord(value: number, one: string, few: string, many: string) {
  return `${formatCount(value)} ${formatCountWord(value, one, few, many)}`;
}

function normalizeText(value: string) {
  return value.trim().toLocaleLowerCase("ru-RU");
}

export function formatDeadline(dateValue: string | null) {
  if (!dateValue) {
    return undefined;
  }

  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }

  return new Intl.DateTimeFormat("ru-BY", {
    day: "numeric",
    month: "long",
  }).format(parsed);
}

function getHostname(url: string | null) {
  if (!url) {
    return null;
  }

  try {
    return new URL(url).hostname.toLocaleLowerCase("ru-RU");
  } catch {
    return null;
  }
}

function isAggregatorHost(hostname: string | null) {
  if (!hostname) {
    return false;
  }

  return (
    hostname === "ydoc.by" ||
    hostname.endsWith(".ydoc.by") ||
    hostname === "103.by" ||
    hostname.endsWith(".103.by") ||
    hostname === "doktora.by" ||
    hostname.endsWith(".doktora.by")
  );
}

export function formatExternalSourceName(url: string | null, fallback: string) {
  const hostname = getHostname(url);

  if (!hostname) {
    return fallback;
  }

  if (hostname === "ydoc.by" || hostname.endsWith(".ydoc.by")) {
    return "YDoc.by";
  }

  if (hostname === "103.by" || hostname.endsWith(".103.by")) {
    return "103.by";
  }

  if (hostname === "doktora.by" || hostname.endsWith(".doktora.by")) {
    return "Doktora.by";
  }

  return fallback;
}

function formatAggregatorProfileLabel(url: string | null) {
  const sourceName = formatExternalSourceName(url, "первоисточник");

  if (sourceName === "103.by") {
    return "Профиль на 103.by ↗";
  }

  return `Профиль на ${sourceName} ↗`;
}

export function buildClinicActions(clinic: {
  id: string;
  name: string;
  site_url: string | null;
  booking_url: string | null;
  profile_url: string | null;
  official_booking_url?: string | null;
  official_profile_url?: string | null;
  aggregator_booking_url?: string | null;
  aggregator_profile_url?: string | null;
}) {
  const actions: ClinicLinkAction[] = [];
  const seen = new Set<string>();

  const register = (
    url: string | null,
    label: string,
    sourceName: string,
    style: "primary" | "secondary",
  ) => {
    if (!url || seen.has(url)) {
      return;
    }

    seen.add(url);
    actions.push({
      key: `${clinic.id}-${label}-${actions.length}`,
      label,
      url,
      sourceName,
      style,
    });
  };

  const siteHost = getHostname(clinic.site_url);
  const bookingHost = getHostname(clinic.booking_url);
  const profileHost = getHostname(clinic.profile_url);
  const officialBookingHost = getHostname(clinic.official_booking_url ?? null);
  const officialProfileHost = getHostname(clinic.official_profile_url ?? null);
  const hasOfficialClinicSite = clinic.site_url && !isAggregatorHost(siteHost);
  const clinicSourceName = `сайт клиники ${clinic.name}`;
  const officialBookingSourceName = formatExternalSourceName(
    clinic.official_booking_url ?? null,
    clinicSourceName,
  );
  const officialProfileSourceName = formatExternalSourceName(
    clinic.official_profile_url ?? null,
    clinicSourceName,
  );
  const bookingSourceName = formatExternalSourceName(clinic.booking_url, clinicSourceName);
  const profileSourceName = formatExternalSourceName(clinic.profile_url, clinicSourceName);
  const aggregatorBookingSourceName = formatExternalSourceName(
    clinic.aggregator_booking_url ?? null,
    "первоисточник",
  );
  const aggregatorProfileSourceName = formatExternalSourceName(
    clinic.aggregator_profile_url ?? null,
    "первоисточник",
  );

  if (clinic.official_booking_url) {
    register(
      clinic.official_booking_url,
      isAggregatorHost(officialBookingHost)
        ? "Записаться на первоисточнике ↗"
        : "Записаться на сайте клиники ↗",
      officialBookingSourceName,
      "primary",
    );
  }

  if (clinic.official_profile_url) {
    register(
      clinic.official_profile_url,
      isAggregatorHost(officialProfileHost)
        ? formatAggregatorProfileLabel(clinic.official_profile_url)
        : "Профиль врача на сайте клиники ↗",
      officialProfileSourceName,
      "secondary",
    );
  }

  if (hasOfficialClinicSite) {
    register(
      clinic.site_url,
      "Официальный сайт клиники ↗",
      clinicSourceName,
      "secondary",
    );
  }

  if (clinic.booking_url && !isAggregatorHost(bookingHost)) {
    register(
      clinic.booking_url,
      "Записаться на сайте клиники ↗",
      bookingSourceName,
      actions.length === 0 ? "primary" : "secondary",
    );
  }

  if (clinic.profile_url && !isAggregatorHost(profileHost)) {
    register(
      clinic.profile_url,
      "Профиль врача на сайте клиники ↗",
      profileSourceName,
      "secondary",
    );
  }

  if (clinic.aggregator_booking_url) {
    register(
      clinic.aggregator_booking_url,
      "Записаться на первоисточнике ↗",
      aggregatorBookingSourceName,
      "primary",
    );
  }

  if (clinic.booking_url && isAggregatorHost(bookingHost)) {
    register(
      clinic.booking_url,
      "Записаться на первоисточнике ↗",
      bookingSourceName,
      "primary",
    );
  }

  if (clinic.aggregator_profile_url) {
    register(
      clinic.aggregator_profile_url,
      formatAggregatorProfileLabel(clinic.aggregator_profile_url),
      aggregatorProfileSourceName,
      "secondary",
    );
  }

  if (clinic.profile_url && isAggregatorHost(profileHost)) {
    register(
      clinic.profile_url,
      formatAggregatorProfileLabel(clinic.profile_url),
      profileSourceName,
      "secondary",
    );
  }

  if (clinic.site_url && isAggregatorHost(siteHost)) {
    register(
      clinic.site_url,
      formatAggregatorProfileLabel(clinic.site_url),
      formatExternalSourceName(clinic.site_url, "первоисточник"),
      "secondary",
    );
  }

  return actions;
}

function getTelegramWebApp() {
  if (typeof window === "undefined") {
    return undefined;
  }

  return window.Telegram?.WebApp;
}

function triggerTelegramHaptic(kind: "selection" | "light" = "selection") {
  const haptics = getTelegramWebApp()?.HapticFeedback;
  if (!haptics) {
    return;
  }

  if (kind === "light") {
    haptics.impactOccurred?.("light");
    return;
  }

  haptics.selectionChanged?.();
}

function normalizeStartParam(value: string | null | undefined) {
  if (!value) {
    return "";
  }

  try {
    return decodeURIComponent(value).trim();
  } catch {
    return value.trim();
  }
}

const START_PARAM_SPECIALTIES: Record<string, string> = {
  pediatr: "Педиатр",
  derm: "Дерматолог",
  cardio: "Кардиолог",
  gyn: "Гинеколог",
  dent: "Стоматолог",
};

const START_PARAM_CLINICS: Record<string, string> = {
  lode: "ЛОДЭ",
  nordin: "Нордин",
  ems: "Экомедсервис",
};

const START_PARAM_QUERIES: Record<string, string> = {
  lor: "ЛОР",
  lode: "ЛОДЭ",
  nordin: "Нордин",
  ecomedservis: "Экомедсервис",
};

function decodeQueryStartParam(value: string) {
  const normalized = value
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/_{2,}/g, "_")
    .replace(/^_+|_+$/g, "");

  return START_PARAM_QUERIES[normalized] ?? normalized.replaceAll("_", " ");
}

function uniqueBy<T>(items: T[], getKey: (item: T) => string) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = getKey(item);
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function clinicNameMatches(left: string | null | undefined, right: string | null | undefined) {
  if (!left || !right) {
    return false;
  }

  return normalizeText(left) === normalizeText(right);
}

function buildClinicRecord(snapshot: CatalogSnapshot, clinicName: string): ClinicRecord | null {
  const matchingDoctors = snapshot.doctors.filter((doctor) =>
    doctor.clinics.some((clinic) => clinicNameMatches(clinic.name, clinicName)),
  );
  const matchingClinic =
    matchingDoctors
      .flatMap((doctor) => doctor.clinics)
      .find((clinic) => clinicNameMatches(clinic.name, clinicName)) ?? null;
  const matchingPromotions = snapshot.promotions.filter((promotion) =>
    clinicNameMatches(promotion.clinic.name, clinicName),
  );

  if (!matchingClinic && matchingDoctors.length === 0 && matchingPromotions.length === 0) {
    return null;
  }

  return {
    name: matchingClinic?.name ?? matchingPromotions[0]?.clinic.name ?? clinicName,
    address: matchingClinic?.address ?? null,
    site_url: matchingClinic?.site_url ?? null,
    doctors: matchingDoctors.map((doctor) => {
      const clinic =
        doctor.clinics.find((item) => clinicNameMatches(item.name, clinicName)) ??
        matchingClinic;

      return {
        id: doctor.id,
        name: doctor.full_name,
        specialty: doctor.specialties[0]?.name ?? "Специалист",
        clinic: clinic?.name ?? clinicName,
        rating: doctor.rating_avg,
        reviewCount: doctor.reviews_count,
        clinicVerified: Boolean(
          clinic?.verified_on_clinic_site ||
            clinic?.verification_status === "official_source",
        ),
        promoTitle: doctor.promotions.find((promotion) =>
          clinicNameMatches(promotion.clinic.name, clinicName),
        )?.title ?? null,
        initials: toInitials(doctor.full_name),
      };
    }),
    promotions: uniqueBy(
      matchingPromotions.map((promotion) => ({
        id: promotion.id,
        clinic: promotion.clinic.name,
        title: promotion.title,
        deadline: formatDeadline(promotion.ends_at),
        source_url: promotion.source_url,
      })),
      (promotion) => promotion.id,
    ),
  };
}

export function useCatalogState(initialScreen: Screen = "home") {
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [query, setQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string>("Все");
  const [selectedDoctorId, setSelectedDoctorId] = useState<string | null>(null);
  const [currentClinicName, setCurrentClinicName] = useState<string | null>(null);
  const [navigationStack, setNavigationStack] = useState<NavigationEntry[]>([]);
  const [specialtySheetOpen, setSpecialtySheetOpen] = useState(false);
  const [specialtySearch, setSpecialtySearch] = useState("");
  const [telegramDisplayName, setTelegramDisplayName] = useState<string | null>(null);
  const [externalLinkToast, setExternalLinkToast] = useState<ExternalLinkToast | null>(null);

  const promotionsRef = useRef<HTMLElement | null>(null);
  const appliedStartParamRef = useRef<string | null>(null);
  const externalLinkToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackedSearchRef = useRef<string | null>(null);
  const trackedEmptySearchRef = useRef<string | null>(null);

  const [doctorsReloadKey, setDoctorsReloadKey] = useState(0);
  const [promotionsReloadKey, setPromotionsReloadKey] = useState(0);
  const [overviewReloadKey, setOverviewReloadKey] = useState(0);
  const [smartSearchReloadKey, setSmartSearchReloadKey] = useState(0);

  const [doctorsStatus, setDoctorsStatus] = useState<LoadStatus>("loading");
  const [doctorsError, setDoctorsError] = useState<string | null>(null);
  const [doctorList, setDoctorList] = useState<{
    total: number;
    items: DoctorCardData[];
  }>({ total: 0, items: [] });

  const [promotionsStatus, setPromotionsStatus] = useState<LoadStatus>("loading");
  const [promotionsError, setPromotionsError] = useState<string | null>(null);
  const [promotions, setPromotions] = useState<
    Array<{
      id: string;
      clinic: string;
      title: string;
      deadline?: string;
      source_url: string;
    }>
  >([]);

  const [overviewStatus, setOverviewStatus] = useState<LoadStatus>("loading");
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [overview, setOverview] = useState<CatalogOverview | null>(null);
  const [smartSearch, setSmartSearch] = useState<SmartSearchState>({
    status: "idle",
    error: null,
    results: null,
  });

  const [doctorDetails, setDoctorDetails] = useState<Record<string, DoctorDetailRecord>>({});
  const [detailState, setDetailState] = useState<DoctorDetailState>({
    doctorId: null,
    status: "idle",
    error: null,
  });
  const [catalogSnapshot, setCatalogSnapshot] = useState<CatalogSnapshot | null>(null);
  const [catalogStatus, setCatalogStatus] = useState<LoadStatus>("idle");
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [clinicReloadKey, setClinicReloadKey] = useState(0);

  const deferredQuery = useDeferredValue(query.trim());
  const allSpecialties =
    overview?.specialties.length && overview.specialties.length > 0
      ? overview.specialties
      : [...FALLBACK_SPECIALTIES];
  const popularSpecialties = allSpecialties.slice(0, 6);
  const visibleSheetSpecialties = allSpecialties.filter((specialty) => {
    if (!specialtySearch.trim()) {
      return true;
    }

    return normalizeText(specialty.name).includes(normalizeText(specialtySearch));
  });
  const activeFilterCount =
    (query.trim() ? 1 : 0) + (selectedFilter !== "Все" ? 1 : 0);

  const markDoctorsLoading = () => {
    setDoctorsStatus("loading");
    setDoctorsError(null);
  };

  const markPromotionsLoading = () => {
    setPromotionsStatus("loading");
    setPromotionsError(null);
  };

  const currentNavigationEntry = (): NavigationEntry => ({
    screen,
    selectedDoctorId,
    currentClinicName,
  });

  const restoreNavigationEntry = (entry: NavigationEntry) => {
    setSelectedDoctorId(entry.selectedDoctorId);
    setCurrentClinicName(entry.currentClinicName);

    if (entry.screen === "detail" && entry.selectedDoctorId) {
      setDetailState({
        doctorId: entry.selectedDoctorId,
        status: doctorDetails[entry.selectedDoctorId] ? "success" : "loading",
        error: null,
      });
    }

    setScreen(entry.screen);
  };

  const navigateTo = (entry: NavigationEntry) => {
    setNavigationStack((current) => [...current, currentNavigationEntry()]);
    restoreNavigationEntry(entry);
  };

  const goBack = () => {
    triggerTelegramHaptic("light");

    if (specialtySheetOpen) {
      setSpecialtySheetOpen(false);
      setSpecialtySearch("");
      return;
    }

    const previousEntry = navigationStack.at(-1);
    if (previousEntry) {
      setNavigationStack((current) => current.slice(0, -1));
      restoreNavigationEntry(previousEntry);
      return;
    }

    if (screen === "detail") {
      setScreen("list");
      return;
    }

    if (screen === "list" || screen === "clinic") {
      setScreen("home");
    }
  };

  const clearExternalLinkToastTimer = () => {
    if (externalLinkToastTimerRef.current) {
      clearTimeout(externalLinkToastTimerRef.current);
      externalLinkToastTimerRef.current = null;
    }
  };

  const scheduleExternalLinkToastDismiss = (delayMs = 2600) => {
    clearExternalLinkToastTimer();
    externalLinkToastTimerRef.current = setTimeout(() => {
      setExternalLinkToast(null);
      externalLinkToastTimerRef.current = null;
    }, delayMs);
  };

  const openExternalLinkSafe = (url: string, sourceName: string) => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      return;
    }

    trackEvent("booking_cta_clicked", {
      targetHost: extractHost(trimmedUrl),
      sourceName: normalizeTelemetrySourceName(sourceName),
      sourceNameHash: hashTelemetryValue(sourceName),
    });

    triggerTelegramHaptic("light");

    const toastId = Date.now();
    setExternalLinkToast({
      id: toastId,
      status: "pending",
      url: trimmedUrl,
      sourceName,
    });

    const telegram = getTelegramWebApp();

    try {
      if (telegram?.openTelegramLink && /^https?:\/\/t\.me\//i.test(trimmedUrl)) {
        telegram.openTelegramLink(trimmedUrl);
        scheduleExternalLinkToastDismiss();
        return;
      }

      if (telegram?.openLink) {
        telegram.openLink(trimmedUrl);
        scheduleExternalLinkToastDismiss();
        return;
      }
    } catch {
      // Fall through to the browser path if the Telegram bridge rejects the link.
    }

    let popup: Window | null = null;

    try {
      popup = window.open(trimmedUrl, "_blank", "noopener,noreferrer");
    } catch {
      popup = null;
    }

    if (popup) {
      scheduleExternalLinkToastDismiss();
      return;
    }

    setExternalLinkToast({
      id: toastId,
      status: "blocked",
      url: trimmedUrl,
      sourceName,
    });
    scheduleExternalLinkToastDismiss(8000);
  };

  const setSmartSearchPending = (nextQuery: string) => {
    if (nextQuery.trim().length < 2) {
      setSmartSearch({
        status: "idle",
        error: null,
        results: null,
      });
      return;
    }

    setSmartSearch((current) => ({
      status: "loading",
      error: null,
      results: current.results,
    }));
  };

  useEffect(() => {
    return () => {
      if (externalLinkToastTimerRef.current) {
        clearTimeout(externalLinkToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    trackEvent("app_opened");
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetchCatalogOverview(controller.signal)
      .then((response) => {
        setOverview(response);
        setOverviewStatus("success");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setOverviewStatus("error");
        setOverviewError(
          error instanceof Error ? error.message : "Не удалось загрузить обзор каталога",
        );
      });

    return () => controller.abort();
  }, [overviewReloadKey]);

  useEffect(() => {
    if (screen !== "list") {
      return;
    }

    const controller = new AbortController();

    fetchDoctors({
      q: deferredQuery || undefined,
      specialty: selectedFilter === "Все" ? undefined : selectedFilter,
      page: 1,
      perPage: 24,
      signal: controller.signal,
    })
      .then((response) => {
        setDoctorList({
          total: response.total,
          items: response.items.map((item) => ({
            id: item.id,
            name: item.full_name,
            specialty: item.specialties[0] ?? "Специалист",
            clinic: item.clinics[0] ?? "Клиника уточняется",
            rating: item.rating_avg,
            reviewCount: item.reviews_count,
            clinicVerified: item.verified_clinic === true,
            promoTitle: item.promo_title,
            initials: toInitials(item.full_name),
          })),
        });
        setDoctorsStatus("success");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setDoctorsStatus("error");
        setDoctorsError(error instanceof Error ? error.message : "Не удалось загрузить врачей");
      });

    return () => controller.abort();
  }, [deferredQuery, doctorsReloadKey, screen, selectedFilter]);

  useEffect(() => {
    if (screen === "detail" || deferredQuery.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      fetchSmartSearch(deferredQuery, controller.signal)
        .then((results) => {
          if (controller.signal.aborted) {
            return;
          }

          setSmartSearch({
            status: "success",
            error: null,
            results,
          });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) {
            return;
          }

          setSmartSearch({
            status: "error",
            error:
              error instanceof Error ? error.message : "Не удалось обработать умный поиск",
            results: null,
          });
        });
    }, SMART_SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [deferredQuery, screen, smartSearchReloadKey]);

  useEffect(() => {
    const controller = new AbortController();

    fetchPromotions({
      page: 1,
      perPage: 6,
      signal: controller.signal,
    })
      .then((response) => {
        setPromotions(
          response.items.map((item) => ({
            id: item.id,
            clinic: item.clinic.name,
            title: item.title,
            deadline: formatDeadline(item.ends_at),
            source_url: item.source_url,
          })),
        );
        setPromotionsStatus("success");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setPromotionsStatus("error");
        setPromotionsError(error instanceof Error ? error.message : "Не удалось загрузить акции");
      });

    return () => controller.abort();
  }, [promotionsReloadKey]);

  useEffect(() => {
    if (
      screen !== "clinic" ||
      !currentClinicName ||
      catalogSnapshot ||
      catalogStatus !== "loading"
    ) {
      return;
    }

    const controller = new AbortController();

    fetchCatalogSnapshot(controller.signal)
      .then((snapshot) => {
        if (controller.signal.aborted) {
          return;
        }

        setCatalogSnapshot(snapshot);
        setCatalogStatus("success");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setCatalogStatus("error");
        setCatalogError(error instanceof Error ? error.message : "Не удалось загрузить клинику");
      });

    return () => controller.abort();
  }, [catalogSnapshot, catalogStatus, clinicReloadKey, currentClinicName, screen]);

  useEffect(() => {
    if (screen !== "detail" || !selectedDoctorId || doctorDetails[selectedDoctorId]) {
      return;
    }

    const controller = new AbortController();

    fetchDoctorDetail(selectedDoctorId, controller.signal)
      .then((response) => {
        const aggregatedReviews = aggregateReviewSummary(
          response.item.reviews.map((item) => ({
            source_name: item.source_name,
            source_page_url: item.source_page_url,
            rating_avg: item.rating_avg,
            reviews_count: item.reviews_count,
          })),
        );

        setDoctorDetails((current) => ({
          ...current,
          [selectedDoctorId]: {
            id: response.item.id,
            full_name: response.item.full_name,
            description_short: response.item.description_short,
            specialties: response.item.specialties.map((item) => item.name),
            clinics: uniqueBy(
              response.item.clinics.map((clinic) => ({
                id: clinic.id,
                name: clinic.name,
                address: clinic.address,
                site_url: clinic.site_url,
                booking_url: clinic.booking_url,
                profile_url: clinic.profile_url,
                official_booking_url: clinic.official_booking_url ?? null,
                official_profile_url: clinic.official_profile_url ?? null,
                aggregator_booking_url: clinic.aggregator_booking_url ?? null,
                aggregator_profile_url: clinic.aggregator_profile_url ?? null,
                verification_status: clinic.verification_status ?? null,
                verified_on_clinic_site: clinic.verified_on_clinic_site ?? false,
                last_verified_at: clinic.last_verified_at ?? null,
              })),
              (clinic) =>
                [
                  clinic.id,
                  clinic.name,
                  clinic.address ?? "",
                  clinic.profile_url ?? "",
                  clinic.booking_url ?? "",
                ].join(":"),
            ),
            promotions: uniqueBy(
              response.item.promotions.map((promotion) => ({
                id: promotion.id,
                title: promotion.title,
                ends_at: promotion.ends_at,
                clinic_name: promotion.clinic.name,
                source_url: promotion.source_url,
              })),
              (promotion) => promotion.id,
            ),
            reviews: response.item.reviews.map((review) => ({
              source_name: review.source_name,
              source_page_url: review.source_page_url,
              rating_avg: review.rating_avg,
              reviews_count: review.reviews_count,
            })),
            rating_avg:
              response.item.rating_avg ?? aggregatedReviews.rating_avg,
            reviews_count:
              response.item.reviews_count ?? aggregatedReviews.reviews_count,
          },
        }));
        setDetailState({
          doctorId: selectedDoctorId,
          status: "success",
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setDetailState({
          doctorId: selectedDoctorId,
          status: "error",
          error:
            error instanceof Error
              ? error.message
              : "Не удалось загрузить карточку врача",
        });
      });

    return () => controller.abort();
  }, [doctorDetails, screen, selectedDoctorId]);

  const selectedDoctor = selectedDoctorId ? doctorDetails[selectedDoctorId] ?? null : null;
  const shouldPreferSmartDoctorResults =
    screen === "list" &&
    selectedFilter === "Все" &&
    deferredQuery.length >= 2 &&
    smartSearch.status === "success" &&
    smartSearch.results?.query === deferredQuery;
  const aiDoctorList = shouldPreferSmartDoctorResults && smartSearch.results
    ? {
        total: smartSearch.results.doctors.length,
        items: smartSearch.results.doctors.map((doctor) => ({
          id: doctor.id,
          name: doctor.full_name,
          specialty: doctor.specialty,
          clinic: doctor.clinic,
          rating: doctor.rating_avg,
          reviewCount: doctor.reviews_count,
          clinicVerified: doctor.verified_clinic,
          promoTitle: null,
          initials: toInitials(doctor.full_name),
        })),
      }
    : null;
  const visibleDoctorList = aiDoctorList ?? doctorList;
  const visibleDoctorsStatus =
    screen === "list" &&
    selectedFilter === "Все" &&
    deferredQuery.length >= 2 &&
    (smartSearch.status === "loading" ||
      smartSearch.status === "idle" ||
      smartSearch.results?.query !== deferredQuery)
      ? ("loading" satisfies LoadStatus)
      : shouldPreferSmartDoctorResults
        ? ("success" satisfies LoadStatus)
        : doctorsStatus;
  const visibleDoctorsError = shouldPreferSmartDoctorResults ? null : doctorsError;
  const selectedDoctorListItem =
    visibleDoctorList.items.find((item) => item.id === selectedDoctorId) ?? null;
  const selectedClinicLabel = selectedDoctor
    ? selectedDoctor.clinics.length > 1
      ? formatCountWithWord(selectedDoctor.clinics.length, "клиника", "клиники", "клиник")
      : selectedDoctor.clinics[0]?.name ?? selectedDoctorListItem?.clinic ?? "Medsearch"
    : selectedDoctorListItem?.clinic ?? "Medsearch";

  useEffect(() => {
    if (screen !== "list" || deferredQuery.length < 2 || visibleDoctorsStatus !== "success") {
      return;
    }

    const searchKey = `${deferredQuery}:${selectedFilter}:${visibleDoctorList.total}`;
    if (trackedSearchRef.current !== searchKey) {
      trackedSearchRef.current = searchKey;
      trackEvent("search_submitted", {
        queryLength: deferredQuery.length,
        resultCount: visibleDoctorList.total,
      });
    }

    if (visibleDoctorList.total === 0 && trackedEmptySearchRef.current !== searchKey) {
      trackedEmptySearchRef.current = searchKey;
      trackEvent("empty_search_shown", {
        queryLength: deferredQuery.length,
      });
    }
  }, [deferredQuery, screen, selectedFilter, visibleDoctorList.total, visibleDoctorsStatus]);

  const retryDetail = () => {
    if (!selectedDoctorId) {
      return;
    }

    setDoctorDetails((current) => {
      const next = { ...current };
      delete next[selectedDoctorId];
      return next;
    });
    setDetailState({
      doctorId: selectedDoctorId,
      status: "loading",
      error: null,
    });
  };

  const focusSearchField = () => {
    if (typeof document === "undefined") {
      return;
    }

    document.getElementById("catalog-search")?.focus();
  };

  const scrollToPromotions = () => {
    triggerTelegramHaptic("selection");
    promotionsRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const openSmartSearchBestMatch = (match: SmartSearchBestMatch | null) => {
    if (!match) {
      openList();
      return;
    }

    switch (match.kind) {
      case "doctor":
        openDetail(match.id);
        return;
      case "specialty":
        applySpecialtyFilter(match.name);
        return;
      case "clinic":
        openClinic(match.name);
        return;
      case "promotion":
        openExternalLinkSafe(
          match.source_url,
          formatExternalSourceName(match.source_url, match.clinic_name),
        );
        return;
    }
  };

  const openList = ({
    filter,
    nextQuery,
  }: {
    filter?: string;
    nextQuery?: string;
  } = {}) => {
    triggerTelegramHaptic("selection");
    markDoctorsLoading();

    if (filter !== undefined) {
      setSelectedFilter(filter);
    }

    if (nextQuery !== undefined) {
      setQuery(nextQuery);
    }

    setSpecialtySheetOpen(false);
    setSpecialtySearch("");
    navigateTo({
      screen: "list",
      selectedDoctorId,
      currentClinicName: null,
    });
  };

  const applySpecialtyFilter = (filter: string) => {
    openList({
      filter,
      nextQuery: "",
    });
  };

  const openDetail = (doctorId: string) => {
    trackEvent("doctor_card_opened", {
      doctorId,
    });
    triggerTelegramHaptic("light");
    setSelectedDoctorId(doctorId);
    setDetailState({
      doctorId,
      status: doctorDetails[doctorId] ? "success" : "loading",
      error: null,
    });
    navigateTo({
      screen: "detail",
      selectedDoctorId: doctorId,
      currentClinicName,
    });
  };

  const openClinic = (clinicName: string) => {
    const normalizedClinicName = clinicName.trim();
    if (!normalizedClinicName) {
      return;
    }

    trackEvent("clinic_card_opened", {
      clinicNameHash: hashTelemetryValue(normalizedClinicName),
    });
    triggerTelegramHaptic("light");
    setCatalogStatus(catalogSnapshot ? "success" : "loading");
    setCatalogError(null);
    navigateTo({
      screen: "clinic",
      selectedDoctorId,
      currentClinicName: normalizedClinicName,
    });
  };

  const retryClinic = () => {
    if (!currentClinicName) {
      return;
    }

    setCatalogStatus(catalogSnapshot ? "success" : "loading");
    setCatalogError(null);
    setClinicReloadKey((current) => current + 1);
  };

  const resetFilters = () => {
    triggerTelegramHaptic("selection");
    markDoctorsLoading();
    setSelectedFilter("Все");
    setQuery("");
    setSpecialtySheetOpen(false);
    setSpecialtySearch("");
  };

  const handleHomeSearchSubmit = () => {
    triggerTelegramHaptic("light");
    trackEvent("search_submitted", {
      queryLength: query.trim().length,
      resultCount: smartSearch.results?.doctors.length ?? doctorList.total,
    });
    if (smartSearch.results?.best_match) {
      openSmartSearchBestMatch(smartSearch.results.best_match);
      return;
    }

    openList();
  };

  const applyTelegramStartParam = useEffectEvent((startParam: string | null) => {
    const normalizedStartParam = normalizeStartParam(startParam);
    if (!normalizedStartParam) {
      return;
    }

    if (appliedStartParamRef.current === normalizedStartParam) {
      return;
    }

    appliedStartParamRef.current = normalizedStartParam;

    if (normalizedStartParam === "tab_promotions") {
      requestAnimationFrame(() => {
        setScreen("home");
        promotionsRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
      return;
    }

    if (normalizedStartParam === "tab_clinics") {
      openList({
        filter: "Все",
        nextQuery: "клиника",
      });
      return;
    }

    if (normalizedStartParam.startsWith("specialty_")) {
      const specialtyCode = normalizedStartParam.slice("specialty_".length);
      const specialty = START_PARAM_SPECIALTIES[specialtyCode];
      if (specialty) {
        applySpecialtyFilter(specialty);
        return;
      }
    }

    if (normalizedStartParam.startsWith("clinic_")) {
      const clinicCode = normalizedStartParam.slice("clinic_".length);
      const clinicName = START_PARAM_CLINICS[clinicCode];
      if (clinicName) {
        openClinic(clinicName);
        return;
      }
    }

    if (normalizedStartParam.startsWith("query_")) {
      const queryValue = decodeQueryStartParam(
        normalizedStartParam.slice("query_".length),
      );
      if (queryValue.length >= 2) {
        openList({
          filter: "Все",
          nextQuery: queryValue,
        });
        return;
      }
    }

    const [rawMode, ...rest] = normalizedStartParam.split(":");
    const mode = rawMode.toLowerCase();
    const payload = rest.join(":").trim();

    if (mode === "promo" || normalizedStartParam.toLowerCase() === "promo") {
      requestAnimationFrame(() => {
        setScreen("home");
        promotionsRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
      return;
    }

    if (mode === "specialty" && payload) {
      applySpecialtyFilter(payload);
      return;
    }

    if ((mode === "search" || mode === "doctor" || mode === "clinic") && payload) {
      openList({
        filter: "Все",
        nextQuery: payload,
      });
      return;
    }

    openList({
      filter: "Все",
      nextQuery: normalizedStartParam.replaceAll("_", " "),
    });
  });

  useEffect(() => {
    const fallbackStartParam =
      typeof window === "undefined"
        ? null
        : getTelegramWebApp()?.initDataUnsafe?.start_param ??
          new URLSearchParams(window.location.search).get("startapp") ??
          new URLSearchParams(window.location.search).get("tgWebAppStartParam") ??
          new URLSearchParams(window.location.search).get("start");
    const initData = getTelegramWebApp()?.initData?.trim();

    if (!initData) {
      const frame = requestAnimationFrame(() => {
        applyTelegramStartParam(fallbackStartParam);
      });
      return () => cancelAnimationFrame(frame);
    }

    const controller = new AbortController();

    fetchTelegramSession(initData, controller.signal)
      .then((response) => {
        const firstName = response.session.user?.first_name?.trim();
        setTelegramDisplayName(firstName || null);
        applyTelegramStartParam(response.session.start_param ?? fallbackStartParam);
      })
      .catch(() => {
        applyTelegramStartParam(fallbackStartParam);
      });

    return () => controller.abort();
  }, []);

  const handleTelegramBack = useEffectEvent(() => {
    goBack();
  });

  useEffect(() => {
    const backButton = getTelegramWebApp()?.BackButton;
    if (!backButton) {
      return;
    }

    const handleBack = () => {
      handleTelegramBack();
    };

    if (specialtySheetOpen || screen !== "home") {
      backButton.show();
    } else {
      backButton.hide();
    }

    backButton.onClick?.(handleBack);
    return () => {
      backButton.offClick?.(handleBack);
    };
  }, [screen, specialtySheetOpen]);

  useEffect(() => {
    const webApp = getTelegramWebApp();
    if (!webApp?.enableClosingConfirmation || !webApp?.disableClosingConfirmation) {
      return;
    }

    const shouldProtectSession =
      specialtySheetOpen || screen !== "home" || Boolean(query.trim()) || selectedFilter !== "Все";

    if (shouldProtectSession) {
      webApp.enableClosingConfirmation();
    } else {
      webApp.disableClosingConfirmation();
    }

    return () => {
      webApp.disableClosingConfirmation?.();
    };
  }, [query, screen, selectedFilter, specialtySheetOpen]);

  const clinicRecord =
    currentClinicName && catalogSnapshot
      ? buildClinicRecord(catalogSnapshot, currentClinicName)
      : null;
  const clinicState: ClinicState = {
    clinicName: currentClinicName,
    status: currentClinicName
      ? catalogSnapshot
        ? "success"
        : catalogStatus
      : "idle",
    error: catalogError,
    record: clinicRecord,
  };

  return {
    screen,
    setScreen,
    query,
    setQuery,
    selectedFilter,
    currentClinicName,
    setCurrentClinicName,
    specialtySheetOpen,
    setSpecialtySheetOpen,
    specialtySearch,
    setSpecialtySearch,
    telegramDisplayName,
    externalLinkToast,
    promotionsRef,
    doctorList,
    promotionsStatus,
    promotionsError,
    promotions,
    overviewStatus,
    setOverviewStatus,
    overviewError,
    setOverviewError,
    overview,
    setOverviewReloadKey,
    setPromotionsReloadKey,
    smartSearch,
    setSmartSearchReloadKey,
    detailState,
    clinicState,
    deferredQuery,
    allSpecialties,
    popularSpecialties,
    visibleSheetSpecialties,
    activeFilterCount,
    selectedDoctor,
    visibleDoctorList,
    visibleDoctorsStatus,
    visibleDoctorsError,
    selectedClinicLabel,
    markDoctorsLoading,
    markPromotionsLoading,
    setSmartSearchPending,
    setDoctorsReloadKey,
    retryDetail,
    focusSearchField,
    scrollToPromotions,
    openSmartSearchBestMatch,
    openList,
    applySpecialtyFilter,
    openDetail,
    openClinic,
    retryClinic,
    goBack,
    resetFilters,
    handleHomeSearchSubmit,
    openExternalLinkSafe,
  };
}

export type CatalogState = ReturnType<typeof useCatalogState>;
