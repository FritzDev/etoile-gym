"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useId, useTransition } from "react";
import { ColourSwatch } from "@/components/colour-swatch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  CatalogueFilters,
  CatalogueSizeGroup,
} from "@/lib/catalogue/catalogue-browse";
import type { ColourOption } from "@/lib/catalogue/colors";
import {
  categories,
  categoryLabels,
  sizeTypeLabels,
} from "@/lib/catalogue/costume-labels";
import { catalogueHref } from "./catalogue-url";

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

// The filters live in the address, so a coach can keep or share a selection,
// and the page re-reads the stock each time the address changes.
export function CatalogueFilterForm({
  filters,
  sizes,
  colours,
  active,
}: {
  filters: CatalogueFilters;
  sizes: CatalogueSizeGroup[];
  colours: ColourOption[];
  active: boolean;
}) {
  const router = useRouter();
  const id = useId();
  // The previous screen stays until the new one is ready: dim the form and
  // refuse input meanwhile, or a second change would read the stale fields.
  const [isPending, startTransition] = useTransition();

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);

    const search = String(data.get("q") ?? "").trim();
    const category = String(data.get("category") ?? "");
    const size = String(data.get("size") ?? "");
    const color = String(data.get("color") ?? "");
    const availability = String(data.get("availability") ?? "");

    // A filter change starts again at the first page: the loaded page count
    // and its cursor leave the address.
    const href = catalogueHref({
      q: search,
      category,
      size,
      color,
      availability,
    });
    // The same filters are no navigation for the router: the list added `p` to
    // the address itself, and the coach now asks for the first page again. Read
    // the stock again instead of leaving the loaded pages on screen
    // (docs/DECISIONS.md, 021, 044).
    const sameFilters =
      search === filters.search &&
      category === (filters.category ?? "") &&
      size === (filters.size ?? "") &&
      color === (filters.color ?? "") &&
      availability === filters.availability;
    startTransition(() => {
      router.replace(href);
      if (sameFilters) {
        router.refresh();
      }
    });
  }

  // A select or a colour sends its form as soon as it changes: one tap, not
  // two.
  function applyOnChange(
    event: ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) {
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <form
      action="/portal/catalogue"
      method="get"
      onSubmit={apply}
      aria-busy={isPending}
      className={cn("grid gap-3 transition-opacity", isPending && "opacity-60")}
    >
      <div className="grid gap-2">
        <Label htmlFor={`${id}q`}>Nom du costume</Label>
        <Input
          id={`${id}q`}
          name="q"
          type="search"
          defaultValue={filters.search}
          placeholder="Rechercher…"
          autoComplete="off"
          enterKeyHint="search"
          disabled={isPending}
          className="h-11"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-2">
          <Label htmlFor={`${id}category`}>Catégorie</Label>
          <select
            id={`${id}category`}
            name="category"
            defaultValue={filters.category ?? ""}
            onChange={applyOnChange}
            disabled={isPending}
            className={selectClass}
          >
            <option value="">Toutes</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {categoryLabels[category]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}availability`}>Disponibilité</Label>
          <select
            id={`${id}availability`}
            name="availability"
            defaultValue={filters.availability}
            onChange={applyOnChange}
            disabled={isPending}
            className={selectClass}
          >
            <option value="all">Toutes</option>
            <option value="available">Disponibles</option>
            <option value="sold-out">Épuisés</option>
          </select>
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${id}size`}>Taille</Label>
        <select
          id={`${id}size`}
          name="size"
          defaultValue={filters.size ?? ""}
          onChange={applyOnChange}
          disabled={isPending}
          className={selectClass}
        >
          <option value="">Toutes les tailles</option>
          {sizes.map((group) => (
            <optgroup
              key={group.sizeType}
              label={sizeTypeLabels[group.sizeType]}
            >
              {group.sizes.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Couleur</legend>
        <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border p-2 has-checked:border-primary has-checked:bg-secondary">
            <input
              type="radio"
              name="color"
              value=""
              defaultChecked={filters.color === null}
              onChange={applyOnChange}
              disabled={isPending}
              className="size-4 shrink-0 accent-primary"
            />
            <span className="min-w-0 break-words">Toutes</span>
          </label>
          {colours.map((colour) => (
            <label
              key={colour.id}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border p-2 has-checked:border-primary has-checked:bg-secondary"
            >
              <input
                type="radio"
                name="color"
                value={colour.id}
                defaultChecked={filters.color === colour.id}
                onChange={applyOnChange}
                disabled={isPending}
                className="size-4 shrink-0 accent-primary"
              />
              <ColourSwatch hex={colour.hex} />
              <span className="min-w-0 break-words">{colour.name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={isPending} className="h-11 flex-1">
          Rechercher
        </Button>
        {active ? (
          <Link
            href="/portal/catalogue"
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
