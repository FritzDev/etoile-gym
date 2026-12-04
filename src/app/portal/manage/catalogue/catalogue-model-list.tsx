"use client";

import Link from "next/link";
import { type ReactNode, type RefObject, useRef } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { ModelFilters, ModelSummary } from "@/lib/catalogue/catalogue";
import type { CatalogueListItem } from "@/lib/catalogue/catalogue-browse";
import { categoryLabels } from "@/lib/catalogue/costume-labels";
import { itemHref, siblingListHref } from "@/lib/core/list-url";
import { ListMore, useListPages } from "../../list-pages";
import {
  loadArchivedModelsPage,
  loadModelsPage,
} from "../../list-pages.actions";

const base = "/portal/manage/catalogue";

function queryOf(filters: ModelFilters) {
  return {
    q: filters.search || undefined,
    category: filters.category ?? undefined,
  };
}

type ModelPage<T> = {
  items: T[];
  nextCursor: string | null;
  pages: number;
};

// The two sections share one component, so each one re-renders when the other
// loads a page: a row's back link always carries both page counts, whichever
// section was expanded last.
export function CatalogueModelLists({
  active,
  archived,
  filters,
  activeFilters,
}: {
  active: ModelPage<CatalogueListItem>;
  archived: ModelPage<ModelSummary>;
  filters: ModelFilters;
  activeFilters: boolean;
}) {
  const query = queryOf(filters);
  // What the loader callbacks see: they run after the render that updated it.
  const counts = useRef({ active: active.pages, archived: archived.pages });
  const activeList = useListPages<CatalogueListItem>({
    initialItems: active.items,
    initialNextCursor: active.nextCursor,
    loadedPages: active.pages,
    loadPage: (cursor) => loadModelsPage({ cursor, filters }),
    pageHref: (page) =>
      siblingListHref(base, query, page, "p", "pa", counts.current.archived),
    storageKey: `models:${JSON.stringify(query)}`,
    failedMessage: "La suite du catalogue n’a pas pu se charger.",
  });
  const archivedList = useListPages<ModelSummary>({
    initialItems: archived.items,
    initialNextCursor: archived.nextCursor,
    loadedPages: archived.pages,
    loadPage: (cursor) => loadArchivedModelsPage({ cursor, filters }),
    pageHref: (page) =>
      siblingListHref(base, query, page, "pa", "p", counts.current.active),
    storageKey: `archived-models:${JSON.stringify(query)}`,
    failedMessage: "La suite des costumes archivés n’a pas pu se charger.",
  });
  counts.current = { active: activeList.pages, archived: archivedList.pages };

  const activeHref = (page: number) =>
    siblingListHref(base, query, page, "p", "pa", archivedList.pages);
  const archivedHref = (page: number) =>
    siblingListHref(base, query, page, "pa", "p", activeList.pages);

  return (
    <>
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold text-primary">
            Costumes actifs
          </h2>
        </CardHeader>
        <CardContent className="grid gap-3">
          <ModelRows
            list={activeList}
            href={activeHref}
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

      {archived.items.length > 0 ? (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold text-primary">
              Costumes archivés
            </h2>
          </CardHeader>
          <CardContent className="grid gap-3">
            <ModelRows list={archivedList} href={archivedHref} archived />
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

type ModelRowItem = {
  id: string;
  name: string;
  category: ModelSummary["category"];
};

function ModelRows<T extends ModelRowItem>({
  list,
  href,
  archived = false,
  empty = null,
}: {
  list: {
    items: T[];
    pages: number;
    nextCursor: string | null;
    loading: boolean;
    failed: boolean;
    loadMore: () => void;
    sentinel: RefObject<HTMLDivElement | null>;
  };
  href: (page: number) => string;
  archived?: boolean;
  empty?: ReactNode;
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
          <ModelRow
            key={model.id}
            model={model}
            from={href(list.pages)}
            archived={archived}
          />
        ))}
      </ul>
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </>
  );
}

function ModelRow({
  model,
  from,
  archived,
}: {
  model: ModelRowItem;
  from: string;
  archived: boolean;
}) {
  return (
    <li>
      <Link
        href={itemHref(base, model.id, from)}
        className="grid gap-1 rounded-lg border p-3 hover:bg-muted"
      >
        <span className="font-medium break-words">{model.name}</span>
        <span className="text-muted-foreground">
          {categoryLabels[model.category]}
          {archived ? " · Archivé" : null}
        </span>
      </Link>
    </li>
  );
}
