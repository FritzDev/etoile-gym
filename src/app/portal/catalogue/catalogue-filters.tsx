"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useId, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Color } from "@/generated/prisma/enums";
import type {
  CatalogueFilters,
  CatalogueSizeGroup,
} from "@/lib/catalogue/catalogue-browse";
import { colorLabels } from "@/lib/catalogue/colors";
import {
  categories,
  categoryLabels,
  sizeTypeLabels,
} from "@/lib/catalogue/costume-labels";

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

// The filters live in the address, so a coach can keep or share a selection,
// and the page re-reads the stock each time the address changes.
export function CatalogueFilterForm({
  filters,
  sizes,
  colors,
  active,
}: {
  filters: CatalogueFilters;
  sizes: CatalogueSizeGroup[];
  colors: Color[];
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
    const params = new URLSearchParams();

    const search = String(data.get("q") ?? "").trim();
    if (search !== "") params.set("q", search);
    const category = String(data.get("category") ?? "");
    if (category !== "") params.set("category", category);
    const size = String(data.get("size") ?? "");
    if (size !== "") params.set("size", size);
    const color = String(data.get("color") ?? "");
    if (color !== "") params.set("color", color);
    const availability = String(data.get("availability") ?? "");
    if (availability !== "" && availability !== "all") {
      params.set("availability", availability);
    }

    const query = params.toString();
    startTransition(() => {
      router.replace(
        query === "" ? "/portal/catalogue" : `/portal/catalogue?${query}`,
      );
    });
  }

  // A select sends its form as soon as it changes: one tap, not two.
  function applyOnChange(event: ChangeEvent<HTMLSelectElement>) {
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

      <div className="grid gap-2">
        <Label htmlFor={`${id}color`}>Couleur</Label>
        <select
          id={`${id}color`}
          name="color"
          defaultValue={filters.color ?? ""}
          onChange={applyOnChange}
          disabled={isPending}
          className={selectClass}
        >
          <option value="">Toutes les couleurs</option>
          {colors.map((color) => (
            <option key={color} value={color}>
              {colorLabels[color]}
            </option>
          ))}
        </select>
      </div>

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
