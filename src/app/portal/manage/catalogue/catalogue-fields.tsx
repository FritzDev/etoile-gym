import { useId } from "react";
import { FieldError } from "@/components/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Category, Color, SizeType } from "@/generated/prisma/enums";
import type { CatalogueErrors } from "@/lib/catalogue/catalogue-schemas";
import { colorLabels, colors } from "@/lib/catalogue/colors";
import {
  categories,
  categoryLabels,
  sizeTypeLabels,
  sizeTypes,
} from "@/lib/catalogue/costume-labels";

// The fields of the forms that create and edit a costume model.
export function ModelFields({
  defaults,
  errors,
}: {
  defaults: { name: string; category: Category };
  errors: CatalogueErrors;
}) {
  // Next.js keeps earlier forms in the document: no two may share an id.
  const id = useId();
  const nameId = `${id}name`;
  const categoryErrorId = `${id}category-error`;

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
        <legend className="mb-2 text-sm font-medium">Catégorie</legend>
        {categories.map((value) => (
          <label
            key={value}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-secondary"
          >
            <input
              type="radio"
              name="category"
              value={value}
              defaultChecked={defaults.category === value}
              className="size-4 shrink-0 accent-primary"
            />
            <span className="font-medium">{categoryLabels[value]}</span>
          </label>
        ))}
        <FieldError id={categoryErrorId} message={errors.category} />
      </fieldset>
    </>
  );
}

// The fields of the forms that create and edit a variant.
export function VariantFields({
  defaults,
  errors,
  previousTotal,
}: {
  defaults: {
    label: string;
    sizeType: SizeType;
    sortOrder: number;
    totalQty: number;
    colors: Color[];
  };
  errors: CatalogueErrors;
  // The total the form showed: the edit sends the difference back.
  previousTotal?: number;
}) {
  const id = useId();
  const labelId = `${id}label`;
  const sizeTypeId = `${id}size-type`;
  const colorsId = `${id}colors`;
  const sortOrderId = `${id}sort-order`;
  const totalId = `${id}total`;

  return (
    <>
      {previousTotal === undefined ? null : (
        <input type="hidden" name="previousTotal" value={previousTotal} />
      )}
      <div className="grid gap-2">
        <Label htmlFor={labelId}>Taille</Label>
        <Input
          id={labelId}
          name="label"
          defaultValue={defaults.label}
          autoComplete="off"
          autoCapitalize="none"
          className="h-11"
          aria-invalid={errors.label ? true : undefined}
          aria-describedby={errors.label ? `${labelId}-error` : undefined}
        />
        <FieldError id={`${labelId}-error`} message={errors.label} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={sizeTypeId}>Type de taille</Label>
        <select
          id={sizeTypeId}
          name="sizeType"
          defaultValue={defaults.sizeType}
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
      <fieldset
        className="grid gap-2"
        aria-describedby={errors.colors ? `${colorsId}-error` : undefined}
      >
        <legend className="mb-2 text-sm font-medium">Couleurs</legend>
        <div className="grid grid-cols-2 gap-2">
          {colors.map((value) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-secondary"
            >
              <input
                type="checkbox"
                name="colors"
                value={value}
                defaultChecked={defaults.colors.includes(value)}
                className="size-4 shrink-0 accent-primary"
              />
              <span className="min-w-0 break-words">{colorLabels[value]}</span>
            </label>
          ))}
        </div>
        <FieldError id={`${colorsId}-error`} message={errors.colors} />
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor={sortOrderId}>Ordre</Label>
          <Input
            id={sortOrderId}
            name="sortOrder"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            defaultValue={defaults.sortOrder}
            className="h-11"
            aria-invalid={errors.sortOrder ? true : undefined}
            aria-describedby={
              errors.sortOrder ? `${sortOrderId}-error` : undefined
            }
          />
          <FieldError id={`${sortOrderId}-error`} message={errors.sortOrder} />
        </div>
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
