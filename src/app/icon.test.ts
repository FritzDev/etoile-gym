import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { ICON_COLOUR } from "./icon-colour";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

const icon = read("./icon.svg");
const logo = read("../assets/club-logo.svg");

// Every colour the icon paints with, as lower-case #rrggbb.
function colours(svg: string) {
  return new Set(
    [...svg.matchAll(/(?:fill|stroke)="(#[0-9a-f]{6})"/gi)].map((match) =>
      (match[1] ?? "").toLowerCase(),
    ),
  );
}

// The star path carries an id, so the icon's blue can be checked against the
// star itself rather than against any colour the logo happens to use.
function starFill() {
  const paths = [...logo.matchAll(/<path\b[^>]*>/g)].map((match) => match[0]);
  const stars = paths.filter((path) => /\bid="star"/.test(path));
  expect(stars).toHaveLength(1);
  return /fill="(#[0-9a-f]{6})"/i.exec(stars[0] ?? "")?.[1]?.toLowerCase();
}

describe("the club icon", () => {
  test("is one star painted in the logo star's blue", () => {
    expect(icon.match(/<path\b/g)).toHaveLength(1);

    expect(starFill()).toBe(ICON_COLOUR);
    expect(colours(icon)).toEqual(new Set([ICON_COLOUR]));
  });
});
