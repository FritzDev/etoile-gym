import { expect, test } from "vitest";
import {
  invalidLinkMessage,
  passwordStrengthLabels,
  signInErrorMessage,
} from "@/lib/auth/messages";

test.each([
  [429, "Trop de tentatives"],
  [401, "Adresse e-mail ou mot de passe incorrect."],
  // Refused because of where the request came from, not the password.
  [403, "La connexion a échoué."],
  [500, "La connexion a échoué."],
  [undefined, "La connexion a échoué."],
])("status %s gives a French message", (status, message) => {
  expect(signInErrorMessage(status)).toContain(message);
});

test("a link that cannot be used says how to get a new one", () => {
  expect(invalidLinkMessage).toBe(
    "Ce lien n’est plus valable. Demandez un nouveau lien à un gestionnaire. Si vous venez de choisir votre mot de passe, essayez de vous connecter.",
  );
});

test("every strength score has a French label", () => {
  expect(passwordStrengthLabels).toEqual({
    0: "Non renseignée",
    1: "Faible",
    2: "Moyenne",
    3: "Forte",
    4: "Très forte",
  });
});
