import { expect, test } from "vitest";
import {
  basketAvailabilityFailedMessage,
  basketEmptyMessage,
  basketHoldsNoStockMessage,
  basketLostAnswerMessage,
} from "@/lib/basket/messages";

test("the basket says it holds no stock", () => {
  expect(basketHoldsNoStockMessage).toBe(
    "Le panier ne réserve rien : le stock n’est retiré qu’à la confirmation.",
  );
});

test("an empty basket points back to the catalogue", () => {
  expect(basketEmptyMessage).toBe(
    "Votre panier est vide. Ajoutez des tailles depuis le catalogue.",
  );
});

test("a lost answer tells the coach that retrying cannot book twice", () => {
  expect(basketLostAnswerMessage).toBe(
    "Pas de réponse du serveur. Réessayez : la même demande ne peut pas être réservée deux fois.",
  );
});

test("a failed stock read asks for a reload before confirming", () => {
  expect(basketAvailabilityFailedMessage).toBe(
    "Le stock n’a pas pu être vérifié. Rechargez la page avant de confirmer.",
  );
});
