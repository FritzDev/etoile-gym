"use client";

import { ShoppingBasketIcon } from "lucide-react";
import { useBasketLineCount } from "@/components/shell/use-basket-count";
import { HomeTile } from "./home-tile";

// The basket lives on the phone, so its tile's number is read after the page
// has loaded (docs/DECISIONS.md, 005). Until that read lands the tile shows a
// dash: a 0 there would be wrong for a coach who has lines.
export function HomeBasketTile({ userId }: { userId: string }) {
  const { count, ready } = useBasketLineCount(userId);

  return (
    <HomeTile
      name="basket"
      href="/portal/basket"
      icon={ShoppingBasketIcon}
      count={ready ? count : "–"}
      label={
        ready
          ? count > 1
            ? "Lignes dans le panier"
            : "Ligne dans le panier"
          : "Panier"
      }
      detail="Pas encore réservés"
    />
  );
}
