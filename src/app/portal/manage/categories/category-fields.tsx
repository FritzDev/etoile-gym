"use client";

import { useId, useState } from "react";
import { FieldError } from "@/components/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CategoryErrors } from "@/lib/catalogue/category-schemas";

export type CategoryFormErrors = CategoryErrors & { form?: string };

// The two fields of a category, shared by the add page and the edit page. The
// symbol is one emoji, typed or pasted; the preview beside the field is what
// every screen will show next to the name.
export function CategoryFields({
  defaults,
  errors,
  disabled,
}: {
  defaults: { name: string; symbol: string };
  errors: CategoryFormErrors;
  disabled?: boolean;
}) {
  // Next.js keeps earlier forms in the document: no two may share an id.
  const id = useId();
  const nameId = `${id}name`;
  const symbolId = `${id}symbol`;
  const [symbol, setSymbol] = useState(defaults.symbol);

  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor={nameId} className="text-[13px] font-semibold">
          Nom de la catégorie
        </Label>
        <Input
          id={nameId}
          name="name"
          defaultValue={defaults.name}
          autoComplete="off"
          autoCapitalize="sentences"
          maxLength={50}
          className="h-12 rounded-xl text-base"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
        />
        <FieldError id={`${nameId}-error`} message={errors.name} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={symbolId} className="text-[13px] font-semibold">
          Symbole
        </Label>
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-2xl"
          >
            {symbol.trim() === "" ? "·" : symbol}
          </span>
          <Input
            id={symbolId}
            name="symbol"
            value={symbol}
            onChange={(event) => setSymbol(event.currentTarget.value)}
            autoComplete="off"
            disabled={disabled}
            className="h-12 w-24 rounded-xl text-center text-2xl"
            aria-invalid={errors.symbol ? true : undefined}
            aria-describedby={errors.symbol ? `${symbolId}-error` : undefined}
          />
          <span className="text-sm text-muted-foreground">Un emoji</span>
        </div>
        <FieldError id={`${symbolId}-error`} message={errors.symbol} />
      </div>
    </>
  );
}
