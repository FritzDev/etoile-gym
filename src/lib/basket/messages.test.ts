import { expect, test } from "vitest";
import {
  basketAvailabilityFailedMessage,
  basketChooseTeamMessage,
  basketEmptyMessage,
  basketEmptyTitle,
  basketHoldsNoStockMessage,
  basketLostAnswerMessage,
  basketNoTeamMessage,
  basketNoTeamTitle,
} from "@/lib/basket/messages";

test("the basket says it holds no stock", () => {
  expect(basketHoldsNoStockMessage).toBe(
    "Le panier ne réserve rien : le stock n’est retiré qu’à la confirmation.",
  );
});

test("an empty basket says so and points back to the catalogue", () => {
  expect(basketEmptyTitle).toBe("Votre panier est vide");
  expect(basketEmptyMessage).toBe(
    "Ajoutez des tailles depuis le catalogue. Rien n’est retiré du stock avant la confirmation.",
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

test("a coach with no team is told to ask a manager and cannot book", () => {
  expect(basketNoTeamTitle).toBe("Aucune équipe ne vous est attribuée");
  expect(basketNoTeamMessage).toBe(
    "Demandez à un gestionnaire de vous rattacher à une équipe pour pouvoir réserver.",
  );
});

test("confirming without a team asks the coach to choose one", () => {
  expect(basketChooseTeamMessage).toBe(
    "Choisissez l’équipe pour laquelle vous réservez.",
  );
});
