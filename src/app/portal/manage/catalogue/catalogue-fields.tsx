"use client";

import { useId, useState } from "react";
import { ColourSwatch } from "@/components/colour-swatch";
import { FieldError } from "@/components/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useHydrated } from "@/components/use-hydrated";
import type { SizeType } from "@/generated/prisma/enums";
import { sizeTypeLabels, sizeTypes } from "@/lib/catalogue/article-labels";
import type { CatalogueErrors } from "@/lib/catalogue/catalogue-schemas";
import type { CategoryRef } from "@/lib/catalogue/categories";
import type { ColourRef } from "@/lib/catalogue/colors";
import {
  sizeValueLabel,
  sizeValueRank,
  sizeValuesFor,
} from "@/lib/catalogue/sizes";

// The fields of the forms that create and edit an article model. A model
// carries zero, one or several colours (docs/DECISIONS.md, 045) and exactly one
// category (docs/DECISIONS.md, 067). No category is checked by default: an
// admin chooses one, so nothing is hardcoded.
export function ModelFields({
  defaults,
  categories,
  colours,
  errors,
}: {
  defaults: {
    name: string;
    // The id of the model's category, or null when nothing is chosen yet.
    category: string | null;
    colors: readonly { id: string }[];
  };
  // The categories a form may offer: the active ones, plus for an edit the
  // deactivated category the model already has, which can be kept or left but
  // never newly chosen (docs/DECISIONS.md, 067).
  categories: readonly CategoryRef[];
  // The colours a form may offer. A new model gets the active ones only; an
  // edit also keeps the deactivated colours the model already has.
  colours: readonly ColourRef[];
  errors: CatalogueErrors;
}) {
  // Next.js keeps earlier forms in the document: no two may share an id.
  const id = useId();
  const nameId = `${id}name`;
  const categoryErrorId = `${id}category-error`;
  const colorsId = `${id}colors`;

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={nameId}>Nom</Label>
        <Input
          id={nameId}
          name="name"
          defaultValue={defaults.name}
          autoComplete="off"
          autoCapitalize="sentences"
          className="h-11"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
        />
        <FieldError id={`${nameId}-error`} message={errors.name} />
      </div>
      <fieldset
        className="grid gap-2"
        aria-describedby={errors.category ? categoryErrorId : undefined}
      >
        <legend className="mb-1 text-sm font-medium">Catégorie</legend>
        <div className="flex flex-wrap gap-2">
          {categories.map((category) => (
            <label
              key={category.id}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3.5 text-[13px] has-checked:border-primary has-checked:bg-primary has-checked:font-semibold has-checked:text-primary-foreground"
            >
              <input
                type="radio"
                name="category"
                value={category.id}
                defaultChecked={defaults.category === category.id}
                className="size-4 shrink-0 accent-primary"
              />
              <span aria-hidden="true">{category.symbol}</span>
              <span className="font-medium break-words">
                {category.name}
                {category.active ? null : " (désactivée)"}
              </span>
            </label>
          ))}
        </div>
        <FieldError id={categoryErrorId} message={errors.category} />
      </fieldset>
      <fieldset
        className="grid gap-2"
        aria-describedby={errors.colors ? `${colorsId}-error` : undefined}
      >
        <legend className="mb-1 text-sm font-medium">Couleurs</legend>
        <div className="flex flex-wrap gap-2">
          {colours.map((colour) => (
            <label
              key={colour.id}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 text-[13px] has-checked:border-primary has-checked:bg-secondary has-checked:font-semibold"
            >
              <input
                type="checkbox"
                name="colors"
                value={colour.id}
                defaultChecked={defaults.colors.some(
                  ({ id }) => id === colour.id,
                )}
                className="size-4 shrink-0 accent-primary"
              />
              <ColourSwatch hex={colour.hex} />
              <span className="min-w-0 break-words">
                {colour.name}
                {colour.active ? null : " (désactivée)"}
              </span>
            </label>
          ))}
        </div>
        <FieldError id={`${colorsId}-error`} message={errors.colors} />
      </fieldset>
    </>
  );
}

// The fields of the forms that create and edit a variant. The size is a choice
// from the fixed list of the chosen type (docs/DECISIONS.md, 035): nobody types
// one. Changing the type resets the value.
export function VariantFields({
  defaults,
  errors,
  previousTotal,
  followListOrder = false,
  showOrder = true,
  colours,
}: {
  defaults: {
    sizeValue: string | null;
    sizeType: SizeType;
    sortOrder: number;
    totalQty: number;
  };
  errors: CatalogueErrors;
  // The total the form showed: the edit sends the difference back.
  previousTotal?: number;
  // A new variant starts at the position of its value in the list. An admin
  // can still change it.
  followListOrder?: boolean;
  // A quick-add form proposes no order: the value's place in its list is sent.
  showOrder?: boolean;
  // The colours a new variant can take, given when the article counts its
  // stock by colour: the field then asks for one. Deactivated colours are never
  // offered (docs/DECISIONS.md, 036).
  colours?: readonly ColourRef[];
}) {
  // The selects and the order are React-controlled: a change made before React
  // handles events is reverted when it takes over, so they stay disabled until
  // then, as the submit button does.
  const hydrated = useHydrated();
  const id = useId();
  const sizeTypeId = `${id}size-type`;
  const sizeValueId = `${id}size-value`;
  const colourId = `${id}colour`;
  const sortOrderId = `${id}sort-order`;
  const totalId = `${id}total`;
  const [sizeType, setSizeType] = useState<SizeType>(defaults.sizeType);
  const [sizeValue, setSizeValue] = useState(defaults.sizeValue ?? "");
  const [sortOrder, setSortOrder] = useState(String(defaults.sortOrder));
  // A value picked from the list only proposes an order: an order the admin
  // typed first is kept.
  const [sortOrderTouched, setSortOrderTouched] = useState(false);

  function changeSizeType(value: SizeType) {
    setSizeType(value);
    setSizeValue("");
  }

  function changeSizeValue(value: string) {
    setSizeValue(value);
    if (followListOrder && !sortOrderTouched) {
      setSortOrder(String(sizeValueRank(sizeType, value)));
    }
  }

  return (
    <>
      {previousTotal === undefined ? null : (
        <input type="hidden" name="previousTotal" value={previousTotal} />
      )}
      <div className="grid gap-2">
        <Label htmlFor={sizeTypeId}>Type de taille</Label>
        <select
          id={sizeTypeId}
          name="sizeType"
          value={sizeType}
          disabled={!hydrated}
          onChange={(event) =>
            changeSizeType(event.currentTarget.value as SizeType)
          }
          className="h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
          aria-invalid={errors.sizeType ? true : undefined}
          aria-describedby={errors.sizeType ? `${sizeTypeId}-error` : undefined}
        >
          {sizeTypes.map((value) => (
            <option key={value} value={value}>
              {sizeTypeLabels[value]}
            </option>
          ))}
        </select>
        <FieldError id={`${sizeTypeId}-error`} message={errors.sizeType} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={sizeValueId}>Taille</Label>
        <select
          id={sizeValueId}
          name="sizeValue"
          value={sizeValue}
          disabled={!hydrated}
          onChange={(event) => changeSizeValue(event.currentTarget.value)}
          className="h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
          aria-invalid={errors.sizeValue ? true : undefined}
          aria-describedby={
            errors.sizeValue ? `${sizeValueId}-error` : undefined
          }
        >
          <option value="">Choisissez une taille</option>
          {sizeValuesFor(sizeType).map((value) => (
            <option key={value} value={value}>
              {sizeValueLabel(sizeType, value)}
            </option>
          ))}
        </select>
        <FieldError id={`${sizeValueId}-error`} message={errors.sizeValue} />
      </div>
      {colours === undefined ? null : (
        <div className="grid gap-2">
          <Label htmlFor={colourId}>Couleur</Label>
          <select
            id={colourId}
            name="colourId"
            defaultValue=""
            className="h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            aria-invalid={errors.colourId ? true : undefined}
            aria-describedby={errors.colourId ? `${colourId}-error` : undefined}
          >
            <option value="">Choisissez une couleur</option>
            {colours.map((colour) => (
              <option key={colour.id} value={colour.id}>
                {colour.name}
              </option>
            ))}
          </select>
          <FieldError id={`${colourId}-error`} message={errors.colourId} />
        </div>
      )}
      <div className={showOrder ? "grid grid-cols-2 gap-3" : "grid gap-3"}>
        {showOrder ? (
          <div className="grid gap-2">
            <Label htmlFor={sortOrderId}>Ordre</Label>
            <Input
              id={sortOrderId}
              name="sortOrder"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={sortOrder}
              disabled={!hydrated}
              onChange={(event) => {
                setSortOrderTouched(true);
                setSortOrder(event.currentTarget.value);
              }}
              className="h-11"
              aria-invalid={errors.sortOrder ? true : undefined}
              aria-describedby={
                errors.sortOrder ? `${sortOrderId}-error` : undefined
              }
            />
            <FieldError
              id={`${sortOrderId}-error`}
              message={errors.sortOrder}
            />
          </div>
        ) : (
          <input type="hidden" name="sortOrder" value={sortOrder} />
        )}
        <div className="grid gap-2">
          <Label htmlFor={totalId}>Stock total</Label>
          <Input
            id={totalId}
            name="totalQty"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            defaultValue={defaults.totalQty}
            className="h-11"
            aria-invalid={errors.totalQty ? true : undefined}
            aria-describedby={errors.totalQty ? `${totalId}-error` : undefined}
          />
          <FieldError id={`${totalId}-error`} message={errors.totalQty} />
        </div>
      </div>
    </>
  );
}
