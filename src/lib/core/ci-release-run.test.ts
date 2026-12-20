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

const isReleasePr =
  "github.event_name == 'pull_request' && github.head_ref == 'dev' && github.base_ref == 'main' && github.event.pull_request.head.repo.full_name == github.repository";
const isNotReleasePr =
  "github.event_name != 'pull_request' || github.head_ref != 'dev' || github.base_ref != 'main' || github.event.pull_request.head.repo.full_name != github.repository";

// One text block per job: each starts at a key indented by two spaces.
const jobs = workflow
  .slice(workflow.indexOf("\njobs:\n"))
  .split(/^ {2}(?=\S)/m);

// The value of a job's own `if`, on one line or folded onto the next.
function condition(job: string) {
  const match = job.match(/^ {4}if: (.*)(?:\n {6}(.*))?$/m);
  if (!match) return undefined;
  const [, first, folded] = match;
  return first.endsWith(">-") ? `${first} ${folded}` : first;
}

const skips = [
  `&unless-release-pr >- ${isNotReleasePr}`,
  "*unless-release-pr",
  // The end-to-end gate must also run when a shard failed.
  `>- always() && (${isNotReleasePr})`,
];

describe("CI on a release pull request", () => {
  test("the main ruleset requires checks", () => {
    expect(required.length).toBeGreaterThan(0);
  });

  test.each(required)("$context is renamed when skipped", ({ context }) => {
    const name = `    name: \${{ ${isReleasePr} && '${context} (release PR, see push run)' || '${context}' }}\n`;
    const named = jobs.filter((job) => job.includes(name));

    expect(named).toHaveLength(1);
    expect(skips).toContain(condition(named[0]));
  });

  test("the end-to-end shards are skipped too", () => {
    const shards = jobs.find((job) => job.startsWith("e2e:"));

    expect(condition(shards ?? "")).toBe("*unless-release-pr");
  });
});
