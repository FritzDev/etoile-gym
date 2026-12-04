"use client";

import Link from "next/link";
import type { ModelFilters, ModelSummary } from "@/lib/catalogue/catalogue";
import type { CatalogueListItem } from "@/lib/catalogue/catalogue-browse";
import { categoryLabels } from "@/lib/catalogue/costume-labels";
import { itemHref, pageInSearch, siblingListHref } from "@/lib/core/list-url";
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

// The archived section's page count as the address holds it now: the sibling
// may have loaded another page since the server render. On the server the
// rendered value is the one the address holds.
function siblingPage(param: string, fallback: number) {
  return typeof window === "undefined"
    ? fallback
    : pageInSearch(window.location.search, param, fallback);
}

export function ActiveModelList({
  initialItems,
  initialNextCursor,
  loadedPages,
  archivedPages,
  filters,
}: {
  initialItems: CatalogueListItem[];
  initialNextCursor: string | null;
  loadedPages: number;
  archivedPages: number;
  filters: ModelFilters;
}) {
  const query = queryOf(filters);
  const href = (page: number) =>
    siblingListHref(
      base,
      query,
      page,
      "p",
      "pa",
      siblingPage("pa", archivedPages),
    );
  const list = useListPages<CatalogueListItem>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) => loadModelsPage({ cursor, filters }),
    pageHref: href,
    storageKey: `models:${JSON.stringify(query)}`,
    failedMessage: "La suite du catalogue n’a pas pu se charger.",
  });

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
            archived={false}
          />
        ))}
      </ul>
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </>
  );
}

export function ArchivedModelList({
  initialItems,
  initialNextCursor,
  loadedPages,
  activePages,
  filters,
}: {
  initialItems: ModelSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  activePages: number;
  filters: ModelFilters;
}) {
  const query = queryOf(filters);
  const href = (page: number) =>
    siblingListHref(
      base,
      query,
      page,
      "pa",
      "p",
      siblingPage("p", activePages),
    );
  const list = useListPages<ModelSummary>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) => loadArchivedModelsPage({ cursor, filters }),
    pageHref: href,
    storageKey: `archived-models:${JSON.stringify(query)}`,
    failedMessage: "La suite des costumes archivés n’a pas pu se charger.",
  });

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
            archived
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
  model: { id: string; name: string; category: ModelSummary["category"] };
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
