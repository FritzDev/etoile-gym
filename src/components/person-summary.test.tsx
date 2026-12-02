import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { PersonSummary } from "./person-summary";

const team = (id: string, name: string, deactivated = false) => ({
  id,
  name,
  deactivated,
});

describe("PersonSummary", () => {
  test("shows the name, then the role, then the active teams in French order", () => {
    const markup = renderToStaticMarkup(
      <PersonSummary
        name="Noa Exemple"
        personRole="COACH"
        teams={[
          team("a", "Poussines"),
          team("b", "Étoiles"),
          team("c", "Minimes", true),
        ]}
      />,
    );

    expect(markup.indexOf("Noa Exemple")).toBeLessThan(markup.indexOf("Coach"));
    expect(markup.indexOf("Coach")).toBeLessThan(markup.indexOf("Étoiles"));
    expect(markup.indexOf("Étoiles")).toBeLessThan(markup.indexOf("Poussines"));
    expect(markup).toContain("data-person-team");
  });

  test("shows no team label and no blank space when no team is active", () => {
    for (const teams of [[], [team("a", "Minimes", true)]]) {
      const markup = renderToStaticMarkup(
        <PersonSummary name="Noa Exemple" personRole="COACH" teams={teams} />,
      );

      expect(markup).not.toContain("data-person-teams");
      expect(markup).not.toContain("Minimes");
      expect(markup).toContain("Coach");
    }
  });

  test("lets the teams wrap, so many labels fit a phone", () => {
    const markup = renderToStaticMarkup(
      <PersonSummary
        name="Noa Exemple"
        personRole="COACH"
        teams={[team("a", "Poussines"), team("b", "Benjamins")]}
      />,
    );

    expect(markup).toContain("flex-wrap");
  });

  test("names a page with a heading when the screen has none", () => {
    const markup = renderToStaticMarkup(
      <PersonSummary
        name="Noa Exemple"
        personRole="COACH"
        teams={[]}
        headingLevel={1}
      />,
    );

    expect(markup).toMatch(/<h1[^>]*>Noa Exemple<\/h1>/);
  });

  test("keeps the suffix beside the name", () => {
    const markup = renderToStaticMarkup(
      <PersonSummary
        name="Noa Exemple"
        personRole="ADMIN"
        teams={[]}
        suffix=" (vous)"
      />,
    );

    expect(markup).toContain("Noa Exemple (vous)");
  });
});
