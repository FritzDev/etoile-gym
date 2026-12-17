// A release pull request skips its CI jobs (docs/DECISIONS.md, 075). GitHub counts
// a skipped job as passed, so a skipped job must never carry a required check name.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
const ruleset = JSON.parse(
  readFileSync(".github/rulesets/main.json", "utf8"),
) as {
  rules: {
    type: string;
    parameters?: { required_status_checks?: { context: string }[] };
  }[];
};

const required = ruleset.rules.flatMap(
  (rule) => rule.parameters?.required_status_checks ?? [],
);

describe("CI on a release pull request", () => {
  test("the main ruleset requires checks", () => {
    expect(required.length).toBeGreaterThan(0);
  });

  test.each(required)("$context is renamed when skipped", ({ context }) => {
    expect(workflow).toContain(
      `&& '${context} (release PR, see push run)' || '${context}' }}`,
    );
  });
});
