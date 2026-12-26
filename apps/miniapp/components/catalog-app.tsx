"use client";

import { DetailScreen } from "@/components/detail-screen";
import { HomeScreen } from "@/components/home-screen";
import { ListScreen } from "@/components/list-screen";
import { ClinicScreen } from "@/components/clinic-screen";
import { SpecialtySheet } from "@/components/catalog-screen-primitives";
import { useCatalogState, type Screen } from "@/lib/use-catalog-state";

type CatalogAppProps = {
  initialScreen?: Screen;
};

export function CatalogApp({ initialScreen = "home" }: CatalogAppProps) {
  const state = useCatalogState(initialScreen);

  return (
    <>
      <main className="mx-auto flex min-h-dvh w-full max-w-[720px] flex-col bg-page page-shell">
        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col gap-2">
          {state.screen === "home" ? <HomeScreen state={state} /> : null}
          {state.screen === "list" ? <ListScreen state={state} /> : null}
          {state.screen === "detail" ? <DetailScreen state={state} /> : null}
          {state.screen === "clinic" ? <ClinicScreen state={state} /> : null}
        </div>
      </main>

      <SpecialtySheet
        open={state.specialtySheetOpen}
        selectedFilter={state.selectedFilter}
        specialtySearch={state.specialtySearch}
        onSearchChange={state.setSpecialtySearch}
        specialties={state.visibleSheetSpecialties}
        onClose={() => {
          state.setSpecialtySheetOpen(false);
          state.setSpecialtySearch("");
        }}
        onSelect={state.applySpecialtyFilter}
      />

      {state.externalLinkToast ? (
        <div
          className="fixed inset-x-2 bottom-3 z-toast mx-auto max-w-[420px] rounded-lg border border-divider bg-surface p-3 text-sm shadow-card"
          role="status"
          aria-live={state.externalLinkToast.status === "blocked" ? "assertive" : "polite"}
        >
          {state.externalLinkToast.status === "pending" ? (
            <div className="font-medium text-text">
              Переходим к источнику {state.externalLinkToast.sourceName}...
            </div>
          ) : (
            <div className="space-y-2">
              <div className="font-semibold text-text">
                Браузер заблокировал переход.
              </div>
              <a
                className="inline-flex min-h-9 items-center rounded-md bg-action px-3 py-2 text-xs font-semibold text-actionText shadow-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
                href={state.externalLinkToast.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Нажмите сюда, чтобы открыть ссылку вручную ↗
              </a>
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}
