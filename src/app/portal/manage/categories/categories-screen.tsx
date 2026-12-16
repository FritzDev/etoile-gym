"use client";

import {
  BanIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import type {
  CategoryFilters,
  CategorySummary,
} from "@/lib/catalogue/category-list";
import {
  categoryDeactivatedMessage,
  categoryMovedMessage,
  categoryReactivatedMessage,
  categoryRefusalMessage,
} from "@/lib/catalogue/messages";
import { itemHref, listHref } from "@/lib/core/list-url";
import { ListMore, useListPages } from "../../list-pages";
import { loadCategoriesPage } from "../../list-pages.actions";
import {
  deactivateCategory,
  moveCategory,
  reactivateCategory,
} from "./actions";
import { CategoryFiltersForm } from "./category-filters";

const base = "/portal/manage/categories";

export function CategoriesScreen({
  listKey,
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
}: {
  // A fresh read mounts a new list; the filter stays outside it so a new state
  // is read with the render that answers it.
  listKey: string;
  initialItems: CategorySummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: CategoryFilters;
}) {
  return (
    <div className="grid gap-4">
      <div className="lg:hidden">
        <CategoryFiltersForm variant="phone" filters={filters} />
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="hidden border-b border-border lg:block">
          <CategoryFiltersForm variant="desktop" filters={filters} />
        </div>
        {initialItems.length === 0 ? (
          <EmptyState state={filters.state} />
        ) : (
          <CategoriesList
            key={listKey}
            initialItems={initialItems}
            initialNextCursor={initialNextCursor}
            loadedPages={loadedPages}
            filters={filters}
          />
        )}
      </div>
    </div>
  );
}

function CategoriesList({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
}: {
  initialItems: CategorySummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: CategoryFilters;
}) {
  const query = {
    state: filters.state !== "active" ? filters.state : undefined,
  };
  const href = (page: number) => listHref(base, query, page);
  const list = useListPages<CategorySummary>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) => loadCategoriesPage({ cursor, filters }),
    pageHref: href,
    storageKey: `categories:${JSON.stringify(query)}`,
    failedMessage: "La suite des catégories n’a pas pu se charger.",
  });

  return (
    <div>
      <p className="px-4 pt-3 text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} catégorie{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>
      <ul className="divide-y divide-border">
        {list.items.map((category) => (
          <CategoryRow
            key={category.id}
            category={category}
            state={filters.state}
            from={href(list.pages)}
          />
        ))}
      </ul>
      <div className="grid gap-2 p-4">
        <ListMore list={list} nextHref={href(list.pages + 1)} />
      </div>
    </div>
  );
}

function EmptyState({ state }: { state: CategoryFilters["state"] }) {
  return (
    <div className="grid gap-2 p-6 text-center">
      <p className="font-medium">
        {state === "deactivated"
          ? "Aucune catégorie désactivée."
          : "Aucune catégorie pour l’instant."}
      </p>
      {state !== "active" ? (
        <p>
          <Link
            href={base}
            className="inline-flex min-h-11 items-center underline"
          >
            Tout effacer
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function modelCountLabel(count: number) {
  if (count === 0) {
    return "Aucun costume dans cette catégorie.";
  }
  return `${count} costume${count > 1 ? "s" : ""} dans cette catégorie.`;
}

function CategoryRow({
  category,
  state,
  from,
}: {
  category: CategorySummary;
  // The rows this list shows: the move swaps the category with its neighbour
  // among them, never with a row the filter hides.
  state: CategoryFilters["state"];
  from: string;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);

  useLeaveScreen(() => {
    setError(undefined);
    setConfirming(false);
  });

  function fail(message: string) {
    setPending(false);
    setError(message);
    toast.add({ title: message, type: "error" });
  }

  // Moving a row swaps it with its neighbour among the rows this list shows,
  // not the page on screen. The fresh render reorders the rows.
  async function move(direction: "up" | "down") {
    setPending(true);
    setError(undefined);
    try {
      const result = await moveCategory({
        categoryId: category.id,
        direction,
        state,
      });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      setPending(false);
      if (result.status === "moved") {
        toast.add({ title: categoryMovedMessage, type: "success" });
      } else if (result.status === "invalid" || result.status === "failed") {
        fail(refusalMessage(result.status));
      } else if (
        result.status === "not-found" ||
        result.status === "first-category" ||
        result.status === "last-category"
      ) {
        fail(categoryRefusalMessage(result.status));
      }
    } catch {
      fail(refusalMessage("failed"));
    }
  }

  async function changeState(reactivate: boolean) {
    setPending(true);
    setError(undefined);
    try {
      const result = reactivate
        ? await reactivateCategory({ categoryId: category.id })
        : await deactivateCategory({ categoryId: category.id });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      setPending(false);
      if (result.status === "deactivated") {
        setConfirming(false);
        toast.add({ title: categoryDeactivatedMessage, type: "warning" });
      } else if (result.status === "reactivated") {
        setConfirming(false);
        toast.add({ title: categoryReactivatedMessage, type: "success" });
      } else if (
        result.status === "invalid" ||
        result.status === "failed" ||
        result.status === "not-found" ||
        result.status === "already-deactivated" ||
        result.status === "not-deactivated"
      ) {
        const message =
          result.status === "invalid" || result.status === "failed"
            ? refusalMessage(result.status)
            : categoryRefusalMessage(result.status);
        fail(message);
        setConfirming(false);
      }
    } catch {
      fail(refusalMessage("failed"));
      setConfirming(false);
    }
  }

  return (
    <li data-category={category.id}>
      <div className="flex items-center gap-1 pr-2">
        <Link
          href={itemHref(base, category.id, from)}
          className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-background text-xl"
          >
            {category.symbol}
          </span>
          <span className="grid min-w-0 flex-1 gap-1">
            <span className="font-medium break-words text-[14px] text-primary">
              {category.name}
            </span>
            <span className="text-[13px] text-muted-foreground">
              {modelCountLabel(category.modelCount)}
            </span>
            {category.deactivated ? (
              <StatusBadge tone="neutral" className="justify-self-start">
                Désactivée
              </StatusBadge>
            ) : null}
          </span>
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        </Link>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          disabled={!hydrated || pending}
          aria-label={`Monter la catégorie ${category.name}`}
          onClick={() => void move("up")}
          className="size-11 shrink-0"
        >
          <ChevronUpIcon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          disabled={!hydrated || pending}
          aria-label={`Descendre la catégorie ${category.name}`}
          onClick={() => void move("down")}
          className="size-11 shrink-0"
        >
          <ChevronDownIcon aria-hidden="true" />
        </Button>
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
            <span className="sr-only">
              {`Actions pour la catégorie ${category.name}`}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {category.deactivated ? (
              <DropdownMenuItem
                className="h-11"
                disabled={pending}
                onClick={() => void changeState(true)}
              >
                <RotateCcwIcon aria-hidden="true" />
                Réactiver
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                variant="destructive"
                className="h-11"
                disabled={pending}
                onClick={() => setConfirming(true)}
              >
                <BanIcon aria-hidden="true" />
                Désactiver
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {error ? (
        <p role="alert" className="px-4 pb-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title="Désactiver cette catégorie ?"
        message="Elle ne sera plus proposée. Les costumes qui l’ont la gardent."
        subject={category.name}
        detail={modelCountLabel(category.modelCount)}
        confirmLabel="Désactiver la catégorie"
        tone="danger"
        pending={pending}
        onConfirm={() => void changeState(false)}
        onCancel={() => setConfirming(false)}
      />
    </li>
  );
}
