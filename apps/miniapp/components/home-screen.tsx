"use client";

import { useEffect, useState } from "react";

import { PromoBadge } from "@/components/ui/promo-badge";
import { SearchInput } from "@/components/ui/search-input";
import {
  ArrowRightIcon,
  EmptyState,
  ErrorState,
  FilterChip,
  LoadingState,
  QuickActionCard,
  SearchFocusIcon,
  SearchGroup,
  SearchResultButton,
  SectionHeader,
  SparkIcon,
  TicketIcon,
} from "@/components/catalog-screen-primitives";
import {
  formatCount,
  formatCountWord,
  formatExternalSourceName,
  formatSearchIntent,
  formatSearchMatchSubtitle,
  formatSearchMatchTitle,
} from "@/lib/use-catalog-state";
import { extractHost, trackEvent } from "@/lib/telemetry";

import { type CatalogState } from "@/lib/use-catalog-state";

const SNAPSHOT_STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const SNAPSHOT_CLOCK_SKEW_MS = 5 * 60 * 1000;

function formatSnapshotGeneratedAt(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    return null;
  }

  return new Intl.DateTimeFormat("ru-BY", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Minsk",
  }).format(timestamp);
}

export function HomeScreen({ state }: { state: CatalogState }) {
  const {
    telegramDisplayName,
    doctorList,
    overview,
    promotions,
    query,
    setSmartSearchPending,
    setQuery,
    handleHomeSearchSubmit,
    deferredQuery,
    smartSearch,
    setSmartSearchReloadKey,
    openSmartSearchBestMatch,
    applySpecialtyFilter,
    openDetail,
    openClinic,
    openList,
    openExternalLinkSafe,
    allSpecialties,
    setSpecialtySearch,
    setSpecialtySheetOpen,
    scrollToPromotions,
    focusSearchField,
    overviewStatus,
    overviewError,
    setOverviewStatus,
    setOverviewError,
    setOverviewReloadKey,
    popularSpecialties,
    promotionsRef,
    promotionsStatus,
    promotionsError,
    markPromotionsLoading,
    setPromotionsReloadKey,
  } = state;
  const snapshotGeneratedAt = formatSnapshotGeneratedAt(overview?.generated_at);
  const [snapshotCheckedAt, setSnapshotCheckedAt] = useState<number | null>(null);

  useEffect(() => {
    const initialCheck = window.setTimeout(
      () => setSnapshotCheckedAt(Date.now()),
      0,
    );

    const generatedAt = Date.parse(overview?.generated_at ?? "");
    const checkedAt = Date.now();
    if (
      !Number.isFinite(generatedAt) ||
      generatedAt > checkedAt + SNAPSHOT_CLOCK_SKEW_MS
    ) {
      return () => window.clearTimeout(initialCheck);
    }

    const staleAt = generatedAt + SNAPSHOT_STALE_AFTER_MS;
    if (staleAt <= checkedAt) {
      return () => window.clearTimeout(initialCheck);
    }

    const timeout = window.setTimeout(
      () => setSnapshotCheckedAt(Date.now()),
      staleAt - checkedAt + 1,
    );
    return () => {
      window.clearTimeout(initialCheck);
      window.clearTimeout(timeout);
    };
  }, [overview?.generated_at, overviewStatus]);

  const snapshotTimestamp = Date.parse(overview?.generated_at ?? "");
  const snapshotTimestampIsUntrusted =
    snapshotCheckedAt !== null &&
    (!Number.isFinite(snapshotTimestamp) ||
      snapshotTimestamp > snapshotCheckedAt + SNAPSHOT_CLOCK_SKEW_MS);
  const snapshotIsOlderThanThreshold =
    snapshotCheckedAt !== null &&
    Number.isFinite(snapshotTimestamp) &&
    snapshotCheckedAt - snapshotTimestamp > SNAPSHOT_STALE_AFTER_MS;
  const snapshotIsStale =
    overviewStatus !== "loading" &&
    (snapshotTimestampIsUntrusted || snapshotIsOlderThanThreshold);

  return (
            <>
    <section className="rounded-lg bg-surface p-3 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-link">
            Medsearch BY
          </div>
          {telegramDisplayName ? (
            <div className="mt-1 text-sm font-semibold text-link">
              Привет, {telegramDisplayName}
            </div>
          ) : null}
          <h1 className="mt-2 font-display text-[25px] font-bold leading-[1.05] text-text">
            Быстрый поиск врача в Минске
          </h1>
          <p className="mt-2 text-sm leading-5 text-subtle">
            Врач, клиника и акции — в одном каталоге без лишних шагов.
          </p>
        </div>
        <div className="rounded-pill bg-section px-2 py-1 text-[11px] font-semibold text-subtle shadow-soft">
          Минск
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs text-subtle">
        <span className="rounded-pill bg-section px-3 py-2 shadow-soft">
          <span className="font-semibold text-text">
            {doctorList.total > 0
              ? formatCount(doctorList.total)
              : overview
                ? formatCount(overview.doctors_total)
                : "..."}
          </span>{" "}
          {formatCountWord(
            doctorList.total > 0
              ? doctorList.total
              : overview
                ? overview.doctors_total
                : 0,
            "врач",
            "врача",
            "врачей",
          )}
        </span>
        <span className="rounded-pill bg-section px-3 py-2 shadow-soft">
          <span className="font-semibold text-text">
            {overview ? formatCount(overview.clinics_total) : "..."}
          </span>{" "}
          {overview
            ? formatCountWord(
                overview.clinics_total,
                "клиника",
                "клиники",
                "клиник",
              )
            : "клиник"}
        </span>
        <span className="rounded-pill bg-section px-3 py-2 shadow-soft">
          <span className="font-semibold text-text">
            {overview
              ? formatCount(overview.promotions_total)
              : promotions.length > 0
                ? formatCount(promotions.length)
                : "..."}
          </span>{" "}
          {overview
            ? formatCountWord(
                overview.promotions_total,
                "акция",
                "акции",
                "акций",
              )
            : promotions.length > 0
              ? formatCountWord(promotions.length, "акция", "акции", "акций")
              : "акций"}
        </span>
      </div>

      <div className="mt-3 rounded-md border border-divider bg-section px-3 py-2 text-xs text-subtle">
        {snapshotGeneratedAt
          ? `Снимок каталога сформирован ${snapshotGeneratedAt}.`
          : "Дата формирования снимка каталога не указана."}
        {snapshotIsStale ? (
          <p className="mt-1 font-semibold text-danger" role="status">
            {snapshotTimestampIsUntrusted
              ? "Актуальность каталога подтвердить не удалось. Перед записью проверьте сайт первоисточника."
              : "Снимок старше суток: данные могут быть устаревшими. Перед записью проверьте сайт первоисточника."}
          </p>
        ) : (
          <span>
            {" "}Сведения могут измениться. Источники: YDoc, 103.by. Перед
            записью сверяйте детали с сайтом источника.
          </span>
        )}
      </div>
    </section>

    <SearchInput
      value={query}
      onChange={(nextValue) => {
        setSmartSearchPending(nextValue);
        setQuery(nextValue);
      }}
      onSubmit={handleHomeSearchSubmit}
      placeholder="Врач, специальность или клиника"
    />

    {deferredQuery.length >= 2 ? (
      <section className="space-y-2 rounded-lg bg-surface p-3 shadow-card">
        <SectionHeader
          eyebrow="Search V2"
          title={formatSearchIntent(
            smartSearch.results?.intent ?? "mixed",
          )}
        />

        {smartSearch.status === "loading" ? (
          <LoadingState label="Уточняем врача, клинику, направление и акции" />
        ) : null}

        {smartSearch.status === "error" && smartSearch.error ? (
          <ErrorState
            title="Умный поиск временно недоступен"
            message={smartSearch.error}
            onRetry={() => setSmartSearchReloadKey((current) => current + 1)}
          />
        ) : null}

        {smartSearch.status === "success" && smartSearch.results ? (
          <div className="space-y-3">
            {smartSearch.results.best_match ? (
              <SearchGroup title="Лучшее совпадение">
                <SearchResultButton
                  title={formatSearchMatchTitle(smartSearch.results.best_match)}
                  subtitle={formatSearchMatchSubtitle(
                    smartSearch.results.best_match,
                  )}
                  badge={
                    smartSearch.results.best_match.kind === "doctor"
                      ? smartSearch.results.best_match.verified_clinic
                        ? "Подтверждено"
                        : `${smartSearch.results.best_match.reviews_count} отзывов`
                      : smartSearch.results.best_match.kind === "specialty"
                        ? `${formatCount(smartSearch.results.best_match.count)} врачей`
                        : undefined
                  }
                  onClick={() =>
                    openSmartSearchBestMatch(smartSearch.results?.best_match ?? null)
                  }
                />
              </SearchGroup>
            ) : null}

            {smartSearch.results.suggestions.length > 0 ? (
              <SearchGroup title="Подсказки">
                <div className="flex flex-wrap gap-2">
                  {smartSearch.results.suggestions.map((suggestion) => (
                    <FilterChip
                      key={suggestion}
                      label={suggestion}
                      onClick={() => {
                        setSmartSearchPending(suggestion);
                        setQuery(suggestion);
                      }}
                    />
                  ))}
                </div>
              </SearchGroup>
            ) : null}

            {smartSearch.results.doctors.length > 0 ? (
              <SearchGroup title="Врачи">
                {smartSearch.results.doctors.slice(0, 3).map((doctor) => (
                  <SearchResultButton
                    key={doctor.id}
                    title={doctor.full_name}
                    subtitle={`${doctor.specialty} • ${doctor.clinic}`}
                    badge={
                      doctor.verified_clinic
                        ? `${doctor.reviews_count} отзывов • сайт подтвержден`
                        : `${doctor.reviews_count} отзывов`
                    }
                    onClick={() => openDetail(doctor.id)}
                  />
                ))}
              </SearchGroup>
            ) : null}

            {smartSearch.results.specialties.length > 0 ? (
              <SearchGroup title="Специальности">
                <div className="flex flex-wrap gap-2">
                  {smartSearch.results.specialties.map((specialty) => (
                    <FilterChip
                      key={specialty.slug}
                      label={`${specialty.name} · ${formatCount(specialty.count)}`}
                      onClick={() => applySpecialtyFilter(specialty.name)}
                    />
                  ))}
                </div>
              </SearchGroup>
            ) : null}

            {smartSearch.results.clinics.length > 0 ? (
              <SearchGroup title="Клиники">
                {smartSearch.results.clinics.slice(0, 2).map((clinic) => (
                  <SearchResultButton
                    key={clinic.id}
                    title={clinic.name}
                    subtitle={
                      clinic.address ??
                      `${formatCount(clinic.doctors_count)} врачей • ${formatCount(clinic.promotions_count)} акций`
                    }
                    badge={clinic.verified ? "Сайт подтвержден" : undefined}
                    onClick={() => openClinic(clinic.name)}
                  />
                ))}
              </SearchGroup>
            ) : null}

            {smartSearch.results.promotions.length > 0 ? (
              <SearchGroup title="Акции">
                {smartSearch.results.promotions.slice(0, 2).map((promotion) => (
                  <SearchResultButton
                    key={promotion.id}
                    title={promotion.title}
                    subtitle={promotion.clinic_name}
                    onClick={() => {
                      trackEvent("promo_card_opened", {
                        promoId: promotion.id,
                        targetHost: extractHost(promotion.source_url),
                      });
                      openExternalLinkSafe(
                        promotion.source_url,
                        formatExternalSourceName(
                          promotion.source_url,
                          promotion.clinic_name,
                        ),
                      );
                    }}
                  />
                ))}
              </SearchGroup>
            ) : null}

            {smartSearch.results.best_match === null ? (
              <EmptyState
                title="Ничего точного не нашли"
                description="Попробуйте фамилию врача, клинику, специальность или запрос вроде «щитовидка»."
                actionLabel="Открыть весь каталог"
                onAction={() => openList({ filter: "Все", nextQuery: "" })}
              />
            ) : null}
          </div>
        ) : null}
      </section>
    ) : null}

    <section className="space-y-2">
      <SectionHeader title="Быстрый старт" />
      <div className="grid grid-cols-1 gap-2">
        <QuickActionCard
          title="Все врачи"
          subtitle="Открыть полный каталог"
          badge={
            doctorList.total > 0
              ? `${formatCount(doctorList.total)}`
              : overview
                ? `${formatCount(overview.doctors_total)}`
                : undefined
          }
          icon={<ArrowRightIcon />}
          onClick={() => openList({ filter: "Все", nextQuery: "" })}
        />
        <QuickActionCard
          title="По специальности"
          subtitle="Выбрать направление"
          badge={`${allSpecialties.length}`}
          icon={<SparkIcon />}
          onClick={() => {
            setSpecialtySearch("");
            setSpecialtySheetOpen(true);
          }}
        />
        <QuickActionCard
          title="Горячие акции"
          subtitle="Посмотреть скидки клиник"
          badge={overview ? `${formatCount(overview.promotions_total)}` : undefined}
          icon={<TicketIcon />}
          onClick={scrollToPromotions}
        />
        <QuickActionCard
          title="Умный поиск"
          subtitle="Ввести врача или клинику"
          icon={<SearchFocusIcon />}
          onClick={focusSearchField}
        />
      </div>
    </section>

    <section className="space-y-2">
      <SectionHeader
        title="Часто ищут"
        actionLabel="Все направления"
        onAction={() => {
          setSpecialtySearch("");
          setSpecialtySheetOpen(true);
        }}
      />

      {overviewStatus === "loading" ? (
        <LoadingState label="Собираем популярные направления" />
      ) : null}

      {overviewStatus === "error" && overviewError ? (
        <ErrorState
          title="Не удалось загрузить направления"
          message={overviewError}
          onRetry={() => {
            setOverviewStatus("loading");
            setOverviewError(null);
            setOverviewReloadKey((current) => current + 1);
          }}
        />
      ) : null}

      {overviewStatus !== "loading" && popularSpecialties.length > 0 ? (
        <div className="grid grid-cols-2 gap-2">
          {popularSpecialties.map((specialty) => (
            <button
              key={specialty.slug}
              type="button"
              onClick={() => applySpecialtyFilter(specialty.name)}
              className="surface-card rounded-lg px-3 py-2 text-left transition-transform duration-fast ease-standard hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link active:scale-[0.99]"
            >
              <div className="text-[15px] font-bold text-text">
                {specialty.name}
              </div>
              <div className="mt-1 text-xs text-subtle">
                {specialty.count > 0
                  ? `${formatCount(specialty.count)} врачей`
                  : "Открыть подборку"}
              </div>
            </button>
          ))}
        </div>
      ) : null}
    </section>

    <section ref={promotionsRef} className="space-y-2">
      <SectionHeader
        title="Горячие предложения"
        actionLabel="Все врачи"
        onAction={() => openList({ filter: "Все", nextQuery: "" })}
      />

      {promotionsStatus === "loading" ? (
        <LoadingState label="Загружаем акции из облачного каталога" />
      ) : null}

      {promotionsStatus === "error" && promotionsError ? (
        <ErrorState
          title="Акции временно недоступны"
          message={promotionsError}
          onRetry={() => {
            markPromotionsLoading();
            setPromotionsReloadKey((current) => current + 1);
          }}
        />
      ) : null}

      {promotionsStatus === "success" && promotions.length === 0 ? (
        <EmptyState
          title="Акций пока нет"
          description="Когда парсеры найдут свежие предложения, они появятся здесь автоматически."
        />
      ) : null}

      {promotionsStatus === "success" && promotions.length > 0 ? (
        <div className="space-y-2">
          {promotions.map((promotion) => (
            <PromoBadge
              key={promotion.id}
              {...promotion}
              sourceUrl={promotion.source_url}
              onClinicClick={openClinic}
              onClick={() => {
                trackEvent("promo_card_opened", {
                  promoId: promotion.id,
                  targetHost: extractHost(promotion.source_url),
                });
                openExternalLinkSafe(
                  promotion.source_url,
                  formatExternalSourceName(promotion.source_url, promotion.clinic),
                );
              }}
            />
          ))}
        </div>
      ) : null}
    </section>

    <section className="rounded-lg bg-surface p-3 shadow-soft">
      <div className="text-sm font-semibold text-text">
        Онлайн-каталог из облачной базы
      </div>
      <div className="mt-1 text-sm leading-5 text-subtle">
        Откроем карточку врача, покажем клинику и переведем на оригинальную
        запись без лишних шагов.
      </div>
      <div className="mt-2 text-xs text-hint">Создано @AI_Nikitka93</div>
    </section>
            </>
  );
}
