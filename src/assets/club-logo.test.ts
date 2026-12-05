import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { ICON_COLOUR } from "../app/icon-colour";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

const supplied = read("./club-logo.svg");
const small = read("./club-logo-small.svg");

// Every colour the logo paints with, as lower-case #rrggbb.
function colours(svg: string) {
  return new Set(
    [...svg.matchAll(/(?:fill|stroke)="(#[0-9a-f]{6})"/gi)].map((match) =>
      (match[1] ?? "").toLowerCase(),
    ),
  );
}

// Every <path> in document order, with what an optimization must not change:
// its paint, its id (the star is named) and the number of subpaths its outline
// draws. A truncated or simplified `d` loses subpaths even when the element and
// its colour stay.
type Path = { fill: string; id: string; subpaths: number };

function paths(svg: string): Path[] {
  return [...svg.matchAll(/<path\b([^>]*)>/g)].map((match) => {
    const attributes = match[1] ?? "";
    const d = /\bd="([^"]*)"/.exec(attributes)?.[1] ?? "";
    return {
      fill: (/\bfill="([^"]*)"/i.exec(attributes)?.[1] ?? "").toLowerCase(),
      id: /\bid="([^"]*)"/.exec(attributes)?.[1] ?? "",
      subpaths: (d.match(/[Mm]/g) ?? []).length,
    };
  });
}

describe("the small club logo", () => {
  test("stays below 30 KB on the wire", () => {
    expect(Buffer.byteLength(small)).toBeLessThan(30 * 1024);
    // The file is about 9 KB compressed; a regression there would be invisible
    // under the 30 KB raw bound.
    expect(gzipSync(small).length).toBeLessThan(12 * 1024);
  });

  test("keeps the supplied logo's artwork and star's blue", () => {
    expect(paths(small)).toEqual(paths(supplied));
    expect(colours(small)).toEqual(colours(supplied));

    const star = /<path\b[^>]*\bid="star"[^>]*>/.exec(small)?.[0];
    expect(star).toBeDefined();
    expect(/fill="(#[0-9a-f]{6})"/i.exec(star ?? "")?.[1]?.toLowerCase()).toBe(
      ICON_COLOUR,
    );
  });
});
