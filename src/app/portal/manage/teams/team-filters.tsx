"use client";

import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useHydrated } from "@/components/use-hydrated";
import {
  submitOnChange,
  useListFilterForm,
} from "@/components/use-list-filter-form";
import type { TeamFilters, TeamStateFilter } from "@/lib/teams/teams";

const base = "/portal/manage/teams";

type Choice<T> = {
  label: string;
  value: T;
};

// The phone draws the state filter as a row of choices, as the accounts list
// does; the computer shows it as a select. Active teams stay the highlighted
// choice, and the default leaves `state` out of the address.
const stateChoices: Choice<TeamStateFilter>[] = [
  { label: "Actives", value: "active" },
  { label: "Désactivées", value: "deactivated" },
  { label: "Toutes", value: "all" },
];

function hrefFor(filters: TeamFilters, state: TeamStateFilter) {
  const params = new URLSearchParams();
  if (filters.search !== "") {
    params.set("q", filters.search);
  }
  if (state !== "active") {
    params.set("state", state);
  }
  const search = params.toString();
  return search === "" ? base : `${base}?${search}`;
}

// The search goes to the list itself, and Enter submits it; the state filter is
// kept in the address so a reload or a back link rebuilds the same list
// (docs/DECISIONS.md, 044, 048 and 050). The phone shows a row of choices, the
// computer a select, as on Accounts.
export function TeamFiltersForm({
  variant,
  filters,
}: {
  variant: "phone" | "desktop";
  filters: TeamFilters;
}) {
  const id = useId();
  const { apply, isPending } = useListFilterForm(base);
  // The text and the select are React-controlled: what is typed or chosen
  // before React takes over is reverted when it does, so they stay disabled
  // until then (docs/lessons-learned.md, L35).
  const hydrated = useHydrated();
  // The field shows what is typed, but follows the address: a new search, or a
  // link that drops the term (« Tout effacer », back), sets it again instead
  // of leaving a term the list no longer has (docs/lessons-learned.md, L52).
  const [term, setTerm] = useState(filters.search);

  useEffect(() => {
    setTerm(filters.search);
  }, [filters.search]);

  const searchField = (
    <div
      className={cn(
        "flex items-center gap-1 rounded-[14px] border border-border bg-card pr-3",
        variant === "phone" ? "h-12 px-1" : "h-11 min-w-52 flex-1 px-1.5",
      )}
    >
      <SearchIcon
        aria-hidden="true"
        className="ml-2 size-[18px] shrink-0 text-muted-foreground"
      />
      <input
        id={`${id}q`}
        name="q"
        type="search"
        value={term}
        onChange={(event) => setTerm(event.currentTarget.value)}
        placeholder="Nom de l’équipe"
        autoComplete="off"
        enterKeyHint="search"
        aria-label={
          variant === "phone" ? "Rechercher une équipe" : "Rechercher"
        }
        disabled={!hydrated || isPending}
        className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm"
      />
    </div>
  );

  if (variant === "phone") {
    return (
      <div className="grid gap-3">
        <form
          action={base}
          method="get"
          onSubmit={apply}
          aria-busy={isPending}
          className={cn("transition-opacity", isPending && "opacity-60")}
        >
          {searchField}
          {/* The choices below are links: the search keeps the chosen one. */}
          {filters.state !== "active" ? (
            <input type="hidden" name="state" value={filters.state} />
          ) : null}
        </form>
        <fieldset className="flex gap-1.5 overflow-x-auto">
          <legend className="sr-only">Statut</legend>
          {stateChoices.map((choice) => (
            <Link
              key={choice.label}
              href={hrefFor(filters, choice.value)}
              aria-current={filters.state === choice.value ? "page" : undefined}
              className={cn(
                "flex min-h-11 shrink-0 items-center rounded-full border px-2.5 text-xs",
                filters.state === choice.value
                  ? "border-primary bg-primary font-semibold text-primary-foreground"
                  : "border-border bg-card font-medium text-primary hover:bg-muted",
              )}
            >
              {choice.label}
            </Link>
          ))}
        </fieldset>
      </div>
    );
  }

  return (
    <form
      action={base}
      method="get"
      onSubmit={apply}
      aria-busy={isPending}
      className={cn(
        "flex flex-wrap items-center gap-3 p-4 transition-opacity",
        isPending && "opacity-60",
      )}
    >
      {searchField}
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
