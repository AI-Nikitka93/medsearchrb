"use client";

import { type ReactNode } from "react";

import { PrimaryButton } from "@/components/ui/button";
import { formatCount } from "@/lib/use-catalog-state";

export function ArrowLeftIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5 stroke-current"
      fill="none"
      strokeWidth="1.8"
    >
      <path d="M11.75 4.5 6.25 10l5.5 5.5" />
      <path d="M6.75 10h7" />
    </svg>
  );
}

export function ArrowRightIcon() {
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

export function SparkIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5 stroke-current"
      fill="none"
      strokeWidth="1.8"
    >
      <path d="m10 2 1.9 4.6L16.5 8l-4.6 1.9L10 14.5l-1.9-4.6L3.5 8l4.6-1.4L10 2Z" />
    </svg>
  );
}

export function TicketIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5 stroke-current"
      fill="none"
      strokeWidth="1.8"
    >
      <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h9A1.5 1.5 0 0 1 16 6.5v2A1.5 1.5 0 0 0 16 11.5v2a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 13.5v-2A1.5 1.5 0 0 0 4 8.5v-2Z" />
      <path d="M10 5.5v9" strokeDasharray="2 2" />
    </svg>
  );
}

export function SearchFocusIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5 stroke-current"
      fill="none"
      strokeWidth="1.8"
    >
      <circle cx="9" cy="9" r="5.25" />
      <path d="M13.5 13.5 17 17" />
      <path d="M9 6.5v5" />
      <path d="M6.5 9H11.5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5 stroke-current"
      fill="none"
      strokeWidth="1.8"
    >
      <path d="m5 5 10 10" />
      <path d="M15 5 5 15" />
    </svg>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <section className="rounded-lg bg-surface p-4 text-center shadow-card" aria-live="polite">
      <div className="text-base font-bold text-text">{title}</div>
      <div className="mt-2 text-sm leading-6 text-subtle">{description}</div>
      {actionLabel && onAction ? (
        <div className="mt-4">
          <PrimaryButton onClick={onAction}>{actionLabel}</PrimaryButton>
        </div>
      ) : null}
    </section>
  );
}

export function LoadingState({ label }: { label: string }) {
  return (
    <section className="rounded-lg bg-surface p-4 shadow-card" aria-live="polite" aria-busy="true">
      <div className="text-sm font-semibold text-text">{label}</div>
      <div className="mt-3 space-y-2">
        <div className="h-4 rounded-pill bg-section" />
        <div className="h-4 w-5/6 rounded-pill bg-section" />
        <div className="h-4 w-4/6 rounded-pill bg-section" />
      </div>
    </section>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <section className="rounded-lg bg-surface p-4 shadow-card" aria-live="assertive">
      <div className="text-base font-bold text-text">{title}</div>
      <div className="mt-2 text-sm leading-6 text-subtle">{message}</div>
      <div className="mt-4">
        <PrimaryButton onClick={onRetry}>Повторить</PrimaryButton>
      </div>
    </section>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  actionLabel,
  onAction,
}: {
  eyebrow?: string;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        {eyebrow ? (
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-link">
            {eyebrow}
          </div>
        ) : null}
        <h2 className="mt-1 font-display text-lg font-bold text-sectionHeader">
          {title}
        </h2>
      </div>
      {actionLabel && onAction ? (
        <button
          type="button"
          className="text-xs font-semibold uppercase tracking-[0.16em] text-link"
          onClick={onAction}
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function QuickActionCard({
  title,
  subtitle,
  badge,
  icon,
  onClick,
}: {
  title: string;
  subtitle: string;
  badge?: string;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="surface-card w-full rounded-lg px-3 py-3 text-left transition-transform duration-fast ease-standard hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link active:scale-[0.99]"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-section text-link shadow-soft">
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="truncate font-display text-[17px] font-bold text-text">
              {title}
            </div>
            {badge ? (
              <div className="shrink-0 rounded-pill bg-section px-2 py-1 text-[11px] font-semibold text-subtle">
                {badge}
              </div>
            ) : null}
          </div>
          <div className="mt-1 text-[13px] leading-5 text-subtle">{subtitle}</div>
        </div>
      </div>
    </button>
  );
}

export function FilterChip({
  label,
  active = false,
  onClick,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
}) {
  const className = active
    ? "bg-action text-actionText shadow-soft"
    : "bg-section text-text shadow-soft";

  if (!onClick) {
    return (
      <span
        className={`inline-flex items-center rounded-pill px-3 py-2 text-sm font-medium ${className}`}
      >
        {label}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center rounded-pill px-3 py-2 text-sm font-medium transition-transform duration-fast ease-standard hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link active:scale-[0.99] ${className}`}
    >
      {label}
    </button>
  );
}

export function SearchGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-link">
        {title}
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

export function SearchResultButton({
  title,
  subtitle,
  badge,
  onClick,
}: {
  title: string;
  subtitle: string;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="surface-card flex w-full items-start justify-between gap-3 rounded-lg px-3 py-3 text-left transition-transform duration-fast ease-standard hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link active:scale-[0.99]"
    >
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-text">{title}</div>
        <div className="mt-1 text-sm leading-5 text-subtle">{subtitle}</div>
      </div>
      {badge ? (
        <div className="shrink-0 rounded-pill bg-section px-2 py-1 text-[11px] font-semibold text-subtle shadow-soft">
          {badge}
        </div>
      ) : (
        <ArrowRightIcon />
      )}
    </button>
  );
}

export function SpecialtySheet({
  open,
  selectedFilter,
  specialtySearch,
  onSearchChange,
  specialties,
  onClose,
  onSelect,
}: {
  open: boolean;
  selectedFilter: string;
  specialtySearch: string;
  onSearchChange: (value: string) => void;
  specialties: Array<{
    slug: string;
    name: string;
    count: number;
  }>;
  onClose: () => void;
  onSelect: (filter: string) => void;
}) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-overlay">
      <button
        aria-label="Закрыть выбор специальности"
        className="absolute inset-0 bg-[color:color-mix(in_srgb,var(--tg-theme-text-color)_14%,transparent)]"
        type="button"
        onClick={onClose}
      />
      <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-[420px] flex-col rounded-t-lg bg-surface p-3 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-link">
              Специальности
            </div>
            <div className="mt-1 text-sm text-subtle">
              Выберите направление и сразу перейдите к списку врачей
            </div>
          </div>
          <PrimaryButton
            aria-label="Закрыть"
            className="px-2"
            style="ghost"
            onClick={onClose}
          >
            <CloseIcon />
          </PrimaryButton>
        </div>

        <div className="mt-3 rounded-lg bg-section p-2 shadow-soft">
          <input
            aria-label="Поиск специальности"
            className="w-full bg-transparent text-sm text-text outline-none placeholder:text-hint"
            placeholder="Найти специальность"
            value={specialtySearch}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>

        <div className="mt-3 max-h-[56dvh] space-y-2 overflow-y-auto pb-2">
          <button
            type="button"
            onClick={() => onSelect("Все")}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-3 text-left transition-transform duration-fast ease-standard hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link active:scale-[0.99] ${
              selectedFilter === "Все"
                ? "bg-action text-actionText shadow-soft"
                : "bg-section text-text shadow-soft"
            }`}
          >
            <span className="font-semibold">Все врачи</span>
            <span className="text-sm opacity-80">Каталог</span>
          </button>

          {specialties.map((specialty) => {
            const isActive = selectedFilter === specialty.name;

            return (
              <button
                key={specialty.slug}
                type="button"
                onClick={() => onSelect(specialty.name)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-3 text-left transition-transform duration-fast ease-standard hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link active:scale-[0.99] ${
                  isActive
                    ? "bg-action text-actionText shadow-soft"
                    : "bg-section text-text shadow-soft"
                }`}
              >
                <span className="font-semibold">{specialty.name}</span>
                <span className="text-sm opacity-80">
                  {specialty.count > 0 ? `${formatCount(specialty.count)} врачей` : "Каталог"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
