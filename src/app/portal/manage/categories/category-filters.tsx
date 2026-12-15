"use client";

import { cn } from "cn";
import Link from "next/link";
import { useId } from "react";
import { useHydrated } from "@/components/use-hydrated";
import {
  submitOnChange,
  useListFilterForm,
} from "@/components/use-list-filter-form";
import type {
  CategoryFilters,
  CategoryStateFilter,
} from "@/lib/catalogue/category-list";

const base = "/portal/manage/categories";

type Choice<T> = {
  label: string;
  value: T;
};

// The phone draws the state filter as a row of choices, as the accounts and
// teams lists do; the computer shows it as a select. Active categories stay the
// highlighted choice, and the default leaves `state` out of the address. There
// is no search: a club has a handful of categories (docs/DECISIONS.md, 067).
const stateChoices: Choice<CategoryStateFilter>[] = [
  { label: "Actives", value: "active" },
  { label: "Désactivées", value: "deactivated" },
  { label: "Toutes", value: "all" },
];

function hrefFor(state: CategoryStateFilter) {
  return state === "active" ? base : `${base}?state=${state}`;
}

// The state filter is kept in the address so a reload or a back link rebuilds
// the same list (docs/DECISIONS.md, 044, 050).
export function CategoryFiltersForm({
  variant,
  filters,
}: {
  variant: "phone" | "desktop";
  filters: CategoryFilters;
}) {
  const id = useId();
  const { apply, isPending } = useListFilterForm(base);
  // The select is React-controlled: a choice made before React takes over is
  // reverted when it does, so it stays disabled until then
  // (docs/lessons-learned.md, L35).
  const hydrated = useHydrated();

  if (variant === "phone") {
    return (
      <fieldset className="flex gap-1.5 overflow-x-auto">
        <legend className="sr-only">Statut</legend>
        {stateChoices.map((choice) => (
          <Link
            key={choice.label}
            href={hrefFor(choice.value)}
            aria-current={filters.state === choice.value ? "page" : undefined}
            className={cn(
              "flex min-h-11 shrink-0 items-center rounded-full border px-3 text-xs",
              filters.state === choice.value
                ? "border-primary bg-primary font-semibold text-primary-foreground"
                : "border-border bg-card font-medium text-primary hover:bg-muted",
            )}
          >
            {choice.label}
          </Link>
        ))}
      </fieldset>
    );
  }

  return (
    <form
      action={base}
      method="get"
      onSubmit={apply}
      aria-busy={isPending}
      className={cn(
        "flex items-center gap-3 p-4 transition-opacity",
        isPending && "opacity-60",
      )}
    >
      <label htmlFor={`${id}state`} className="sr-only">
        Statut
      </label>
      {/* A select is uncontrolled so it works without JavaScript, but it must
          follow the address: its own value is the key, so a link or the back
          button that changes the filter mounts it again with the new default
          (docs/lessons-learned.md, L52). */}
      <select
        key={`state:${filters.state}`}
        id={`${id}state`}
        name="state"
        defaultValue={filters.state === "active" ? "" : filters.state}
        onChange={submitOnChange}
        disabled={!hydrated || isPending}
        className="h-11 rounded-[10px] border border-border bg-card px-2.5 text-[13px] font-medium text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <option value="">Actives</option>
        <option value="deactivated">Désactivées</option>
        <option value="all">Toutes</option>
      </select>
    </form>
  );
}
