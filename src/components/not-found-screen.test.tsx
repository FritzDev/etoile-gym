import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { NotFoundScreen } from "./not-found-screen";

describe("NotFoundScreen", () => {
  const markup = renderToStaticMarkup(
    <NotFoundScreen homeHref="/portal" catalogueHref="/portal/catalogue" />,
  );

  test("says the page does not exist, in French", () => {
    expect(markup).toContain("Page introuvable");
    expect(markup).toContain("Cette page n’existe pas.");
    expect(markup).toContain("404");
  });

  test("offers the home screen and the catalogue", () => {
    expect(markup).toContain('href="/portal"');
    expect(markup).toContain('href="/portal/catalogue"');
    expect(markup).toContain("Retour à l’accueil");
    expect(markup).toContain("Voir le catalogue");
  });
});
