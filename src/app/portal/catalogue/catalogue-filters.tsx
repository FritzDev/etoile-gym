"use client";

import { cn } from "cn";
import { SlidersHorizontalIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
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
import { sizeTypeLabels } from "@/lib/catalogue/article-labels";
import type {
  CatalogueFilters,
  CatalogueSizeGroup,
} from "@/lib/catalogue/catalogue-browse";
import type { CategoryRef } from "@/lib/catalogue/categories";
import type { ColourOption } from "@/lib/catalogue/colors";
import {
  activeFilterCount,
  toggleFilterValue,
} from "@/lib/catalogue/filter-state";
import { countCatalogueResults } from "./actions";
import { catalogueHref, catalogueQuery } from "./catalogue-url";

const chipBase =
  "flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const chipIdle =
  "border-border bg-background font-medium text-primary hover:bg-muted";
const chipSelected =
  "border-primary bg-primary font-semibold text-primary-foreground";

function applyLabel(count: number | null) {
  if (count === null) {
    return "Voir les articles";
  }
  if (count === 0) {
    return "Aucun article";
  }
  return count === 1 ? "Voir l’article" : `Voir les ${count} articles`;
}

// The phone's filter button and bottom sheet. The sheet works on a draft:
// closing it without applying keeps the filters the list already shows, and its
// button names how many articles the draft would show.
export function CatalogueFilterSheet({
  filters,
  sizes,
  colours,
  categories,
}: {
  filters: CatalogueFilters;
  sizes: CatalogueSizeGroup[];
  colours: ColourOption[];
  categories: readonly CategoryRef[];
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CatalogueFilters>(filters);
  // Nothing counts the catalogue before the sheet asks: the page loads and the
  // pagination never run the count (docs/DECISIONS.md, 057). Until the first
  // answer, the button names no number.
  const [count, setCount] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);
  const countRequest = useRef(0);
  const active = activeFilterCount(filters);
  // The values in the order the sheet shows them.
  const sizeOrder = offeredSizes(sizes);
  const colourOrder = colours.map(({ id }) => id);

  // Every draft change asks for its count. Only the last answer may land: a
  // slower earlier request must not overwrite a newer one. A failed or refused
  // count clears the number rather than naming one the draft no longer shows.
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
        setCount(result.status === "ok" ? result.count : null);
      })
      .catch(() => {
        if (current && countRequest.current === request) {
          setCounting(false);
          setCount(null);
        }
      });
    return () => {
      current = false;
    };
  }, [draft, open]);

  function changeOpen(next: boolean) {
    if (next) {
      // Opening starts again from the filters the list shows: an abandoned
      // draft never comes back, and the count it named is not the new draft's.
      setDraft(filters);
      setCount(null);
    } else {
      // Closing without applying keeps the current filters.
      setDraft(filters);
    }
    setOpen(next);
  }

  function apply() {
    setOpen(false);
    const href = catalogueHref(catalogueQuery(draft));
    // The same filters are no navigation for the router: the list may have
    // added a page count itself, and the stock must be read again
    // (docs/DECISIONS.md, 021; docs/lessons-learned.md, L36).
    const same = href === catalogueHref(catalogueQuery(filters));
    router.replace(href);
    if (same) {
      router.refresh();
    }
  }

  function clear() {
    setDraft((current) => ({
      ...current,
      category: null,
      sizes: [],
      colors: [],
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
              Choisissez la catégorie, la taille et la couleur.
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
              <h2 className="text-sm font-semibold">Catégorie</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={draft.category === null}
                  onClick={() =>
                    setDraft((current) => ({ ...current, category: null }))
                  }
                  className={cn(
                    chipBase,
                    "min-w-14",
                    draft.category === null ? chipSelected : chipIdle,
                  )}
                >
                  Toutes les catégories
                </button>
                {categories.map((category) => {
                  const selected = draft.category === category.id;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setDraft((current) => ({
                          ...current,
                          category: selected ? null : category.id,
                        }))
                      }
                      className={cn(
                        chipBase,
                        "min-w-14",
                        selected ? chipSelected : chipIdle,
                      )}
                    >
                      <span aria-hidden="true">{category.symbol}</span>
                      {category.name}
                    </button>
                  );
                })}
              </div>
            </section>

            <fieldset className="grid gap-2.5">
              <legend className="mb-2.5 text-sm font-semibold">Taille</legend>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={draft.sizes.length === 0}
                  onClick={() =>
                    setDraft((current) => ({ ...current, sizes: [] }))
                  }
                  className={cn(
                    chipBase,
                    "min-w-14",
                    draft.sizes.length === 0 ? chipSelected : chipIdle,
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
                        const selected = draft.sizes.includes(size.value);
                        return (
                          <CheckChip
                            key={size.value}
                            name="size"
                            value={size.value}
                            label={size.label}
                            checked={selected}
                            onChange={() =>
                              setDraft((current) => ({
                                ...current,
                                sizes: toggleFilterValue(
                                  sizeOrder,
                                  current.sizes,
                                  size.value,
                                ),
                              }))
                            }
                            chipClassName={cn(
                              chipBase,
                              "min-w-14",
                              selected ? chipSelected : chipIdle,
                            )}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </fieldset>

            <fieldset>
              <legend className="mb-2.5 text-sm font-semibold">Couleur</legend>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={draft.colors.length === 0}
                  onClick={() =>
                    setDraft((current) => ({ ...current, colors: [] }))
                  }
                  className={cn(
                    chipBase,
                    "rounded-full",
                    draft.colors.length === 0 ? chipSelected : chipIdle,
                  )}
                >
                  Toutes les couleurs
                </button>
                {colours.map((colour) => {
                  const selected = draft.colors.includes(colour.id);
                  return (
                    <CheckChip
                      key={colour.id}
                      name="color"
                      value={colour.id}
                      label={colour.name}
                      swatch={colour.hex}
                      checked={selected}
                      onChange={() =>
                        setDraft((current) => ({
                          ...current,
                          colors: toggleFilterValue(
                            colourOrder,
                            current.colors,
                            colour.id,
                          ),
                        }))
                      }
                      chipClassName={cn(
                        chipBase,
                        "gap-2.5 rounded-full",
                        selected ? chipSelected : chipIdle,
                      )}
                    />
                  );
                })}
              </div>
            </fieldset>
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
// hydration: « Filtrer » loads the catalogue again, back at its first page. The
// two « Toutes les … » shortcuts alone need JavaScript, and wait for it.
export function CatalogueFilterSidebar({
  filters,
  sizes,
  colours,
  categories,
}: {
  filters: CatalogueFilters;
  sizes: CatalogueSizeGroup[];
  colours: ColourOption[];
  categories: readonly CategoryRef[];
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [isPending, startTransition] = useTransition();
  // The form holds the choices as a draft. It follows a new address too: a link
  // such as « Tout effacer » or the back button sets the controls again, so they
  // never show a filter the list no longer has.
  const [choices, setChoices] = useState(() => sidebarChoices(filters));
  const form = useRef<HTMLFormElement>(null);

  const followAddress = useEffectEvent((next: CatalogueFilters) => {
    // Still false in the commit that hydrates: the boxes then hold what was
    // chosen before React, and the draft takes it over instead of undoing it.
    setChoices(
      !hydrated && form.current
        ? formChoices(new FormData(form.current))
        : sidebarChoices(next),
    );
  });

  // A layout effect: it reads the boxes before the render that follows
  // hydration writes the draft back into them.
  useLayoutEffect(() => {
    followAddress(filters);
  }, [filters]);

  function chooseCategory(category: string) {
    setChoices((current) => ({ ...current, category }));
  }

  const sizeOrder = offeredSizes(sizes);
  const colourOrder = colours.map(({ id }) => id);

  function navigate(data: FormData) {
    const { category, sizes, colors } = formChoices(data);
    const href = catalogueHref({
      q: filters.search,
      category,
      size: sizes,
      color: colors,
    });
    // The same choices must read the stock again: the list's page count is
    // invisible to the router (docs/lessons-learned.md, L36).
    const same = href === catalogueHref(catalogueQuery(filters));
    startTransition(() => {
      router.replace(href);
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
      ref={form}
      action="/portal/catalogue"
      method="get"
      // After a Back that loads the page again, the browser would tick old
      // boxes before hydration, and the draft would take them over.
      autoComplete="off"
      onSubmit={submit}
      aria-busy={isPending}
      data-slot="catalogue-filters"
      className={cn(
        "hidden gap-5 rounded-2xl border border-border bg-card p-4.5 transition-opacity lg:grid",
        isPending && "opacity-60",
      )}
    >
      <input type="hidden" name="q" value={filters.search} readOnly />

      <fieldset className="grid gap-2">
        <legend className="text-[13px] font-semibold">Catégorie</legend>
        {(
          [{ value: "", label: "Toutes les catégories", symbol: null }] as {
            value: string;
            label: string;
            symbol: string | null;
          }[]
        )
          .concat(
            categories.map((category) => ({
              value: category.id,
              label: category.name,
              // The symbol is decorative: the radio's name is the word alone,
              // the way a colour's swatch is (docs/DECISIONS.md, 022).
              symbol: category.symbol,
            })),
          )
          .map((option) => (
            <RadioChip
              key={option.value}
              name="category"
              value={option.value}
              label={option.label}
              symbol={option.symbol}
              checked={choices.category === option.value}
              onChange={() => chooseCategory(option.value)}
            />
          ))}
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="text-[13px] font-semibold">Taille</legend>
        <ClearChip
          label="Toutes les tailles"
          disabled={!hydrated}
          pressed={choices.sizes.length === 0}
          onClick={() => setChoices((current) => ({ ...current, sizes: [] }))}
          className="w-fit"
        />
        {sizes.map((group) => (
          <div key={group.sizeType} className="grid gap-1.5">
            <p className="text-[11px] font-semibold text-muted-foreground">
              {sizeTypeLabels[group.sizeType]}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {group.sizes.map((size) => (
                <CheckChip
                  key={`${group.sizeType}:${size.value}`}
                  name="size"
                  value={size.value}
                  label={size.label}
                  checked={choices.sizes.includes(size.value)}
                  onChange={() =>
                    setChoices((current) => ({
                      ...current,
                      sizes: toggleFilterValue(
                        sizeOrder,
                        current.sizes,
                        size.value,
                      ),
                    }))
                  }
                  chipClassName={sidebarCheckChip}
                />
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="text-[13px] font-semibold">Couleur</legend>
        <div className="flex flex-wrap gap-1.5">
          <ClearChip
            label="Toutes les couleurs"
            disabled={!hydrated}
            pressed={choices.colors.length === 0}
            onClick={() =>
              setChoices((current) => ({ ...current, colors: [] }))
            }
          />
          {colours.map((colour) => (
            <CheckChip
              key={colour.id}
              name="color"
              value={colour.id}
              label={colour.name}
              swatch={colour.hex}
              checked={choices.colors.includes(colour.id)}
              onChange={() =>
                setChoices((current) => ({
                  ...current,
                  colors: toggleFilterValue(
                    colourOrder,
                    current.colors,
                    colour.id,
                  ),
                }))
              }
              chipClassName={sidebarCheckChip}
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
          onClick={() => setChoices({ category: "", sizes: [], colors: [] })}
          className="inline-flex h-11 items-center px-2 text-sm font-medium text-primary underline underline-offset-4"
        >
          Tout effacer
        </Link>
      </div>
    </form>
  );
}

type SidebarChoices = {
  category: string;
  sizes: string[];
  colors: string[];
};

function sidebarChoices(filters: CatalogueFilters): SidebarChoices {
  return {
    category: filters.category ?? "",
    sizes: filters.sizes,
    colors: filters.colors,
  };
}

// What the column's controls hold. The boxes come in the order the form shows
// them: the filter's order.
function formChoices(data: FormData): SidebarChoices {
  return {
    category: String(data.get("category") ?? ""),
    sizes: data.getAll("size").map(String),
    colors: data.getAll("color").map(String),
  };
}

function offeredSizes(groups: CatalogueSizeGroup[]) {
  return groups.flatMap(({ sizes }) => sizes.map(({ value }) => value));
}

const sidebarChip =
  "flex min-h-11 items-center gap-2.5 rounded-xl border border-transparent px-3 text-sm font-medium text-primary outline-none";
const sidebarCheckChip = cn(
  sidebarChip,
  "min-w-14 justify-center peer-checked:bg-primary peer-checked:font-semibold peer-checked:text-primary-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 hover:bg-muted peer-checked:hover:bg-primary",
);

// One value of a filter that takes several: a real checkbox under its chip, so
// it is announced as one and the form sends it without JavaScript.
function CheckChip({
  name,
  value,
  label,
  checked,
  onChange,
  swatch,
  chipClassName,
}: {
  name: string;
  value: string;
  label: string;
  checked: boolean;
  onChange: () => void;
  swatch?: string;
  chipClassName: string;
}) {
  return (
    <label className="relative cursor-pointer">
      <input
        type="checkbox"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        className={cn(
          chipClassName,
          "peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
        )}
      >
        {swatch ? <ColourSwatch hex={swatch} className="size-4.5" /> : null}
        <span>{label}</span>
      </span>
    </label>
  );
}

// The sidebar's « Toutes les … »: it clears its own filter's boxes.
function ClearChip({
  label,
  pressed,
  disabled,
  onClick,
  className,
}: {
  label: string;
  pressed: boolean;
  disabled: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        sidebarChip,
        "min-w-14 justify-center focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
        pressed
          ? "bg-primary font-semibold text-primary-foreground"
          : "hover:bg-muted",
        className,
      )}
    >
      {label}
    </button>
  );
}

// The category alone takes one value.
function RadioChip({
  name,
  value,
  label,
  symbol,
  checked,
  onChange,
}: {
  name: string;
  value: string;
  label: string;
  // A category's symbol: decorative, never part of the radio's name.
  symbol?: string | null;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="block cursor-pointer">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        className={cn(
          sidebarChip,
          "w-full peer-checked:bg-primary peer-checked:font-semibold peer-checked:text-primary-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 hover:bg-muted peer-checked:hover:bg-primary",
        )}
      >
        {symbol ? <span aria-hidden="true">{symbol}</span> : null}
        {/* The label is its own element: a symbol beside it must not become
            part of its text. */}
        <span>{label}</span>
      </span>
    </label>
  );
}
