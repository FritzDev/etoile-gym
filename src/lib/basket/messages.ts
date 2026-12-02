// The words the catalogue and the basket share. Terms follow docs/GLOSSARY.md:
// the UI says « panier », never « commande » or « réservation » for what is
// not confirmed yet.
export const basketHoldsNoStockMessage =
  "Le panier ne réserve rien : le stock n’est retiré qu’à la confirmation.";

export const basketEmptyMessage =
  "Votre panier est vide. Ajoutez des tailles depuis le catalogue.";

export const basketLostAnswerMessage =
  "Pas de réponse du serveur. Réessayez : la même demande ne peut pas être réservée deux fois.";

export const basketAvailabilityFailedMessage =
  "Le stock n’a pas pu être vérifié. Rechargez la page avant de confirmer.";

export const basketFullMessage =
  "Le panier ne peut pas contenir plus de 100 tailles.";

// The team of the basket (docs/DECISIONS.md, 034). A coach with no team can
// still sign in and fill a basket, but cannot confirm one.
export const basketNoTeamMessage =
  "Aucune équipe ne vous est attribuée. Demandez à un gestionnaire de vous rattacher à une équipe.";

export const basketAdminNoTeamMessage =
  "Un compte gestionnaire n’a pas d’équipe : une réservation se fait depuis un compte coach.";

export const basketTeamChangedMessage =
  "Cette équipe n’est plus disponible. Choisissez une autre équipe.";
