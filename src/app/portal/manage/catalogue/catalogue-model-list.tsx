"use client";

import {
  ChevronRightIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { ModelPhoto } from "@/components/model-photo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import type { ModelFilters, ModelListItem } from "@/lib/catalogue/catalogue";
import { categoryLabels } from "@/lib/catalogue/costume-labels";
import { refusalMessage } from "@/lib/catalogue/messages";
import { itemHref, listHref } from "@/lib/core/list-url";
import { ListMore, useListPages } from "../../list-pages";
import { loadModelsPage } from "../../list-pages.actions";
import { restoreModel } from "./actions";
import { runAction } from "./run-action";

const base = "/portal/manage/catalogue";

function queryOf(filters: ModelFilters) {
  return {
    q: filters.search || undefined,
    category: filters.category ?? undefined,
    state: filters.state !== "active" ? filters.state : undefined,
  };
}

type ModelPage = {
  items: ModelListItem[];
  nextCursor: string | null;
  pages: number;
};

// The admin catalogue, one list with the status filter in the address
// (docs/DECISIONS.md, 050). An archived row stays in the same list and page
// count, marked and restorable from its menu.
export function CatalogueModels({
  page,
  filters,
  activeFilters,
}: {
  page: ModelPage;
  filters: ModelFilters;
  activeFilters: boolean;
}) {
  const query = queryOf(filters);
  const href = (pageNumber: number) => listHref(base, query, pageNumber);
  const list = useListPages<ModelListItem>({
    initialItems: page.items,
    initialNextCursor: page.nextCursor,
    loadedPages: page.pages,
    loadPage: (cursor) => loadModelsPage({ cursor, filters }),
    pageHref: href,
    storageKey: `models:${JSON.stringify(query)}`,
    failedMessage: "La suite du catalogue n’a pas pu se charger.",
  });

  return (
    <div className="grid gap-3">
      {list.items.length === 0 ? (
        <EmptyState active={activeFilters} />
      ) : (
        <>
          <p className="px-1 text-sm text-muted-foreground" aria-live="polite">
            {list.items.length} costume{list.items.length > 1 ? "s" : ""}
            {list.nextCursor === null ? "" : " affichés"}
          </p>
          <ul className="grid gap-0 overflow-hidden rounded-2xl border border-border bg-card sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:border-0 sm:bg-transparent lg:grid-cols-3 xl:grid-cols-4">
            {list.items.map((model) => (
              <ModelRow key={model.id} model={model} from={href(list.pages)} />
            ))}
          </ul>
        </>
      )}
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </div>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <div className="grid gap-2 rounded-2xl border border-border bg-card p-6 text-center">
      <p className="font-medium">
        {active
          ? "Aucun costume ne correspond à cette recherche."
          : "Aucun costume pour l’instant."}
      </p>
      {active ? (
        <p>
          <Link
            href={base}
            className="inline-flex h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
          >
            {/* Not « Tout effacer »: the filters above already carry that
                link, and two controls with one name break strict mode (L52). */}
            Effacer les filtres
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function stockPercent(available: number, total: number) {
  if (total <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((available / total) * 100)));
}

function ModelRow({ model, from }: { model: ModelListItem; from: string }) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  // A second tap can land before the disabled item re-renders: the ref refuses
  // the duplicate call, which would answer already-active after the success.
  const restoring = useRef(false);

  function restore() {
    if (restoring.current) {
      return;
    }
    restoring.current = true;
    setPending(true);
    void runAction(
      () => restoreModel({ costumeModelId: model.id }),
      (result) => {
        restoring.current = false;
        setPending(false);
        if (result.status === "restored") {
          toast.add({ title: "Costume restauré.", type: "success" });
        } else if (result.status !== "archived") {
          toast.add({ title: refusalMessage(result.status), type: "error" });
        }
      },
      (message) => {
        restoring.current = false;
        setPending(false);
        toast.add({ title: message, type: "error" });
      },
    );
  }

  const percent = stockPercent(model.availableQty, model.totalQty);

  return (
    <li className="relative border-b border-muted last:border-b-0 sm:overflow-hidden sm:rounded-2xl sm:border sm:border-border sm:bg-card">
      <Link
        href={itemHref(base, model.id, from)}
        className="flex items-center gap-3 p-3 pr-14 hover:bg-muted sm:flex-col sm:items-stretch sm:gap-0 sm:p-0 sm:hover:bg-card"
      >
        <span className="relative shrink-0 sm:block sm:h-28 sm:w-full">
          <ModelPhoto
            photoKey={model.photoKey}
            className="size-12 rounded-xl sm:h-28 sm:w-full sm:rounded-none"
          />
          {model.photoKey === null ? (
            <span className="sr-only">Sans photo</span>
          ) : null}
        </span>
        <span className="grid min-w-0 flex-1 gap-1.5 sm:gap-2.5 sm:p-3.5 sm:pt-3">
          <span className="grid gap-0.5">
            <span className="font-semibold break-words sm:font-heading sm:text-base">
              {model.name}
            </span>
            <span className="text-xs text-muted-foreground sm:text-[13px]">
              {categoryLabels[model.category]} ·{" "}
              {variantCountLabel(model.variantCount)}
            </span>
          </span>
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
            >
              <span
                className="block h-full rounded-full bg-brand"
                style={{ width: `${percent}%` }}
              />
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground sm:text-xs">
              {model.availableQty} / {model.totalQty}
              <span className="hidden sm:inline"> libres</span>
            </span>
          </span>
          {model.archived ? (
            <span className="text-xs text-muted-foreground">Archivé</span>
          ) : null}
        </span>
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground sm:hidden"
        />
      </Link>
      {model.archived ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={!hydrated || pending}
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                className="absolute top-1/2 right-2 size-11 -translate-y-1/2 shrink-0 sm:top-2 sm:right-2 sm:translate-y-0 sm:bg-card/90"
              />
            }
          >
            <MoreHorizontalIcon aria-hidden="true" />
            <span className="sr-only">{`Actions pour le costume ${model.name}`}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem
              className="h-11"
              disabled={pending}
              onClick={restore}
            >
              <RotateCcwIcon aria-hidden="true" />
              Restaurer
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  );
}

function variantCountLabel(count: number) {
  return `${count} taille${count > 1 ? "s" : ""}`;
}
