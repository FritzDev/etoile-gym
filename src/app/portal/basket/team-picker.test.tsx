import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TeamPicker } from "./team-picker";

const teams = [
  { id: "a", name: "Poussines" },
  { id: "b", name: "Benjamins" },
];

function render(teamId: string | null) {
  return renderToStaticMarkup(
    <TeamPicker
      teams={teams}
      teamId={teamId}
      pending={false}
      onChange={() => {}}
    />,
  );
}

function ringOf(markup: string, index: number) {
  const rings = [...markup.matchAll(/data-team-ring="true"/g)];
  const start = rings[index]?.index;
  if (start === undefined) {
    throw new Error(`no ring at ${index}`);
  }
  return markup.slice(start, markup.indexOf("</span>", start));
}

function labelOf(markup: string, index: number) {
  const labels = [...markup.matchAll(/<label /g)];
  const start = labels[index]?.index;
  if (start === undefined) {
    throw new Error(`no label at ${index}`);
  }
  return markup.slice(start, markup.indexOf(">", start));
}

describe("TeamPicker", () => {
  it("centres the chosen team's dot in its ring from lg", () => {
    const markup = render("a");
    const chosenRing = ringOf(markup, 0);

    expect(chosenRing).toContain("items-center");
    expect(chosenRing).toContain("justify-center");
    expect(chosenRing).toContain("lg:flex");
    expect(chosenRing).toContain("data-team-dot");
  });

  it("shows the ring only from lg, and leaves the phone chip untouched", () => {
    const markup = render(null);
    const ring = ringOf(markup, 0);

    expect(ring).toContain("hidden");
    expect(ring).toContain("lg:flex");
    expect(ring).not.toContain("data-team-dot");
    expect(markup.match(/type="radio"/g)).toHaveLength(2);
    expect(markup).toContain('value="a"');
    expect(markup).toContain("Poussines");
    expect(markup).toContain("Benjamins");

    const chosen = render("a");
    expect(labelOf(chosen, 0)).toContain("min-h-11");
    expect(labelOf(chosen, 1)).toContain("min-h-11");
    expect(labelOf(chosen, 0)).toContain("bg-primary");
    expect(labelOf(chosen, 0)).toContain("text-primary-foreground");
    expect(labelOf(chosen, 1)).not.toContain("bg-primary");
  });

  it("draws the dot only on the chosen team", () => {
    const markup = render("b");

    expect(ringOf(markup, 0)).not.toContain("data-team-dot");
    expect(ringOf(markup, 1)).toContain("data-team-dot");
    expect(render(null)).not.toContain("data-team-dot");
  });
});
