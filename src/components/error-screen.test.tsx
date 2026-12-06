import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { ErrorScreen } from "./error-screen";

describe("ErrorScreen", () => {
  test("says what happened without showing the error itself", () => {
    const markup = renderToStaticMarkup(<ErrorScreen retry={() => {}} />);

    expect(markup).toContain("<h1");
    expect(markup).toContain("Une erreur est survenue");
    expect(markup).toContain("La page n’a pas pu s’afficher.");
    expect(markup).toContain("Réessayer");
    expect(markup).toContain('data-slot="error-screen"');
  });
});
