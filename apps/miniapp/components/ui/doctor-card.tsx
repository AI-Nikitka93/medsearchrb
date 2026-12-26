import type { KeyboardEvent } from "react";

import { HaloRating } from "@/components/ui/halo-rating";
import { PromoBadge } from "@/components/ui/promo-badge";

export type DoctorCardData = {
  id: string;
  name: string;
  specialty: string;
  clinic: string;
  rating: number | null;
  reviewCount: number;
  clinicVerified?: boolean;
  promoTitle?: string | null;
  initials: string;
};

type DoctorCardProps = {
  doctor: DoctorCardData;
  onSelect: (doctorId: string) => void;
  onClinicSelect?: (clinicName: string) => void;
};

function MapPinIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="mt-0.5 size-3.5 shrink-0 stroke-current"
      fill="none"
      strokeWidth="1.8"
    >
      <path d="M10 17s5-4.5 5-9a5 5 0 0 0-10 0c0 4.5 5 9 5 9Z" />
      <circle cx="10" cy="8" r="1.5" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-4 stroke-current"
      fill="none"
      strokeWidth="1.8"
    >
      <path d="m8 5 5 5-5 5" />
    </svg>
  );
}

export function DoctorCard({ doctor, onSelect, onClinicSelect }: DoctorCardProps) {
  const handleCardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }

    event.preventDefault();
    onSelect(doctor.id);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="doctor-card"
      onClick={() => onSelect(doctor.id)}
      onKeyDown={handleCardKeyDown}
      className="surface-card w-full rounded-md p-2.5 text-left transition-transform duration-fast ease-standard hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link active:scale-[0.99]"
    >
      <div className="flex items-start gap-2.5">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-section font-display text-sm font-bold text-accent shadow-soft">
          {doctor.initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <div className="min-w-0 break-words font-display text-[15px] font-bold leading-[1.18] text-text">
              {doctor.name}
            </div>
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-section text-link">
              <ChevronIcon />
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <div className="shrink-0">
              <HaloRating
                rating={doctor.rating}
                reviewCount={doctor.reviewCount}
                compact
              />
            </div>
            <span className="min-w-0 flex-1 break-words text-xs font-medium leading-4 text-subtle">
              {doctor.specialty}
            </span>
          </div>

          <div className="mt-1 flex min-w-0 items-start gap-1.5 text-xs leading-4 text-subtle">
            <MapPinIcon />
            {onClinicSelect ? (
              <button
                type="button"
                className="min-w-0 break-words text-left text-link hover:underline"
                onClick={(event) => {
                  event.stopPropagation();
                  onClinicSelect(doctor.clinic);
                }}
              >
                {doctor.clinic}
              </button>
            ) : (
              <span className="min-w-0 break-words">{doctor.clinic}</span>
            )}
          </div>

          {doctor.clinicVerified ? (
            <div className="mt-1.5">
              <span className="inline-flex max-w-full rounded-pill bg-section px-2 py-1 text-xs font-medium text-link">
                Связь с клиникой подтверждена
              </span>
            </div>
          ) : null}

          {doctor.promoTitle ? (
            <div className="mt-2">
              <PromoBadge
                compact
                clinic={doctor.clinic}
                title={doctor.promoTitle}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
