import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

const icon = read("./icon.svg");
const logo = read("../assets/club-logo.svg");

// Every colour the logo paints with, as lower-case #rrggbb.
function colours(svg: string) {
  return new Set(
    [...svg.matchAll(/(?:fill|stroke)="(#[0-9a-f]{6})"/gi)].map((match) =>
      (match[1] ?? "").toLowerCase(),
    ),
  );
}

describe("the club icon", () => {
  test("is one star painted in one of the logo's blues", () => {
    expect(icon.match(/<path\b/g)).toHaveLength(1);

    const iconColours = colours(icon);
    expect([...iconColours]).toHaveLength(1);
    for (const colour of iconColours) {
      expect(colours(logo), colour).toContain(colour);
    }
  });
});
