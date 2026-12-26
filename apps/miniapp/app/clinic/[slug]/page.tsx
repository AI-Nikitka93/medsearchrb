import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  ClinicDoctorLink,
  ExternalSourceLink,
  formatDoctorCount,
  PublicProfilePage,
  plainText,
  safePublicUrl,
} from "@/components/public-profile-page";
import {
  findPublicClinic,
  getPublicCatalogSnapshot,
  getPublicClinics,
} from "@/lib/public-catalog";
import { absoluteSiteUrl } from "@/lib/site-config";

export const dynamicParams = false;

type ClinicPageProps = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return getPublicClinics().map((clinic) => ({ slug: clinic.slug }));
}

export async function generateMetadata({
  params,
}: ClinicPageProps): Promise<Metadata> {
  const { slug } = await params;
  const clinic = findPublicClinic(slug);
  if (!clinic) {
    return {};
  }

  const canonical = absoluteSiteUrl(
    "clinic/" + encodeURIComponent(slug) + "/",
  ).toString();
  const description = plainText(
    [clinic.address, formatDoctorCount(clinic.doctors.length) + " в каталоге."]
      .filter(Boolean)
      .join(" "),
  );

  return {
    title: clinic.name + " — врачи и контакты",
    description:
      description ||
      "Адрес, врачи и ссылки на источники клиники " + clinic.name + ".",
    alternates: { canonical },
    openGraph: {
      type: "website",
      url: canonical,
      title: clinic.name,
      description,
    },
  };
}

export default async function ClinicPage({ params }: ClinicPageProps) {
  const { slug } = await params;
  const clinic = findPublicClinic(slug);
  if (!clinic) {
    notFound();
  }

  const snapshot = getPublicCatalogSnapshot();
  const siteHref = safePublicUrl(clinic.site_url);

  return (
    <PublicProfilePage
      eyebrow="Клиника · Минск"
      title={clinic.name}
      summary={clinic.address ?? "Адрес уточняется"}
      generatedAt={snapshot.generated_at}
    >
      <section
        aria-labelledby="clinic-contact-title"
        className="rounded-lg bg-section p-4"
      >
        <h2
          id="clinic-contact-title"
          className="font-display text-xl font-bold text-sectionHeader"
        >
          Контакты и запись
        </h2>
        <p className="mt-2 text-sm leading-6 text-subtle">
          Перед визитом уточните расписание и условия приёма на сайте клиники или
          у источника записи.
        </p>
        <div className="mt-4">
          {siteHref ? (
            <ExternalSourceLink href={siteHref}>
              Сайт или карточка клиники
            </ExternalSourceLink>
          ) : (
            <p className="text-sm text-subtle">Сайт клиники не указан.</p>
          )}
          <p className="mt-3 text-xs leading-5 text-subtle">
            Ссылки на запись указаны в карточках конкретных врачей.
          </p>
        </div>
      </section>

      <section aria-labelledby="clinic-doctors-title" className="space-y-3">
        <div>
          <h2
            id="clinic-doctors-title"
            className="font-display text-xl font-bold text-text"
          >
            Врачи клиники
          </h2>
          <p className="mt-1 text-sm text-subtle">
            {formatDoctorCount(clinic.doctors.length)} в каталоге
          </p>
        </div>
        {clinic.doctors.length > 0 ? (
          <ul className="space-y-2">
            {clinic.doctors.map((doctor) => (
              <ClinicDoctorLink key={doctor.id} doctor={doctor} />
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-divider bg-surface p-4 text-sm text-subtle">
            Врачи клиники пока не указаны в каталоге.
          </p>
        )}
      </section>
    </PublicProfilePage>
  );
}
