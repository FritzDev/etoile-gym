// The words of the account screens. Terms follow docs/GLOSSARY.md.
import type { AccountState, AccountSummary } from "@/lib/accounts/accounts";
import { formatDateTime } from "@/lib/core/dates";

export const stateLabels: Record<AccountState, string> = {
  waiting: "En attente d’activation",
  active: "Actif",
  deactivated: "Désactivé",
};

export type LinkKind = "activation" | "reset";

export const linkNames: Record<LinkKind, string> = {
  activation: "Lien d’activation",
  reset: "Lien de réinitialisation",
};

// What the next link of an account would be for.
export function linkKindFor(state: AccountState): LinkKind {
  return state === "active" ? "reset" : "activation";
}

// About the unused link of an account, if it has one.
export function linkStatus({ state, link }: AccountSummary) {
  if (!link) {
    return null;
  }
  const name = linkNames[linkKindFor(state)];
  const date = formatDateTime(link.expiresAt);
  return link.expired
    ? `${name} expiré depuis le ${date}`
    : `${name} en attente, valable jusqu’au ${date}`;
}

// Removing an admin cancels the pending links of every account: they may have
// kept any of them. Said before, and again afterwards.
export const allLinksWarning =
  "Les liens en attente de tous les comptes seront aussi annulés.";
export const allLinksNotice =
  "Les liens en attente de tous les comptes sont annulés : recréez ceux qui servent encore, et vérifiez la liste des comptes.";
// Long to read: toasts otherwise leave after 5 seconds.
export const allLinksNoticeMs = 15_000;

export const accountReactivatedMessage =
  "Compte réactivé. Créez un lien pour que la personne choisisse un mot de passe.";

export function emailTakenMessage(deactivated: boolean) {
  return deactivated
    ? "Un compte désactivé utilise déjà cette adresse e-mail. Réactivez-le."
    : "Un compte utilise déjà cette adresse e-mail.";
}

// Why an action did not do its work.
const refusals = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found": "Ce compte est introuvable.",
  stale:
    "Ce compte a été modifié entre-temps. Vérifiez les informations, puis recommencez.",
  "last-admin": "Impossible : c’est le dernier gestionnaire actif.",
  deactivated: "Ce compte est désactivé. Réactivez-le avant de créer un lien.",
  "already-deactivated": "Ce compte est déjà désactivé.",
  "not-deactivated": "Ce compte n’est pas désactivé.",
} as const;

export function refusalMessage(status: keyof typeof refusals) {
  return refusals[status];
}
