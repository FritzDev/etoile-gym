"use client";

import { cn } from "cn";
import { SearchIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState, useTransition } from "react";
import type { CatalogueFilters } from "@/lib/catalogue/catalogue-browse";
import type { CategoryRef } from "@/lib/catalogue/categories";
import { catalogueHref, catalogueQuery } from "./catalogue-url";

// The search is one GET form: it keeps the other filters in hidden fields and
// never carries a page count, so a search starts again at the first page. It
// works before hydration and without JavaScript.
export function CatalogueSearch({ filters }: { filters: CatalogueFilters }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // The field shows what is typed, but follows the address: a new search, or a
  // link that drops the term (« Effacer la recherche », « Tout effacer », back),
  // sets it again instead of leaving a term the list no longer has.
  const [term, setTerm] = useState(filters.search);

  useEffect(() => {
    setTerm(filters.search);
  }, [filters.search]);

  // The same search reloads the stock instead of doing nothing: a page count
  // added by the list is invisible to the router (docs/lessons-learned.md, L36).
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const query = {
      ...catalogueQuery(filters),
      q: String(data.get("q") ?? "").trim(),
    };
    const href = catalogueHref(query);
    const same =
      query.q === filters.search &&
      (query.category ?? "") === (filters.category ?? "") &&
      (query.size ?? "") === (filters.size ?? "") &&
      (query.color ?? "") === (filters.color ?? "") &&
      (query.availability ?? "all") === filters.availability;
    startTransition(() => {
      router.replace(href);
      if (same) {
        router.refresh();
      }
    });
  }

  return (
    <form
      action="/portal/catalogue"
      method="get"
      onSubmit={search}
      aria-busy={isPending}
      className="relative min-w-0 flex-1"
    >
      {filters.category === null ? null : (
        <input type="hidden" name="category" value={filters.category} />
      )}
      {filters.size === null ? null : (
        <input type="hidden" name="size" value={filters.size} />
      )}
      {filters.color === null ? null : (
        <input type="hidden" name="color" value={filters.color} />
      )}
      {filters.availability === "all" ? null : (
        <input type="hidden" name="availability" value={filters.availability} />
      )}

      <label htmlFor="catalogue-search" className="sr-only">
        Nom du costume
      </label>
      <button
        type="submit"
        aria-label="Rechercher"
        className="absolute inset-y-0 left-0 flex w-12 items-center justify-center rounded-l-[14px] text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <SearchIcon aria-hidden="true" className="size-[18px]" />
      </button>
      <input
        id="catalogue-search"
        name="q"
        type="search"
        value={term}
        onChange={(event) => setTerm(event.currentTarget.value)}
        placeholder="Rechercher un costume"
        autoComplete="off"
        enterKeyHint="search"
        className="h-12 w-full rounded-[14px] border border-border bg-background pr-12 pl-12 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      {filters.search === "" ? null : (
        <Link
          href={catalogueHref({
            category: filters.category ?? undefined,
            size: filters.size ?? undefined,
            color: filters.color ?? undefined,
            availability: filters.availability,
          })}
          aria-label="Effacer la recherche"
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <XIcon aria-hidden="true" className="size-4" />
        </Link>
      )}
    </form>
  );
}

// The phone's category chips. They are links, so a category is one tap and
// works without JavaScript; the search and the other filters are kept. The
// chips are the active categories in their order, and carry the category's id,
// so a category an admin creates appears without a deployment
// (docs/DECISIONS.md, 067).
export function CatalogueCategoryChips({
  filters,
  categories,
}: {
  filters: CatalogueFilters;
  categories: readonly CategoryRef[];
}) {
  const options: {
    value: string | null;
    label: string;
    symbol: string | null;
  }[] = [
    { value: null, label: "Tous", symbol: null },
    ...categories.map((category) => ({
      value: category.id,
      label: category.name,
      // The symbol tells the categories apart at a glance; the link's name
      // stays the word alone, the way a colour's swatch does
      // (docs/DECISIONS.md, 022).
      symbol: category.symbol,
    })),
  ];

  return (
    <nav
      aria-label="Catégorie"
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 lg:hidden"
    >
      {options.map((option) => {
        const current = filters.category === option.value;
        return (
          <Link
            key={option.value ?? "all"}
            href={catalogueHref({
              q: filters.search,
              category: option.value ?? undefined,
              size: filters.size ?? undefined,
              color: filters.color ?? undefined,
              availability: filters.availability,
            })}
            aria-current={current ? "true" : undefined}
            className={cn(
              "flex h-11 shrink-0 items-center rounded-full border px-3.5 text-[13px] whitespace-nowrap",
              current
                ? "border-primary bg-primary font-semibold text-primary-foreground"
                : "border-border bg-background font-medium text-primary",
            )}
          >
            {option.symbol === null ? null : (
              <span aria-hidden="true" className="mr-1">
                {option.symbol}
              </span>
            )}
            {option.label}
          </Link>
        );
      })}
    </nav>
  );
}
