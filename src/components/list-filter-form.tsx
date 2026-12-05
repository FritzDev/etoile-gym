"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useId, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export type ListFilterSelect = {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
};

// The search and filters of a list live in the address, so a reader can keep
// or share a selection, and the page re-reads the list each time the address
// changes (docs/DECISIONS.md, 044 and 048). Applying the same filters again is
// no navigation for the router, so the list asks for a refresh and starts
// again at the first page (docs/lessons-learned.md, L36).
export function ListFilterForm({
  action,
  search,
  searchLabel = "Rechercher",
  searchPlaceholder,
  selects = [],
  preserve = {},
  active,
  showSearch = true,
}: {
  action: string;
  search: string;
  searchLabel?: string;
  searchPlaceholder?: string;
  selects?: ListFilterSelect[];
  // Parameters of the screen that a filter change must keep, such as the
  // `from` of a detail page: applying a filter only replaces the filters.
  preserve?: Record<string, string | undefined>;
  active: boolean;
  // A list without a search, such as a model's sizes, shows its selects only.
  showSearch?: boolean;
}) {
  const router = useRouter();
  const id = useId();
  // The previous screen stays until the new one is ready: dim the form and
  // refuse input meanwhile, or a second change would read the stale fields.
  const [isPending, startTransition] = useTransition();
  // The preserved values are in the address now, and in every one this form
  // builds: a filter change never loses the screen it came from.
  const kept = Object.entries(preserve).filter(
    (entry): entry is [string, string] => Boolean(entry[1]),
  );
  const withKept = (params: URLSearchParams) => {
    for (const [name, value] of kept) {
      params.set(name, value);
    }
    return params;
  };
  const keptSearch = withKept(new URLSearchParams()).toString();
  const clearLink = keptSearch === "" ? action : `${action}?${keptSearch}`;

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = withKept(new URLSearchParams());
    const term = String(data.get("q") ?? "").trim();
    if (term !== "") {
      params.set("q", term);
    }
    for (const select of selects) {
      const value = String(data.get(select.name) ?? "");
      if (value !== "") {
        params.set(select.name, value);
      }
    }
    const search = params.toString();
    const href = search === "" ? action : `${action}?${search}`;
    // The list adds `p` to the address itself. Applying the same filters must
    // read the first page again, not stay on a route the router already knows.
    const current = new URL(window.location.href);
    current.searchParams.delete("p");
    current.searchParams.delete("pa");
    const same = `${current.pathname}${current.search}` === href;
    startTransition(() => {
      router.replace(href);
      if (same) {
        router.refresh();
      }
    });
  }

  // A select sends its form as soon as it changes: one tap, not two.
  function applyOnChange(event: ChangeEvent<HTMLSelectElement>) {
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <form
      action={action}
      method="get"
      onSubmit={apply}
      aria-busy={isPending}
      className={cn("grid gap-3 transition-opacity", isPending && "opacity-60")}
    >
      {showSearch ? (
        <div className="grid gap-2">
          <Label htmlFor={`${id}q`}>{searchLabel}</Label>
          <Input
            id={`${id}q`}
            name="q"
            type="search"
            defaultValue={search}
            placeholder={searchPlaceholder}
            autoComplete="off"
            enterKeyHint="search"
            disabled={isPending}
            className="h-11"
          />
        </div>
      ) : null}

      {selects.map((select) => (
        <div key={select.name} className="grid gap-2">
          <Label htmlFor={`${id}${select.name}`}>{select.label}</Label>
          <select
            id={`${id}${select.name}`}
            name={select.name}
            defaultValue={select.value}
            onChange={applyOnChange}
            disabled={isPending}
            className={selectClass}
          >
            {select.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={isPending} className="h-11 flex-1">
          Rechercher
        </Button>
        {active ? (
          <Link
            href={clearLink}
            replace
            className="inline-flex h-11 items-center px-2 text-sm text-primary underline"
          >
            Tout effacer
          </Link>
        ) : null}
      </div>
    </form>
  );
}
