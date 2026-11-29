import { expect, test } from "vitest";
import { invalidLinkMessage, signInErrorMessage } from "@/lib/auth-messages";

test.each([
  [429, "Trop de tentatives"],
  [401, "Adresse e-mail ou mot de passe incorrect."],
  [403, "Adresse e-mail ou mot de passe incorrect."],
  [500, "La connexion a échoué."],
  [undefined, "La connexion a échoué."],
])("status %s gives a French message", (status, message) => {
  expect(signInErrorMessage(status)).toContain(message);
});

test("a link that cannot be used says how to get a new one", () => {
  expect(invalidLinkMessage).toBe(
    "Ce lien n’est plus valable. Demandez un nouveau lien à un gestionnaire.",
  );
});
