import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicClinic, PublicDoctor } from "@/lib/public-catalog";

type ProfilePageProps = {
  eyebrow: string;
  title: string;
  summary?: string | null;
  generatedAt: string;
  children: ReactNode;
};

export function PublicProfilePage({
  eyebrow,
  title,
  summary,
  generatedAt,
  children,
}: ProfilePageProps) {
  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-12 pt-5 sm:px-6 sm:pt-8">
      <header className="flex items-center justify-between gap-4 border-b border-divider pb-4">
        <Link
          href="/"
          className="font-display text-lg font-bold text-text focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-link"
        >
          Medsearch
        </Link>
        <Link
          href="/list/"
          className="text-sm font-semibold text-link underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-link"
        >
          Найти врача
        </Link>
      </header>

      <article className="pt-6 sm:pt-8">
        <div className="text-sm font-semibold text-link">{eyebrow}</div>
        <h1 className="mt-2 font-display text-3xl font-bold leading-tight text-text sm:text-4xl">
          {title}
        </h1>
        {summary ? (
          <p className="mt-3 max-w-2xl text-base leading-7 text-subtle">
            {summary}
          </p>
        ) : null}
        <div className="mt-3 text-xs leading-5 text-subtle">
          <SnapshotUpdated generatedAt={generatedAt} />
        </div>

        <div className="mt-7 space-y-7">{children}</div>
      </article>

      <footer className="mt-10 border-t border-divider pt-4 text-xs leading-5 text-subtle">
        Информация собрана из открытых источников. Уточняйте адрес, расписание,
        доступность записи и актуальность сведений на сайте клиники или источника.
      </footer>
    </main>
  );
}

export function SnapshotUpdated({ generatedAt }: { generatedAt: string }) {
  const timestamp = Date.parse(generatedAt);
  if (!Number.isFinite(timestamp)) {
    return <>Дата формирования снимка неизвестна.</>;
  }

  return (
    <>
      Снимок каталога сформирован{" "}
      <time dateTime={new Date(timestamp).toISOString()}>
        {new Intl.DateTimeFormat("ru-BY", {
          dateStyle: "long",
          timeZone: "Europe/Minsk",
        }).format(timestamp)}
      </time>
    </>
  );
}

export function DoctorDataSources({ doctor }: { doctor: PublicDoctor }) {
  const sources = doctor.sources ?? [];

  return (
    <section aria-labelledby="doctor-sources-title" className="space-y-3">
      <div>
        <h2
          id="doctor-sources-title"
          className="font-display text-xl font-bold text-text"
        >
          Источники сведений
        </h2>
        <p className="mt-1 text-sm text-subtle">
          Дата показывает, когда страница источника последний раз попадала в сбор.
          Это не гарантирует актуальность расписания или записи.
        </p>
      </div>
      {sources.length > 0 ? (
        <ul className="divide-y divide-divider rounded-lg border border-divider bg-surface px-4">
          {sources.map((source) => {
            const timestamp = source.last_seen_at
              ? Date.parse(source.last_seen_at)
              : Number.NaN;

            return (
              <li
                key={source.source_name + ":" + source.source_url}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-4 last:pb-4"
              >
                <div>
                  <h3 className="text-sm font-semibold text-text">
                    {source.source_name}
                  </h3>
                  <p className="mt-1 text-xs text-subtle">
                    {Number.isFinite(timestamp) ? (
                      <>
                        Последний сбор{" "}
                        <time dateTime={new Date(timestamp).toISOString()}>
                          {new Intl.DateTimeFormat("ru-BY", {
                            dateStyle: "long",
                            timeZone: "Europe/Minsk",
                          }).format(timestamp)}
                        </time>
                      </>
                    ) : (
                      "Дата сбора неизвестна"
                    )}
                  </p>
                </div>
                <ExternalSourceLink href={source.source_url}>
                  Открыть источник
                </ExternalSourceLink>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border border-divider bg-surface p-4 text-sm text-subtle">
          Ссылки на источники сведений пока не указаны.
        </p>
      )}
    </section>
  );
}

export function safePublicUrl(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export function ExternalSourceLink({
  href,
  children,
}: {
  href: string | null | undefined;
  children: ReactNode;
}) {
  const safeHref = safePublicUrl(href);
  if (!safeHref) {
    return null;
  }

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer nofollow"
      referrerPolicy="no-referrer"
      className="inline-flex min-h-10 items-center rounded-md border border-divider bg-surface px-3 py-2 text-sm font-semibold text-link underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
    >
      {children}
      <span aria-hidden="true" className="ml-1">
        ↗
      </span>
    </a>
  );
}

function ReviewCount({ count }: { count: number }) {
  const number = Math.abs(count) % 100;
  const lastDigit = number % 10;
  const word =
    number > 10 && number < 20
      ? "отзывов"
      : lastDigit === 1
        ? "отзыв"
        : lastDigit >= 2 && lastDigit <= 4
          ? "отзыва"
          : "отзывов";

  return (
    <>
      {count} {word}
    </>
  );
}

export function DoctorRating({ doctor }: { doctor: PublicDoctor }) {
  if (doctor.rating_avg === null || doctor.reviews_count <= 0) {
    return <span className="text-sm text-subtle">Оценка не указана</span>;
  }

  return (
    <p className="text-sm font-semibold text-text">
      Рейтинг в каталоге: {doctor.rating_avg.toFixed(1)} ·{" "}
      <ReviewCount count={doctor.reviews_count} />
    </p>
  );
}

function uniqueLinks(
  entries: Array<{ label: string; url: string | null | undefined }>,
) {
  const seen = new Set<string>();
  const links: Array<{ label: string; url: string }> = [];

  for (const entry of entries) {
    const safeUrl = safePublicUrl(entry.url);
    if (!safeUrl || seen.has(safeUrl)) {
      continue;
    }
    seen.add(safeUrl);
    links.push({ label: entry.label, url: safeUrl });
  }

  return links;
}

export function ClinicSourceLinks({
  clinic,
}: {
  clinic: PublicClinic | PublicDoctor["clinics"][number];
}) {
  const links = uniqueLinks([
    { label: "Онлайн-запись", url: clinic.official_booking_url },
    { label: "Запись у источника", url: clinic.aggregator_booking_url },
    { label: "Ссылка на запись", url: clinic.booking_url },
    { label: "Профиль врача", url: clinic.official_profile_url },
    { label: "Профиль на источнике", url: clinic.aggregator_profile_url },
    { label: "Страница клиники", url: clinic.profile_url },
    { label: "Сайт или карточка клиники", url: clinic.site_url },
  ]);

  if (links.length === 0) {
    return (
      <p className="mt-3 text-sm text-subtle">
        Ссылки на запись или сайт пока не указаны.
      </p>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {links.map((link) => (
        <ExternalSourceLink key={link.url} href={link.url}>
          {link.label}
        </ExternalSourceLink>
      ))}
    </div>
  );
}

export function DoctorClinicCard({
  clinic,
}: {
  clinic: PublicDoctor["clinics"][number];
}) {
  return (
    <section className="rounded-lg border border-divider bg-surface p-4 shadow-soft">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {clinic.slug ? (
            <Link
              href={"/clinic/" + encodeURIComponent(clinic.slug) + "/"}
              className="font-display text-lg font-bold text-link underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
            >
              {clinic.name}
            </Link>
          ) : (
            <h3 className="font-display text-lg font-bold text-text">
              {clinic.name}
            </h3>
          )}
          <p className="mt-1 text-sm leading-6 text-subtle">
            {clinic.address ?? "Адрес уточняется"}
          </p>
        </div>
        {clinic.verified_on_clinic_site ? (
          <span className="rounded-pill bg-section px-2.5 py-1 text-xs font-semibold text-text">
            Подтверждено на сайте клиники
          </span>
        ) : null}
      </div>
      <ClinicSourceLinks clinic={clinic} />
    </section>
  );
}

export function ClinicDoctorLink({ doctor }: { doctor: PublicDoctor }) {
  const specialtyNames = Array.from(
    new Set(doctor.specialties.map((specialty) => specialty.name)),
  );

  return (
    <li className="border-b border-divider py-2 last:border-b-0">
      <Link
        href={"/doctor/" + encodeURIComponent(doctor.slug) + "/"}
        className="font-display text-base font-bold text-link underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
      >
        {doctor.full_name}
      </Link>
      {specialtyNames.length > 0 ? (
        <p className="mt-1 text-sm leading-5 text-subtle">
          {specialtyNames.join(", ")}
        </p>
      ) : null}
      <div className="mt-1">
        <DoctorRating doctor={doctor} />
      </div>
    </li>
  );
}

export function plainText(value: string | null | undefined, maxLength = 155) {
  const normalized = (value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return normalized.slice(0, maxLength - 1).trimEnd() + "…";
}

export function formatReviewCount(count: number) {
  return <ReviewCount count={count} />;
}

export function formatDoctorCount(count: number) {
  const remainder = Math.abs(count) % 100;
  const lastDigit = remainder % 10;
  const word =
    remainder > 10 && remainder < 20
      ? "врачей"
      : lastDigit === 1
        ? "врач"
        : lastDigit >= 2 && lastDigit <= 4
          ? "врача"
          : "врачей";

  return count + " " + word;
}
