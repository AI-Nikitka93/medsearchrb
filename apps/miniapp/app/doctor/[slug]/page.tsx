import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  DoctorClinicCard,
  DoctorDataSources,
  DoctorRating,
  ExternalSourceLink,
  PublicProfilePage,
  formatReviewCount,
  plainText,
} from "@/components/public-profile-page";
import {
  findPublicDoctor,
  getPublicCatalogSnapshot,
  getPublicDoctors,
} from "@/lib/public-catalog";
import { absoluteSiteUrl } from "@/lib/site-config";

export const dynamicParams = false;

type DoctorPageProps = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return getPublicDoctors().map((doctor) => ({ slug: doctor.slug }));
}

export async function generateMetadata({
  params,
}: DoctorPageProps): Promise<Metadata> {
  const { slug } = await params;
  const doctor = findPublicDoctor(slug);
  if (!doctor) {
    return {};
  }

  const specialties = doctor.specialties.map((item) => item.name).join(", ");
  const canonical = absoluteSiteUrl(
    "doctor/" + encodeURIComponent(slug) + "/",
  ).toString();
  const description = plainText(
    [
      specialties ? "Специальности: " + specialties + "." : "",
      doctor.description_short,
      doctor.clinics.length > 0
        ? "Места приёма: " +
          doctor.clinics.map((clinic) => clinic.name).join(", ") +
          "."
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  );

  return {
    title: doctor.full_name + (specialties ? " — " + specialties : ""),
    description:
      description ||
      "Специальности, места приёма и ссылки на источники для врача " +
        doctor.full_name +
        ".",
    alternates: { canonical },
    openGraph: {
      type: "profile",
      url: canonical,
      title: doctor.full_name,
      description,
    },
  };
}

function isPromotionCurrent(endsAt: string | null) {
  if (!endsAt) {
    return true;
  }

  const expiration = Date.parse(endsAt);
  return !Number.isFinite(expiration) || expiration >= Date.now();
}

export default async function DoctorPage({ params }: DoctorPageProps) {
  const { slug } = await params;
  const doctor = findPublicDoctor(slug);
  if (!doctor) {
    notFound();
  }

  const snapshot = getPublicCatalogSnapshot();
  const specialties = Array.from(
    new Set(doctor.specialties.map((item) => item.name)),
  );
  const currentPromotions = doctor.promotions.filter((promotion) =>
    isPromotionCurrent(promotion.ends_at),
  );
  const summary =
    plainText(doctor.description_short, 280) ||
    (specialties.length > 0
      ? specialties.join(", ")
      : "Информация о специальностях уточняется");

  return (
    <PublicProfilePage
      eyebrow="Врач · Минск"
      title={doctor.full_name}
      summary={summary}
      generatedAt={snapshot.generated_at}
    >
      <DoctorDataSources doctor={doctor} />

      {specialties.length > 0 ? (
        <section aria-labelledby="doctor-specialties-title">
          <h2
            id="doctor-specialties-title"
            className="font-display text-xl font-bold text-text"
          >
            Специальности
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {specialties.map((specialty) => (
              <li
                key={specialty}
                className="rounded-pill bg-section px-3 py-1.5 text-sm font-semibold text-text"
              >
                {specialty}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section
        aria-labelledby="doctor-rating-title"
        className="rounded-lg bg-section p-4"
      >
        <h2
          id="doctor-rating-title"
          className="font-display text-lg font-bold text-sectionHeader"
        >
          Оценка и отзывы
        </h2>
        <div className="mt-2">
          <DoctorRating doctor={doctor} />
        </div>
        {doctor.reviews.length > 0 ? (
          <ul className="mt-4 divide-y divide-divider">
            {doctor.reviews.map((review) => (
              <li
                key={review.source_name + ":" + review.source_page_url}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div>
                  <h3 className="text-sm font-semibold text-text">
                    {review.source_name}
                  </h3>
                  <p className="mt-1 text-sm text-subtle">
                    {review.rating_avg === null
                      ? "Оценка не указана"
                      : "Оценка " + review.rating_avg.toFixed(1)}{" "}
                    · {formatReviewCount(review.reviews_count)}
                  </p>
                </div>
                <ExternalSourceLink href={review.source_page_url}>
                  Перейти к источнику
                </ExternalSourceLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-subtle">
            Ссылки на отдельные источники отзывов пока не указаны.
          </p>
        )}
      </section>

      <section aria-labelledby="doctor-clinics-title" className="space-y-3">
        <div>
          <h2
            id="doctor-clinics-title"
            className="font-display text-xl font-bold text-text"
          >
            Где принимает
          </h2>
          <p className="mt-1 text-sm text-subtle">
            Проверьте адрес и возможность записи перед посещением.
          </p>
        </div>
        {doctor.clinics.length > 0 ? (
          doctor.clinics.map((clinic) => (
            <DoctorClinicCard key={clinic.id} clinic={clinic} />
          ))
        ) : (
          <p className="rounded-lg border border-divider bg-surface p-4 text-sm text-subtle">
            Места приёма пока не указаны.
          </p>
        )}
      </section>

      {currentPromotions.length > 0 ? (
        <section
          aria-labelledby="doctor-promotions-title"
          className="space-y-3"
        >
          <h2
            id="doctor-promotions-title"
            className="font-display text-xl font-bold text-text"
          >
            Акции в клиниках врача
          </h2>
          <ul className="space-y-2">
            {currentPromotions.map((promotion) => (
              <li
                key={promotion.id}
                className="rounded-lg border border-divider bg-surface p-4"
              >
                <p className="font-semibold text-text">{promotion.title}</p>
                <p className="mt-1 text-sm text-subtle">
                  {promotion.clinic.name}
                </p>
                <div className="mt-3">
                  <ExternalSourceLink href={promotion.source_url}>
                    Источник акции
                  </ExternalSourceLink>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="text-sm leading-6 text-subtle">
        Профиль носит справочный характер и не заменяет консультацию врача.
        Откройте общий каталог:{" "}
        <Link
          className="font-semibold text-link underline underline-offset-4"
          href="/list/"
        >
          поиск врачей
        </Link>
        .
      </p>
    </PublicProfilePage>
  );
}
