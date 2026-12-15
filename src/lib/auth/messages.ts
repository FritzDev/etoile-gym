// What people are told about signing in and activation links.
import type { PasswordScore } from "./password-strength.ts";

// One message for a used, expired, unknown or replaced link. The last sentence
// is for someone whose password was saved but who never got the answer.
export const invalidLinkMessage =
  "Ce lien n’est plus valable. Demandez un nouveau lien à un gestionnaire. Si vous venez de choisir votre mot de passe, essayez de vous connecter.";

export const passwordTooShortMessage =
  "Le mot de passe doit contenir au moins 12 caractères.";
export const passwordTooLongMessage =
  "Le mot de passe doit contenir au plus 128 caractères.";
export const passwordCommonMessage =
  "Ce mot de passe est trop courant. Choisissez-en un autre.";
export const passwordRepeatedMessage =
  "Le mot de passe ne doit pas répéter le même caractère ou le même motif.";
export const passwordSequentialMessage =
  "Le mot de passe ne doit pas contenir de suite de caractères ou de chiffres.";
export const passwordPersonalMessage =
  "Le mot de passe ne doit pas contenir votre nom ni votre adresse e-mail.";

export const passwordStrengthLabels: Record<PasswordScore, string> = {
  0: "Non renseignée",
  1: "Faible",
  2: "Moyenne",
  3: "Forte",
  4: "Très forte",
};

// From the HTTP status of a failed sign-in.
export function signInErrorMessage(status: number | undefined) {
  if (status === 429) {
    return "Trop de tentatives. Patientez une minute, puis réessayez.";
  }
  // One message for a wrong email, a wrong password and a deactivated account,
  // so the form does not reveal who has an account. A 403 is not one of them:
  // it refuses the address the request came from, whatever the password.
  if (status === 401) {
    return "Adresse e-mail ou mot de passe incorrect.";
  }
  return "La connexion a échoué. Réessayez.";
}
