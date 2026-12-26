"use client";

import { PrimaryButton } from "@/components/ui/button";
import { DoctorCard } from "@/components/ui/doctor-card";
import { SearchInput } from "@/components/ui/search-input";
import {
  ArrowLeftIcon,
  EmptyState,
  ErrorState,
  FilterChip,
  LoadingState,
} from "@/components/catalog-screen-primitives";
import { formatCount } from "@/lib/use-catalog-state";
import { trackEvent } from "@/lib/telemetry";

import { type CatalogState } from "@/lib/use-catalog-state";

export function ListScreen({ state }: { state: CatalogState }) {
  const {
    goBack,
    query,
    setSmartSearchPending,
    markDoctorsLoading,
    setQuery,
    selectedFilter,
    activeFilterCount,
    setSpecialtySearch,
    setSpecialtySheetOpen,
    focusSearchField,
    resetFilters,
    visibleDoctorsStatus,
    visibleDoctorList,
    visibleDoctorsError,
    setDoctorsReloadKey,
    openDetail,
    openClinic,
  } = state;

  return (
            <>
    <header className="sticky top-0 z-sticky -mx-2 rounded-lg bg-header px-2 py-2 backdrop-blur">
      <div className="flex items-center gap-2">
        <PrimaryButton
          style="ghost"
          className="px-2"
          leadingIcon={<ArrowLeftIcon />}
          onClick={goBack}
        >
          Назад
        </PrimaryButton>
        <div className="min-w-0 flex-1">
          <div className="font-display text-base font-bold leading-tight text-text">
            {formatCount(visibleDoctorList.total)} врачей
          </div>
          <div className="truncate text-xs text-subtle">
            {selectedFilter === "Все"
              ? "Найдено в каталоге"
              : `Направление: ${selectedFilter}`}
          </div>
        </div>
      </div>
    </header>

    <SearchInput
      value={query}
      onChange={(nextValue) => {
        setSmartSearchPending(nextValue);
        markDoctorsLoading();
        setQuery(nextValue);
      }}
      onSubmit={() => {
        trackEvent("search_submitted", {
          queryLength: query.trim().length,
          resultCount: visibleDoctorList.total,
        });
      }}
      placeholder="Уточните врача, клинику или направление"
    />

    <section className="rounded-lg bg-surface p-3 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-link">
            Фильтры
          </div>
        </div>
        <div className="rounded-pill bg-section px-2 py-1 text-[11px] font-semibold text-subtle shadow-soft">
          {activeFilterCount} актив.
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <FilterChip
          active={selectedFilter !== "Все"}
          label={
            selectedFilter === "Все"
              ? "Все специальности"
              : selectedFilter
          }
          onClick={() => {
            setSpecialtySearch("");
            setSpecialtySheetOpen(true);
          }}
        />

        {query.trim() ? (
          <FilterChip
            label={`Запрос: ${query.trim()}`}
            onClick={focusSearchField}
          />
        ) : null}

        {(query.trim() || selectedFilter !== "Все") ? (
          <FilterChip label="Сбросить" onClick={resetFilters} />
        ) : null}
      </div>
    </section>

    {visibleDoctorsStatus === "loading" && visibleDoctorList.items.length === 0 ? (
      <LoadingState label="Загружаем врачей из облачного каталога" />
    ) : null}

    {visibleDoctorsStatus === "loading" && visibleDoctorList.items.length > 0 ? (
      <div className="rounded-pill bg-section px-3 py-2 text-center text-xs font-medium text-subtle shadow-soft">
        Обновляем список врачей...
      </div>
    ) : null}

    {visibleDoctorsStatus === "error" && visibleDoctorsError ? (
      <ErrorState
        title="Не удалось загрузить врачей"
        message={visibleDoctorsError}
        onRetry={() => {
          markDoctorsLoading();
          setDoctorsReloadKey((current) => current + 1);
        }}
      />
    ) : null}

    {visibleDoctorsStatus === "success" && visibleDoctorList.items.length === 0 ? (
      <EmptyState
        title="Ничего не найдено"
        description="Сбросьте фильтры или откройте весь каталог, чтобы увидеть больше врачей."
        actionLabel="Сбросить фильтры"
        onAction={resetFilters}
      />
    ) : null}

    {visibleDoctorList.items.length > 0 ? (
      <section className="space-y-3">
        {visibleDoctorList.items.map((doctor) => (
          <DoctorCard
            key={doctor.id}
            doctor={doctor}
            onSelect={openDetail}
            onClinicSelect={openClinic}
          />
        ))}
      </section>
    ) : null}
            </>
  );
}
