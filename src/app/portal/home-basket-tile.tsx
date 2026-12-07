"use client";

import { ShoppingBasketIcon } from "lucide-react";
import { useBasketLineCount } from "@/components/shell/use-basket-count";
import { HomeTile } from "./home-tile";

// The basket lives on the phone, so its tile's number is read after the page
// has loaded (docs/DECISIONS.md, 005).
export function HomeBasketTile({ userId }: { userId: string }) {
  const lines = useBasketLineCount(userId);

  return (
    <HomeTile
      name="basket"
      href="/portal/basket"
      icon={ShoppingBasketIcon}
      count={lines}
      label={lines > 1 ? "Lignes dans le panier" : "Ligne dans le panier"}
      detail="Pas encore réservés"
    />
  );
}
