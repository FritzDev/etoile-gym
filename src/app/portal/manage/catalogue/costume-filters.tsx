"use client";

import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useHydrated } from "@/components/use-hydrated";
import { useListNavigation } from "@/components/use-list-navigation";
import type { ModelFilters } from "@/lib/catalogue/catalogue";
import type { CategoryRef } from "@/lib/catalogue/categories";
import { listHref } from "@/lib/core/list-url";

const base = "/portal/manage/catalogue";

function queryOf(filters: ModelFilters) {
  return {
    q: filters.search || undefined,
    category: filters.category ?? undefined,
    state: filters.state !== "active" ? filters.state : undefined,
  };
}

// The search and filters of the admin catalogue, in the address so a reader can
// keep or share a selection (docs/DECISIONS.md, 044). A change starts again at
// the first page; applying the same filters asks for a refresh, because it is
// no navigation for the router (docs/lessons-learned.md, L36).
export function CostumeFilters({
  filters,
  categories,
  active,
}: {
  filters: ModelFilters;
  // The active categories, in their order: a category an admin creates
  // appears here without a deployment (docs/DECISIONS.md, 067).
  categories: readonly CategoryRef[];
  active: boolean;
}) {
  const id = useId();
  const { isPending, navigate: navigateToList } = useListNavigation();
  // The text and the state are React-controlled: what is typed or chosen
  // before React handles events is reverted when it takes over, so they stay
  // disabled until then (docs/lessons-learned.md, L35).
  const hydrated = useHydrated();
  // The fields follow the address they last applied: a chip or a cleared link
  // changes the filters, and the field must not keep the old value
  // (docs/lessons-learned.md, L52). The component is not keyed on the filters,
  // which would leave each visited address's copy in the document. The whole
  // selection, the category included, decides the reset: « Tout effacer » can
  // change only the category while a typed term was never applied.
  const addressKey = `${filters.search}\u0000${filters.state}\u0000${filters.category ?? ""}`;
  const [term, setTerm] = useState(filters.search);
  const [state, setState] = useState(
    filters.state === "active" ? "" : filters.state,
  );
  const [shownKey, setShownKey] = useState(addressKey);
  if (shownKey !== addressKey) {
    setShownKey(addressKey);
    setTerm(filters.search);
    setState(filters.state === "active" ? "" : filters.state);
  }

  function chosenState(value: string) {
    return value === "archived" || value === "all" ? value : "active";
  }

  function navigate(next: ModelFilters) {
    navigateToList(listHref(base, queryOf(next), 1));
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A submission during a slow navigation is not dropped: the later
    // navigation supersedes the one still in flight.
    navigate({
      search: term.trim(),
      category: filters.category,
      state: chosenState(state),
    });
  }

  // A select sends its form as soon as it changes: one tap, not two.
  function applyState(value: string) {
    setState(value);
    navigate({
      search: term.trim(),
      category: filters.category,
      state: chosenState(value),
    });
  }

  return (
    <div className="grid gap-3" aria-busy={isPending}>
      <form
        action={base}
        method="get"
        onSubmit={apply}
        className="flex flex-wrap items-center gap-2 md:flex-nowrap"
      >
        {/* The form also works without scripts: the category chip is not a
            field, so keep it when the browser sends the GET itself. */}
        {filters.category ? (
          <input type="hidden" name="category" value={filters.category} />
        ) : null}
        <div className="relative min-w-0 flex-1">
          <Label htmlFor={`${id}q`} className="sr-only">
            Rechercher
          </Label>
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={`${id}q`}
            name="q"
            type="search"
            value={term}
            onChange={(event) => setTerm(event.currentTarget.value)}
            placeholder="Nom de l’article"
            autoComplete="off"
            enterKeyHint="search"
            disabled={!hydrated}
            className="h-11 border-border bg-card pl-10 text-base"
          />
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor={`${id}state`} className="sr-only">
            Statut
          </Label>
          <select
            id={`${id}state`}
            name="state"
            value={state}
            onChange={(event) => applyState(event.currentTarget.value)}
            disabled={!hydrated}
            className="h-11 rounded-xl border border-border bg-card px-3 text-sm font-medium text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">Actifs</option>
            <option value="archived">Archivés</option>
            <option value="all">Tous</option>
          </select>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <CategoryChip
          filters={filters}
          category={null}
          disabled={isPending}
          current={filters.category === null}
        />
        {categories.map((category) => (
          <CategoryChip
            key={category.id}
            filters={filters}
            category={category}
            disabled={isPending}
            current={filters.category === category.id}
          />
        ))}
      </div>

      {active ? (
        <p>
          <Link
            href={base}
            replace
            className="inline-flex h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
          >
            Tout effacer
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function CategoryChip({
  filters,
  category,
  current,
  disabled,
}: {
  filters: ModelFilters;
  category: CategoryRef | null;
  current: boolean;
  disabled: boolean;
}) {
  const href = listHref(
    base,
    queryOf({ ...filters, category: category?.id ?? null }),
    1,
  );
  return (
    <Link
      href={href}
      replace
      aria-current={current ? "true" : undefined}
      data-current={current ? "true" : undefined}
      className={cn(
        "inline-flex h-11 items-center rounded-full border px-3.5 text-[13px] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        current
          ? "border-primary bg-primary font-semibold text-primary-foreground"
          : "border-border bg-card font-medium text-primary hover:bg-muted",
        disabled && "pointer-events-none opacity-60",
      )}
    >
      {category === null ? (
        "Toutes"
      ) : (
        <>
          <span aria-hidden="true" className="mr-0.5">
            {category.symbol}
          </span>
          {category.name}
        </>
      )}
    </Link>
  );
}
