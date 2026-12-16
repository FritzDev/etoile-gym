// The words the catalogue and the basket share. Terms follow docs/GLOSSARY.md:
// the UI says « panier », never « commande » or « réservation » for what is
// not confirmed yet.
export const basketHoldsNoStockMessage =
  "Le panier ne réserve rien : le stock n’est retiré qu’à la confirmation.";

export const basketEmptyTitle = "Votre panier est vide";

export const basketEmptyMessage =
  "Ajoutez des tailles depuis le catalogue. Rien n’est retiré du stock avant la confirmation.";

export const basketLostAnswerMessage =
  "Pas de réponse du serveur. Réessayez : la même demande ne peut pas être réservée deux fois.";

export const basketAvailabilityFailedMessage =
  "Le stock n’a pas pu être vérifié. Rechargez la page avant de confirmer.";

export const basketFullMessage =
  "Le panier ne peut pas contenir plus de 100 tailles.";

// The team of the basket (docs/DECISIONS.md, 034 and 049). An account with no
// team, coach or admin, can still sign in and fill a basket, but cannot confirm
// one.
export const basketNoTeamTitle = "Aucune équipe ne vous est attribuée";

export const basketNoTeamMessage =
  "Demandez à un gestionnaire de vous rattacher à une équipe pour pouvoir réserver.";

export const basketTeamChangedMessage =
  "Cette équipe n’est plus disponible. Choisissez une autre équipe.";

export const basketChooseTeamMessage =
  "Choisissez l’équipe pour laquelle vous réservez.";
