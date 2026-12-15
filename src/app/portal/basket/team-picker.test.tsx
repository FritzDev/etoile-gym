import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TeamPicker } from "./team-picker";

const teams = [
  { id: "a", name: "Poussines" },
  { id: "b", name: "Benjamins" },
];

function render(teamId: string | null, error?: string) {
  return renderToStaticMarkup(
    <TeamPicker
      teams={teams}
      teamId={teamId}
      pending={false}
      error={error}
      focusSignal={error ? 1 : 0}
      onChange={() => {}}
    />,
  );
}

function labelOf(markup: string, index: number) {
  const labels = [...markup.matchAll(/<label /g)];
  const start = labels[index]?.index;
  if (start === undefined) {
    throw new Error(`no label at ${index}`);
  }
  return markup.slice(start, markup.indexOf(">", start));
}

function fieldsetOf(markup: string) {
  const start = markup.indexOf("<fieldset");
  return markup.slice(start, markup.indexOf(">", start));
}

describe("TeamPicker", () => {
  it("draws no radio dot or ring, on a phone or on a computer", () => {
    for (const teamId of [null, "a"]) {
      const markup = render(teamId);

      expect(markup).not.toContain("data-team-ring");
      expect(markup).not.toContain("data-team-dot");
      expect(markup).not.toContain("rounded-full");
      expect(markup.match(/type="radio"/g)).toHaveLength(2);
      expect(markup).toContain('value="a"');
      expect(markup).toContain("Poussines");
      expect(markup).toContain("Benjamins");
    }
  });

  it("keeps real radios with aria-checked and no chosen team by default", () => {
    const markup = render(null);

    expect(markup.match(/aria-checked="false"/g)).toHaveLength(2);
    expect(markup).not.toContain('aria-checked="true"');
    expect(markup).not.toContain(" checked=");
    expect(labelOf(markup, 0)).toContain("min-h-11");
    expect(labelOf(markup, 1)).toContain("min-h-11");
  });

  it("shows the chosen team with a thicker border and a light tint only", () => {
    const markup = render("a");
    const chosen = labelOf(markup, 0);
    const other = labelOf(markup, 1);

    expect(markup.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(chosen).toContain("border-2");
    expect(chosen).toContain("border-primary");
    expect(chosen).toContain("bg-secondary");
    expect(chosen).toContain("text-primary");
    expect(chosen).not.toContain("bg-primary");
    expect(other).not.toContain("border-2");
    expect(other).toContain("border-border");
    expect(other).toContain("bg-card");
    expect(other).not.toContain("bg-secondary");
  });

  it("marks the group invalid and points at the error under the chips", () => {
    const message = "Choisissez l’équipe pour laquelle vous réservez.";
    const markup = render(null, message);
    const fieldset = fieldsetOf(markup);
    const errorId = /aria-describedby="([^"]+)"/.exec(fieldset)?.[1];

    expect(fieldset).toContain('aria-invalid="true"');
    expect(fieldset).toContain('tabindex="-1"');
    expect(errorId).toBeTruthy();
    expect(markup).toContain(`id="${errorId}"`);
    expect(markup).toContain(message);

    const clean = render(null);
    expect(fieldsetOf(clean)).not.toContain("aria-invalid");
    expect(fieldsetOf(clean)).not.toContain("aria-describedby");
  });
});
