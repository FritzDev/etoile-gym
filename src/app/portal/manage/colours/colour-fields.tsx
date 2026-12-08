"use client";

import { useId, useState } from "react";
import { ColourSwatch } from "@/components/colour-swatch";
import { FieldError } from "@/components/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ColourErrors } from "@/lib/catalogue/colour-schemas";

export type ColourFormErrors = ColourErrors & { form?: string };

export const defaultColourHex = "#000000";

// The three fields of a colour, shared by the add page and each row's edit
// dialog. `large` matches the account forms of a dedicated page.
export function ColourFields({
  defaults,
  errors,
  disabled,
  large,
}: {
  defaults: { name: string; hex: string; sortOrder: number };
  errors: ColourFormErrors;
  disabled?: boolean;
  large?: boolean;
}) {
  // Next.js keeps earlier forms in the document: no two may share an id.
  const id = useId();
  const nameId = `${id}name`;
  const hexId = `${id}hex`;
  const sortOrderId = `${id}sort-order`;
  const [hex, setHex] = useState(defaults.hex);

  const group = large ? "grid gap-1.5" : "grid gap-2";
  const input = large ? "h-12 rounded-xl text-base" : "h-11";
  const label = large ? "text-[13px] font-semibold" : undefined;

  return (
    <>
      <div className={group}>
        <Label htmlFor={nameId} className={label}>
          Nom de la couleur
        </Label>
        <Input
          id={nameId}
          name="name"
          defaultValue={defaults.name}
          autoComplete="off"
          autoCapitalize="sentences"
          maxLength={50}
          className={input}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
        />
        <FieldError id={`${nameId}-error`} message={errors.name} />
      </div>
      <div className={group}>
        <Label htmlFor={hexId} className={label}>
          Nuance
        </Label>
        <div className="flex items-center gap-3">
          <ColourSwatch hex={hex} className={large ? "size-10" : "size-8"} />
          <Input
            id={hexId}
            name="hex"
            type="color"
            value={hex}
            disabled={disabled}
            onChange={(event) => setHex(event.currentTarget.value)}
            className={large ? "h-12 w-24 p-1" : "h-11 w-20 p-1"}
            aria-invalid={errors.hex ? true : undefined}
            aria-describedby={errors.hex ? `${hexId}-error` : undefined}
          />
          <span className="text-sm text-muted-foreground">{hex}</span>
        </div>
        <FieldError id={`${hexId}-error`} message={errors.hex} />
      </div>
      <div className={group}>
        <Label htmlFor={sortOrderId} className={label}>
          Ordre
        </Label>
        <Input
          id={sortOrderId}
          name="sortOrder"
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          defaultValue={defaults.sortOrder}
          disabled={disabled}
          className={input}
          aria-invalid={errors.sortOrder ? true : undefined}
          aria-describedby={
            errors.sortOrder ? `${sortOrderId}-error` : undefined
          }
        />
        <FieldError id={`${sortOrderId}-error`} message={errors.sortOrder} />
      </div>
    </>
  );
}
