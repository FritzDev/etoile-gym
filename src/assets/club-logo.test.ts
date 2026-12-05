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

function pathCount(svg: string) {
  return svg.match(/<path\b/g)?.length;
}

describe("the small club logo", () => {
  test("stays below 30 KB on the wire", () => {
    expect(Buffer.byteLength(small)).toBeLessThan(30 * 1024);
    expect(gzipSync(small).length).toBeLessThan(30 * 1024);
  });

  test("keeps the supplied logo's artwork and star's blue", () => {
    expect(pathCount(small)).toBe(pathCount(supplied));
    expect(colours(small)).toEqual(colours(supplied));

    const star = /<path\b[^>]*\bid="star"[^>]*>/.exec(small)?.[0];
    expect(star).toBeDefined();
    expect(/fill="(#[0-9a-f]{6})"/i.exec(star ?? "")?.[1]?.toLowerCase()).toBe(
      ICON_COLOUR,
    );
  });
});
