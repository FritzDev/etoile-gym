// What people are told about signing in and activation links.

// One message for a used, expired, unknown or replaced link.
export const invalidLinkMessage =
  "Ce lien n’est plus valable. Demandez un nouveau lien à un gestionnaire.";

// From the HTTP status of a failed sign-in.
export function signInErrorMessage(status: number | undefined) {
  if (status === 429) {
    return "Trop de tentatives. Patientez une minute, puis réessayez.";
  }
  // One message for a wrong email, a wrong password and a deactivated account,
  // so the form does not reveal who has an account.
  if (status === 401 || status === 403) {
    return "Adresse e-mail ou mot de passe incorrect.";
  }
  return "La connexion a échoué. Réessayez.";
}
