// The words of the team screens. Terms follow docs/GLOSSARY.md: a team is
// « Équipe », never « groupe » or « spectacle ».
export const teamRefusals = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found": "Cette équipe est introuvable.",
  "already-deactivated": "Cette équipe est déjà désactivée.",
  "not-deactivated": "Cette équipe n’est pas désactivée.",
} as const;

export function teamRefusalMessage(status: keyof typeof teamRefusals) {
  return teamRefusals[status];
}

export function teamNameTakenMessage(deactivated: boolean) {
  return deactivated
    ? "Une équipe désactivée porte déjà ce nom. Réactivez-la pour le réutiliser."
    : "Une équipe porte déjà ce nom.";
}

export const teamDeactivatedMessage =
  "Équipe désactivée. Elle n’est plus proposée aux coaches ; les réservations déjà faites la gardent.";

export const teamReactivatedMessage =
  "Équipe réactivée. Les coaches rattachés peuvent de nouveau la choisir.";
