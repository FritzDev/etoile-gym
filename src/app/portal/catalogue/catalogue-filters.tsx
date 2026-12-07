"use client";

import { cn } from "cn";
import { SlidersHorizontalIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { ColourSwatch } from "@/components/colour-swatch";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useHydrated } from "@/components/use-hydrated";
import type {
  AvailabilityFilter,
  CatalogueFilters,
  CatalogueSizeGroup,
} from "@/lib/catalogue/catalogue-browse";
import type { ColourOption } from "@/lib/catalogue/colors";
import {
  categories,
  categoryLabels,
  sizeTypeLabels,
} from "@/lib/catalogue/costume-labels";
import { countCatalogueResults } from "./actions";
import { catalogueHref } from "./catalogue-url";

const availabilityOptions: { value: AvailabilityFilter; label: string }[] = [
  { value: "all", label: "Toutes" },
  { value: "available", label: "Disponibles" },
  { value: "sold-out", label: "Épuisés" },
];

const chipBase =
  "flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const chipIdle =
  "border-border bg-background font-medium text-primary hover:bg-muted";
const chipSelected =
  "border-primary bg-primary font-semibold text-primary-foreground";

function applyLabel(count: number | null) {
  if (count === null) {
    return "Voir les costumes";
  }
  if (count === 0) {
    return "Aucun costume";
  }
  return count === 1 ? "Voir le costume" : `Voir les ${count} costumes`;
}

// The phone's filter button and bottom sheet. The sheet works on a draft:
// closing it without applying keeps the filters the list already shows, and its
// button names how many costumes the draft would show.
export function CatalogueFilterSheet({
  filters,
  sizes,
  colours,
  resultCount,
}: {
  filters: CatalogueFilters;
  sizes: CatalogueSizeGroup[];
  colours: ColourOption[];
  resultCount: number;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CatalogueFilters>(filters);
  const [count, setCount] = useState<number | null>(resultCount);
  const [counting, setCounting] = useState(false);
  const countRequest = useRef(0);
  const active =
    Number(filters.category !== null) +
    Number(filters.size !== null) +
    Number(filters.color !== null) +
    Number(filters.availability !== "all");

  // Every draft change asks for its count. Only the last answer may land: a
  // slower earlier request must not overwrite a newer one.
  useEffect(() => {
    if (!open) {
      return;
    }
    let current = true;
    const request = countRequest.current + 1;
    countRequest.current = request;
    setCounting(true);
    countCatalogueResults({ filters: draft })
      .then((result) => {
        if (!current || countRequest.current !== request) {
          return;
        }
        setCounting(false);
        if (result.status === "ok") {
          setCount(result.count);
        }
      })
      .catch(() => {
        if (current && countRequest.current === request) {
          setCounting(false);
        }
      });
    return () => {
      current = false;
    };
  }, [draft, open]);

  function changeOpen(next: boolean) {
    if (next) {
      // Opening starts again from the filters the list shows: an abandoned
      // draft never comes back.
      setDraft(filters);
      setCount(resultCount);
    } else {
      // Closing without applying keeps the current filters.
      setDraft(filters);
    }
    setOpen(next);
  }

  function apply() {
    setOpen(false);
    const href = catalogueHref({
      q: draft.search,
      category: draft.category ?? undefined,
      size: draft.size ?? undefined,
      color: draft.color ?? undefined,
      availability: draft.availability,
    });
    // The same filters are no navigation for the router: the list may have
    // added a page count itself, and the stock must be read again
    // (docs/DECISIONS.md, 021; docs/lessons-learned.md, L36).
    const same =
      draft.search === filters.search &&
      draft.category === filters.category &&
      draft.size === filters.size &&
      draft.color === filters.color &&
      draft.availability === filters.availability;
    router.replace(href);
    if (same) {
      router.refresh();
    }
  }

  function clear() {
    setDraft((current) => ({
      ...current,
      size: null,
      color: null,
      availability: "all",
    }));
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => changeOpen(true)}
        disabled={!hydrated}
        aria-label={`Filtres${active > 0 ? `, ${active} actif${active > 1 ? "s" : ""}` : ""}`}
        className="relative size-12 shrink-0 rounded-[14px] border-border bg-background p-0 lg:hidden"
      >
        <SlidersHorizontalIcon aria-hidden="true" className="size-5" />
        {active > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground"
          >
            {active}
          </span>
        ) : null}
      </Button>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent
          showCloseButton={false}
          className="inset-x-0 top-auto bottom-0 left-0 w-full max-w-none translate-x-0 translate-y-0 gap-0 rounded-b-none rounded-t-3xl border-0 p-0 lg:hidden"
        >
          <span
            aria-hidden="true"
            className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-border"
          />
          <div className="flex items-center justify-between px-5 pt-2 pb-1">
            <DialogTitle className="font-heading text-xl font-bold text-primary">
              Filtres
            </DialogTitle>
            <DialogDescription className="sr-only">
              Choisissez la disponibilité, la taille et la couleur.
            </DialogDescription>
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              aria-label="Fermer"
              onClick={() => changeOpen(false)}
              className="size-11 rounded-full bg-muted"
            >
              <XIcon aria-hidden="true" />
            </Button>
          </div>

          <div className="grid max-h-[60dvh] gap-5 overflow-y-auto px-5 pt-3 pb-5">
            <section className="grid gap-2.5">
              <h2 className="text-sm font-semibold">Disponibilité</h2>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1">
                {availabilityOptions.map((option) => {
                  const selected = draft.availability === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setDraft((current) => ({
                          ...current,
                          availability: option.value,
                        }))
                      }
                      className={cn(
                        "min-h-11 rounded-lg px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        selected
                          ? "bg-background font-semibold text-primary shadow-sm"
                          : "font-medium text-muted-foreground",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="grid gap-2.5">
              <h2 className="text-sm font-semibold">Taille</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={draft.size === null}
                  onClick={() =>
                    setDraft((current) => ({ ...current, size: null }))
                  }
                  className={cn(
                    chipBase,
                    "min-w-14",
                    draft.size === null ? chipSelected : chipIdle,
                  )}
                >
                  Toutes les tailles
                </button>
              </div>
              {sizes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Aucune taille dans le catalogue.
                </p>
              ) : (
                sizes.map((group) => (
                  <div key={group.sizeType} className="grid gap-2">
                    <h3 className="text-xs font-semibold text-muted-foreground">
                      {sizeTypeLabels[group.sizeType]}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {group.sizes.map((size) => {
                        const selected = draft.size === size.value;
                        return (
                          <button
                            key={size.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              setDraft((current) => ({
                                ...current,
                                size: selected ? null : size.value,
                              }))
                            }
                            className={cn(
                              chipBase,
                              "min-w-14",
                              selected ? chipSelected : chipIdle,
                            )}
                          >
                            {size.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </section>

            <section className="grid gap-2.5">
              <h2 className="text-sm font-semibold">Couleur</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={draft.color === null}
                  onClick={() =>
                    setDraft((current) => ({ ...current, color: null }))
                  }
                  className={cn(
                    chipBase,
                    "rounded-full",
                    draft.color === null ? chipSelected : chipIdle,
                  )}
                >
                  Toutes les couleurs
                </button>
                {colours.map((colour) => {
                  const selected = draft.color === colour.id;
                  return (
                    <button
                      key={colour.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setDraft((current) => ({
                          ...current,
                          color: selected ? null : colour.id,
                        }))
                      }
                      className={cn(
                        chipBase,
                        "min-h-11 gap-2.5 rounded-full",
                        selected ? chipSelected : chipIdle,
                      )}
                    >
                      <ColourSwatch hex={colour.hex} className="size-4.5" />
                      {colour.name}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          <div className="flex gap-2.5 border-t border-border px-5 pt-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              onClick={clear}
              className="h-12"
            >
              Effacer
            </Button>
            <Button
              type="button"
              onClick={apply}
              aria-busy={counting}
              className="h-12 flex-1"
            >
              {applyLabel(count)}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// The computer's filter column. It is one GET form, so it also works before
// hydration: « Filtrer » loads the catalogue again, back at its first page.
export function CatalogueFilterSidebar({
  filters,
  sizes,
  colours,
}: {
  filters: CatalogueFilters;
  sizes: CatalogueSizeGroup[];
  colours: ColourOption[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function navigate(data: FormData) {
    const query = {
      q: filters.search,
      category: String(data.get("category") ?? ""),
      size: String(data.get("size") ?? ""),
      color: String(data.get("color") ?? ""),
      availability: String(data.get("availability") ?? "all"),
    };
    // The same choices must read the stock again: the list's page count is
    // invisible to the router (docs/lessons-learned.md, L36).
    const same =
      (query.category ?? "") === (filters.category ?? "") &&
      (query.size ?? "") === (filters.size ?? "") &&
      (query.color ?? "") === (filters.color ?? "") &&
      query.availability === filters.availability;
    startTransition(() => {
      router.replace(catalogueHref(query));
      if (same) {
        router.refresh();
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(new FormData(event.currentTarget));
  }

  return (
    <form
      action="/portal/catalogue"
      method="get"
      onSubmit={submit}
      aria-busy={isPending}
      data-slot="catalogue-filters"
      className={cn(
        "hidden gap-5 rounded-2xl border border-border bg-card p-4.5 transition-opacity lg:grid",
        isPending && "opacity-60",
      )}
    >
      <input type="hidden" name="q" value={filters.search} />

      <fieldset className="grid gap-2">
        <legend className="text-[13px] font-semibold">Catégorie</legend>
        {[{ value: "", label: "Toutes les catégories" }]
          .concat(
            categories.map((category) => ({
              value: category,
              label: categoryLabels[category],
            })),
          )
          .map((option) => (
            <RadioChip
              key={option.value}
              name="category"
              value={option.value}
              label={option.label}
              defaultChecked={(filters.category ?? "") === option.value}
            />
          ))}
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="text-[13px] font-semibold">Disponibilité</legend>
        {availabilityOptions.map((option) => (
          <RadioChip
            key={option.value}
            name="availability"
            value={option.value}
            label={option.label}
            defaultChecked={filters.availability === option.value}
          />
        ))}
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="text-[13px] font-semibold">Taille</legend>
        <RadioChip
          name="size"
          value=""
          label="Toutes les tailles"
          defaultChecked={filters.size === null}
          compact
          className="w-fit"
        />
        {sizes.map((group) => (
          <div key={group.sizeType} className="grid gap-1.5">
            <p className="text-[11px] font-semibold text-muted-foreground">
              {sizeTypeLabels[group.sizeType]}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {group.sizes.map((size) => (
                <RadioChip
                  key={`${group.sizeType}:${size.value}`}
                  name="size"
                  value={size.value}
                  label={size.label}
                  defaultChecked={filters.size === size.value}
                  compact
                />
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="text-[13px] font-semibold">Couleur</legend>
        <div className="flex flex-wrap gap-1.5">
          <RadioChip
            name="color"
            value=""
            label="Toutes les couleurs"
            defaultChecked={filters.color === null}
            compact
          />
          {colours.map((colour) => (
            <RadioChip
              key={colour.id}
              name="color"
              value={colour.id}
              label={colour.name}
              defaultChecked={filters.color === colour.id}
              swatch={colour.hex}
              compact
            />
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={isPending} className="h-11 flex-1">
          Filtrer
        </Button>
        <Link
          href="/portal/catalogue"
          className="inline-flex h-11 items-center px-2 text-sm font-medium text-primary underline underline-offset-4"
        >
          Tout effacer
        </Link>
      </div>
    </form>
  );
}

function RadioChip({
  name,
  value,
  label,
  defaultChecked,
  swatch,
  compact = false,
  className,
}: {
  name: string;
  value: string;
  label: string;
  defaultChecked: boolean;
  swatch?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <label className={cn("cursor-pointer", !compact && "block", className)}>
      <input
        type="radio"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        className="peer sr-only"
      />
      <span
        className={cn(
          "flex min-h-11 items-center gap-2.5 rounded-xl border border-transparent px-3 text-sm font-medium text-primary outline-none peer-checked:bg-primary peer-checked:font-semibold peer-checked:text-primary-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 hover:bg-muted peer-checked:hover:bg-primary",
          compact ? "min-w-14 justify-center" : "w-full",
        )}
      >
        {swatch ? <ColourSwatch hex={swatch} className="size-4.5" /> : null}
        {label}
      </span>
    </label>
  );
}
