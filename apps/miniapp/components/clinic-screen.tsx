"use client";

import { PrimaryButton } from "@/components/ui/button";
import { DoctorCard } from "@/components/ui/doctor-card";
import { PromoBadge } from "@/components/ui/promo-badge";
import {
  ArrowLeftIcon,
  EmptyState,
  ErrorState,
  LoadingState,
  SectionHeader,
} from "@/components/catalog-screen-primitives";
import { formatCount, formatExternalSourceName } from "@/lib/use-catalog-state";
import { extractHost, trackEvent } from "@/lib/telemetry";

import { type CatalogState } from "@/lib/use-catalog-state";

function MapPinIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="mt-0.5 size-4 shrink-0 stroke-current"
      fill="none"
      strokeWidth="1.8"
    >
      <path d="M10 17s5-4.5 5-9a5 5 0 0 0-10 0c0 4.5 5 9 5 9Z" />
      <circle cx="10" cy="8" r="1.5" />
    </svg>
  );
}

function ExternalIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-4 shrink-0 stroke-current"
      fill="none"
      strokeWidth="1.8"
    >
      <path d="M7 6h7v7" />
      <path d="m6 14 8-8" />
      <path d="M14 14v1.5H4.5v-10H6" />
    </svg>
  );
}

export function ClinicScreen({ state }: { state: CatalogState }) {
  const {
    clinicState,
    currentClinicName,
    goBack,
    openDetail,
    openClinic,
    openExternalLinkSafe,
    retryClinic,
  } = state;

  const clinic = clinicState.record;
  const title = clinic?.name ?? currentClinicName ?? "Клиника";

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
            <div className="truncate font-display text-base font-bold leading-tight text-text">
              {title}
            </div>
            <div className="truncate text-xs text-subtle">Карточка клиники</div>
          </div>
        </div>
      </header>

      {clinicState.status === "loading" ? (
        <LoadingState label="Загружаем клинику из каталога" />
      ) : null}

      {clinicState.status === "error" && clinicState.error ? (
        <ErrorState
          title="Клиника пока не открылась"
          message={clinicState.error}
          onRetry={retryClinic}
        />
      ) : null}

      {clinicState.status === "success" && !clinic ? (
        <EmptyState
          title="Клиника не найдена"
          description="Попробуйте открыть клинику из карточки врача или результата поиска."
        />
      ) : null}

      {clinicState.status === "success" && clinic ? (
        <>
          <section className="rounded-lg bg-[var(--tg-theme-bg-color)] p-4 text-[var(--tg-theme-text-color)] shadow-card">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-link">
              Клиника
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold leading-tight text-text">
              {clinic.name}
            </h1>
            <div className="mt-3 flex items-start gap-2 text-sm leading-5 text-subtle">
              <MapPinIcon />
              <span>{clinic.address ?? "Адрес уточняется"}</span>
            </div>
            {clinic.site_url ? (
              <div className="mt-3">
                <PrimaryButton
                  className="min-h-9 border border-divider bg-transparent px-3 py-2 text-xs"
                  style="secondary"
                  leadingIcon={<ExternalIcon />}
                  onClick={() =>
                    openExternalLinkSafe(
                      clinic.site_url ?? "",
                      formatExternalSourceName(clinic.site_url, clinic.name),
                    )
                  }
                >
                  Официальный сайт клиники ↗
                </PrimaryButton>
              </div>
            ) : null}
          </section>

          {clinic.promotions.length > 0 ? (
            <section className="space-y-2">
              <SectionHeader title="Акции клиники" />
              <div className="space-y-2">
                {clinic.promotions.map((promotion) => (
                  <PromoBadge
                    key={promotion.id}
                    clinic={promotion.clinic}
                    title={promotion.title}
                    deadline={promotion.deadline}
                    sourceUrl={promotion.source_url}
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
            </section>
          ) : null}

          <section className="space-y-2">
            <SectionHeader
              title="Врачи клиники"
              actionLabel={`${formatCount(clinic.doctors.length)} врачей`}
            />
            {clinic.doctors.length > 0 ? (
              <div className="space-y-3">
                {clinic.doctors.map((doctor) => (
                  <DoctorCard
                    key={doctor.id}
                    doctor={doctor}
                    onSelect={openDetail}
                    onClinicSelect={openClinic}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                title="Врачи не найдены"
                description="В полном снимке каталога пока нет врачей, привязанных к этой клинике."
              />
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
