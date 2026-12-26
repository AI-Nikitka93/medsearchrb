"use client";

import { PrimaryButton } from "@/components/ui/button";
import { HaloRating } from "@/components/ui/halo-rating";
import { PromoBadge } from "@/components/ui/promo-badge";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/catalog-screen-primitives";
import {
  buildClinicActions,
  formatDeadline,
  formatExternalSourceName,
  formatReviewCtaLabel,
  formatReviewSourceName,
  toInitials,
} from "@/lib/use-catalog-state";
import { extractHost, trackEvent } from "@/lib/telemetry";

import { type CatalogState } from "@/lib/use-catalog-state";

export function DetailScreen({ state }: { state: CatalogState }) {
  const {
    goBack,
    selectedClinicLabel,
    detailState,
    retryDetail,
    selectedDoctor,
    openClinic,
    openExternalLinkSafe,
  } = state;

  return (
            <>
    <header className="flex items-center justify-between gap-2">
      <PrimaryButton
        style="ghost"
        className="px-2"
        leadingIcon={<ArrowLeftIcon />}
        onClick={goBack}
      >
        Назад
      </PrimaryButton>
      <div className="text-xs font-semibold uppercase tracking-[0.16em] text-link">
        {selectedClinicLabel}
      </div>
    </header>

    {detailState.status === "loading" ? (
      <LoadingState label="Загружаем карточку врача" />
    ) : null}

    {detailState.status === "error" && detailState.error ? (
      <ErrorState
        title="Карточка врача пока не открылась"
        message={detailState.error}
        onRetry={retryDetail}
      />
    ) : null}

    {detailState.status === "success" && selectedDoctor ? (
      <>
        <section className="rounded-lg bg-section p-4 shadow-card">
          <div className="flex items-start gap-3">
            <div className="flex size-20 shrink-0 items-center justify-center rounded-lg bg-surface font-display text-2xl font-bold text-accent shadow-soft">
              {toInitials(selectedDoctor.full_name)}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-2xl font-bold leading-tight text-text">
                {selectedDoctor.full_name}
              </h1>
              <p className="mt-1 text-sm text-subtle">
                {selectedDoctor.specialties[0] ?? "Специалист"},{" "}
                {selectedDoctor.description_short ??
                  "прием в частных клиниках Минска"}
              </p>
              <div className="mt-3">
                <HaloRating
                  rating={selectedDoctor.rating_avg}
                  reviewCount={selectedDoctor.reviews_count}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-lg bg-surface p-3 shadow-card">
          <h2 className="font-display text-lg font-bold text-sectionHeader">
            Где принимает
          </h2>
          {selectedDoctor.clinics.length === 0 ? (
            <div className="mt-3 text-sm text-subtle">
              Клиники для этого врача еще не загружены.
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {selectedDoctor.clinics.map((clinic) => {
                const clinicActions = buildClinicActions(clinic);

                return (
                  <div
                    key={clinic.id}
                    className="rounded-md bg-page px-3 py-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          className="text-left text-sm font-semibold text-link hover:underline"
                          onClick={() => openClinic(clinic.name)}
                        >
                          {clinic.name}
                        </button>
                        <div className="mt-1 text-sm text-subtle">
                          {clinic.address ?? "Адрес уточняется"}
                        </div>
                      </div>
                      <ArrowRightIcon />
                    </div>

                    {clinicActions.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {clinicActions.map((action) => (
                          <PrimaryButton
                            key={action.key}
                            className={`min-h-9 px-3 py-2 text-xs ${
                              action.style === "secondary"
                                ? "border border-divider bg-transparent"
                                : ""
                            }`}
                            style={action.style}
                            onClick={() =>
                              openExternalLinkSafe(action.url, action.sourceName)
                            }
                          >
                            {action.label}
                          </PrimaryButton>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-3 text-xs text-subtle">
                        Для этой клиники ссылка на запись пока не загружена.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-sectionHeader">
            Отзывы по источникам
          </h2>
          {selectedDoctor.reviews.length === 0 ? (
            <EmptyState
              title="Отзывы еще не загружены"
              description="Пока у этого врача нет source breakdown по отзывам."
            />
          ) : (
            <div className="space-y-2">
              {selectedDoctor.reviews.map((review) => (
                <div
                  key={`${review.source_name}:${review.source_page_url}`}
                  className="rounded-lg bg-surface p-3 shadow-soft"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-text">
                        {formatReviewSourceName(review.source_name)}
                      </div>
                      <div className="mt-1 text-sm text-subtle">
                        {review.reviews_count <= 0
                          ? "Отзывов пока нет"
                          : review.rating_avg !== null
                            ? `Рейтинг ${review.rating_avg.toFixed(1)} • ${review.reviews_count} отзывов`
                            : `${review.reviews_count} отзывов`}
                      </div>
                    </div>
                    <PrimaryButton
                      className="min-h-9 border border-divider bg-transparent px-3 py-2 text-xs"
                      style="secondary"
                      onClick={() =>
                        openExternalLinkSafe(
                          review.source_page_url,
                          formatExternalSourceName(
                            review.source_page_url,
                            formatReviewSourceName(review.source_name),
                          ),
                        )
                      }
                    >
                      {formatReviewCtaLabel(review.source_name)}
                    </PrimaryButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold text-sectionHeader">
            Акции клиник врача
          </h2>
          {selectedDoctor.promotions.length === 0 ? (
            <EmptyState
              title="Акции не найдены"
              description="В клиниках, где принимает врач, пока нет активных акций в загруженных источниках."
            />
          ) : (
            selectedDoctor.promotions.map((promotion) => (
              <PromoBadge
                key={promotion.id}
                clinic={promotion.clinic_name}
                title={promotion.title}
                deadline={formatDeadline(promotion.ends_at)}
                sourceUrl={promotion.source_url}
                onClinicClick={openClinic}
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
            ))
          )}
        </section>

        <section className="rounded-lg bg-surface p-3 text-sm leading-6 text-subtle shadow-soft">
          Мы честно показываем, куда ведет каждая ссылка: на сайт клиники,
          на запись через агрегатор или на карточку врача. Если врач
          принимает в нескольких местах, выбирайте нужную клинику прямо
          в этом блоке.
        </section>
      </>
    ) : null}
            </>
  );
}
