"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type FormEvent,
  useId,
  useRef,
  useTransition,
} from "react";
import { ColourSwatch } from "@/components/colour-swatch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useHydrated } from "@/components/use-hydrated";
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
import { type CatalogueQuery, catalogueHref } from "./catalogue-url";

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
  const form = useRef<HTMLFormElement>(null);
  // The previous screen stays until the new one is ready: dim the form and
  // refuse input meanwhile, or a second change would read the stale fields.
  const [isPending, startTransition] = useTransition();
  // A button's tap is lost before React hydrates (docs/lessons-learned.md,
  // L35): keep the colour select disabled until it can open.
  const hydrated = useHydrated();

  function navigate(next: CatalogueQuery) {
    // A filter change starts again at the first page: the loaded page count
    // and its cursor leave the address.
    const href = catalogueHref(next);
    // The same filters are no navigation for the router: the list added `p` to
    // the address itself, and the coach now asks for the first page again. Read
    // the stock again instead of leaving the loaded pages on screen
    // (docs/DECISIONS.md, 021, 044).
    const sameFilters =
      (next.q ?? "") === filters.search &&
      (next.category ?? "") === (filters.category ?? "") &&
      (next.size ?? "") === (filters.size ?? "") &&
      (next.color ?? "") === (filters.color ?? "") &&
      (next.availability ?? "") === filters.availability;
    startTransition(() => {
      router.replace(href);
      if (sameFilters) {
        router.refresh();
      }
    });
  }

  function filtersFrom(data: FormData, color: string): CatalogueQuery {
    return {
      q: String(data.get("q") ?? "").trim(),
      category: String(data.get("category") ?? ""),
      size: String(data.get("size") ?? ""),
      color,
      availability: String(data.get("availability") ?? ""),
    };
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    navigate(filtersFrom(data, String(data.get("color") ?? "")));
  }

  // A native select sends its form as soon as it changes: one tap, not two.
  function applyOnChange(event: ChangeEvent<HTMLSelectElement>) {
    event.currentTarget.form?.requestSubmit();
  }

  // The colour select writes its value into a hidden input a tick after this
  // handler, so read the chosen value from the handler itself and combine it
  // with the form's other fields (docs/lessons-learned.md, L35).
  function applyColour(value: string | null) {
    if (!form.current) {
      return;
    }
    navigate(filtersFrom(new FormData(form.current), value ?? ""));
  }

  return (
    <form
      ref={form}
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
        <Label id={`${id}color-label`} htmlFor={`${id}color`}>
          Couleur
        </Label>
        <Select
          name="color"
          defaultValue={filters.color ?? ""}
          onValueChange={applyColour}
        >
          <SelectTrigger
            id={`${id}color`}
            aria-labelledby={`${id}color-label`}
            size="lg"
            // Only the trigger waits for hydration: Base UI disables the
            // hidden `color` input with the root, and a form the browser
            // submits before hydration must keep the chosen colour.
            disabled={isPending || !hydrated}
          >
            <SelectValue>
              {(value: string | null) => {
                const selected = colours.find(({ id }) => id === value);
                return selected ? (
                  <>
                    <ColourSwatch hex={selected.hex} />
                    <span className="min-w-0 break-words">{selected.name}</span>
                  </>
                ) : (
                  <span className="min-w-0 break-words">
                    Toutes les couleurs
                  </span>
                );
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectItem value="" className="min-h-11 text-base">
              Toutes les couleurs
            </SelectItem>
            {colours.map((colour) => (
              <SelectItem
                key={colour.id}
                value={colour.id}
                className="min-h-11 text-base"
              >
                <ColourSwatch hex={colour.hex} />
                <span className="min-w-0 break-words">{colour.name}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
