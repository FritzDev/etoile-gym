"use client";

import { MoreHorizontalIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { ModelPhoto } from "@/components/model-photo";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import type { ModelFilters, ModelSummary } from "@/lib/catalogue/catalogue";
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
  items: ModelSummary[];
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
  const list = useListPages<ModelSummary>({
    initialItems: page.items,
    initialNextCursor: page.nextCursor,
    loadedPages: page.pages,
    loadPage: (cursor) => loadModelsPage({ cursor, filters }),
    pageHref: href,
    storageKey: `models:${JSON.stringify(query)}`,
    failedMessage: "La suite du catalogue n’a pas pu se charger.",
  });

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold text-primary">
          Costumes
        </h2>
      </CardHeader>
      <CardContent className="grid gap-3">
        <ModelRows
          list={list}
          href={href}
          empty={
            <p className="text-muted-foreground">
              {activeFilters
                ? "Aucun costume ne correspond à cette recherche."
                : "Aucun costume pour l’instant."}
            </p>
          }
        />
      </CardContent>
    </Card>
  );
}

function ModelRows({
  list,
  href,
  empty,
}: {
  list: {
    items: ModelSummary[];
    pages: number;
    nextCursor: string | null;
    loading: boolean;
    failed: boolean;
    loadMore: () => void;
    sentinel: RefObject<HTMLDivElement | null>;
  };
  href: (page: number) => string;
  empty: ReactNode;
}) {
  if (list.items.length === 0) {
    return empty;
  }

  return (
    <>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} costume{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichés"}
      </p>
      <ul className="grid gap-2">
        {list.items.map((model) => (
          <ModelRow key={model.id} model={model} from={href(list.pages)} />
        ))}
      </ul>
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </>
  );
}

function ModelRow({ model, from }: { model: ModelSummary; from: string }) {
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

  return (
    <li className="flex items-center gap-2 rounded-lg border p-3">
      <Link
        href={itemHref(base, model.id, from)}
        className="flex min-w-0 flex-1 items-center gap-3 hover:bg-muted"
      >
        <ModelPhoto photoKey={model.photoKey} className="size-14 shrink-0" />
        <span className="grid min-w-0 gap-1">
          <span className="font-medium break-words">{model.name}</span>
          <span className="text-muted-foreground">
            {categoryLabels[model.category]}
          </span>
          {model.archived ? (
            <StatusBadge tone="neutral">Archivé</StatusBadge>
          ) : null}
        </span>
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
                className="size-11 shrink-0"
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
