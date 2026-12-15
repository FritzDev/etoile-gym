// Dependabot bumps the images in compose.yaml only. The workflow names the same
// PostgreSQL and SeaweedFS images by hand, so fail when the two files drift.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// Ignore comments so a note mentioning an image cannot count as a pin.
function activeLines(file: string) {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

const compose = activeLines("compose.yaml");
const workflow = activeLines(".github/workflows/ci.yml");

function onlyReference(
  source: string,
  pattern: RegExp,
  file: string,
  label: string,
) {
  const found = [...source.matchAll(pattern)].map((match) => match[1]);
  expect(
    found,
    `${file} must name the ${label} exactly once (found ${found.length})`,
  ).toHaveLength(1);
  return found[0];
}

const postgres = /^\s+image:\s*(postgres:\S+)\s*$/gm;
const seaweedfs = /(chrislusf\/seaweedfs:\S+)/g;

describe("container images in CI", () => {
  test("the PostgreSQL service matches compose.yaml", () => {
    expect(
      onlyReference(
        workflow,
        postgres,
        ".github/workflows/ci.yml",
        "PostgreSQL image",
      ),
      "The PostgreSQL image in .github/workflows/ci.yml must match compose.yaml",
    ).toBe(
      onlyReference(compose, postgres, "compose.yaml", "PostgreSQL image"),
    );
  });

  test("the SeaweedFS container matches compose.yaml", () => {
    expect(
      onlyReference(
        workflow,
        seaweedfs,
        ".github/workflows/ci.yml",
        "SeaweedFS image",
      ),
      "The SeaweedFS image in .github/workflows/ci.yml must match compose.yaml",
    ).toBe(
      onlyReference(compose, seaweedfs, "compose.yaml", "SeaweedFS image"),
    );
  });
});
