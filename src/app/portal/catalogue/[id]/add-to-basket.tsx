"use client";

import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import {
  addBasketLine,
  basketLineSchema,
  readBasket,
  writeBasket,
} from "@/lib/basket/basket";
import { basketFullMessage } from "@/lib/basket/messages";

// Adds this size to the account's basket. The basket is on the phone, never on
// the server: nothing is held (docs/DECISIONS.md, 005).
export function AddToBasket({
  userId,
  variantId,
  costumeModelName,
  label,
}: {
  userId: string;
  variantId: string;
  costumeModelName: string;
  label: string;
}) {
  const hydrated = useHydrated();
  const id = useId();
  const [quantity, setQuantity] = useState("1");

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = basketLineSchema.safeParse({
      variantId,
      costumeModelName,
      label,
      quantity: Number(quantity),
    });
    if (!parsed.success) {
      toast.add({
        title: parsed.error.issues[0]?.message ?? "Saisissez une quantité.",
        type: "error",
      });
      return;
    }

    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      // Blocked storage: the basket cannot survive the page.
    }
    if (!storage) {
      toast.add({
        title:
          "Le panier ne peut pas être enregistré sur cet appareil. Autorisez le stockage local.",
        type: "error",
      });
      return;
    }

    const basket = readBasket(storage, userId);
    const updated = addBasketLine(basket, parsed.data);
    if (updated === basket) {
      toast.add({ title: basketFullMessage, type: "error" });
      return;
    }
    writeBasket(storage, userId, updated);
    toast.add({
      title: `Ajouté au panier : ${label} × ${parsed.data.quantity}.`,
      type: "success",
    });
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={add}
      className="flex items-end gap-2"
    >
      <div className="grid gap-1">
        <Label htmlFor={`${id}quantity`} className="text-xs">
          Quantité
        </Label>
        <Input
          id={`${id}quantity`}
          name="quantity"
          type="number"
          inputMode="numeric"
          min={1}
          value={quantity}
          onChange={(event) => setQuantity(event.currentTarget.value)}
          disabled={!hydrated}
          className="h-11 w-20"
        />
      </div>
      <Button
        type="submit"
        variant="outline"
        disabled={!hydrated}
        className="h-11"
        aria-label={`Ajouter ${label} au panier`}
      >
        Ajouter au panier
      </Button>
    </form>
  );
}
