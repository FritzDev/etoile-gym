import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Hint } from "./hint";

describe("Hint", () => {
  it("renders an always-visible note with its text", () => {
    const html = renderToStaticMarkup(<Hint>Le panier ne réserve rien.</Hint>);

    expect(html).toContain('role="note"');
    expect(html).toContain('data-slot="hint"');
    expect(html).toContain('data-tone="info"');
    expect(html).toContain("lucide-info");
    expect(html).toContain("Le panier ne réserve rien.");
  });

  it("keeps the information tone by default and shows an optional title", () => {
    const html = renderToStaticMarkup(
      <Hint title="Réservations">Les réservations sont fermées.</Hint>,
    );

    expect(html).toContain('data-tone="info"');
    expect(html).toContain("Réservations");
    expect(html).toContain("Les réservations sont fermées.");
  });

  it("switches to the warning tint and icon", () => {
    const html = renderToStaticMarkup(
      <Hint tone="warning">Les réservations sont fermées.</Hint>,
    );

    expect(html).toContain('data-tone="warning"');
    expect(html).toContain("bg-destructive/5");
    expect(html).not.toContain("bg-secondary");
    expect(html).not.toContain("lucide-info");
    expect(html).toContain("Les réservations sont fermées.");
  });
});
