import { describe, expect, it } from "vitest";
import { BacklogError, parseBacklog } from "./backlog.ts";

type Fields = {
  heading?: string;
  milestone?: string;
  labels?: string;
  depends?: string;
  criteria?: string;
};

function section({
  heading = "T001 — Build a thing",
  milestone = "1",
  labels = "profile:standard",
  depends = "none",
  criteria = "- [ ] It works.",
}: Fields = {}) {
  return [
    `## ${heading}`,
    "",
    `- milestone: ${milestone}`,
    `- labels: ${labels}`,
    `- depends: ${depends}`,
    "",
    "### Acceptance criteria",
    criteria,
    "",
    "---",
    "",
  ].join("\n");
}

const backlog = (...sections: string[]) =>
  `# Backlog\n\nEach \`## KEY — Title\` section is one task.\n\n${sections.join("\n")}`;

describe("parseBacklog", () => {
  it("reads the fields and keeps the rest as the body", () => {
    const [, task] = parseBacklog(
      backlog(
        section(),
        section({
          heading: "T002 — Use the thing",
          milestone: "3",
          labels: "profile:critical",
          depends: "T001",
          criteria: "- [x] Done.\n- [ ] Not done.\n- labels: stays in the body",
        }),
      ),
    );

    expect(task).toEqual({
      key: "T002",
      title: "Use the thing",
      milestone: 3,
      labels: ["profile:critical"],
      depends: ["T001"],
      body: "### Acceptance criteria\n- [x] Done.\n- [ ] Not done.\n- labels: stays in the body",
      finished: false,
    });
  });

  it("calls a task finished when every criterion is ticked", () => {
    const [task] = parseBacklog(
      backlog(section({ criteria: "- [x] One.\n- [x] Two." })),
    );

    expect(task?.finished).toBe(true);
  });

  it.each([
    ["a heading without a key", { heading: "Notes" }, "Bad task heading"],
    ["an unknown milestone", { milestone: "9" }, "unknown milestone"],
    ["an unknown label", { labels: "profile:huge" }, "unknown label"],
    [
      "two profiles",
      { labels: "profile:light, profile:standard" },
      "exactly one",
    ],
    [
      "a profile on a skipped task",
      { labels: "agent:skip, profile:light" },
      "exactly one",
    ],
    ["no label", { labels: "none" }, "exactly one"],
    ["an unknown dependency", { depends: "T009" }, "unknown dependency T009"],
    ["no criterion", { criteria: "Nothing to check." }, "no acceptance"],
  ])("refuses %s", (_, fields, message) => {
    expect(() => parseBacklog(backlog(section(fields)))).toThrow(message);
  });

  it("refuses a missing field rather than guessing it", () => {
    const text = backlog(section()).replace("- depends: none\n", "");

    expect(() => parseBacklog(text)).toThrow('T001: missing "- depends:"');
  });

  it("refuses a key used twice", () => {
    expect(() => parseBacklog(backlog(section(), section()))).toThrow(
      "used twice",
    );
  });

  it("refuses tasks that depend on each other", () => {
    const text = backlog(
      section({ depends: "T002" }),
      section({ heading: "T002 — Other", depends: "T001" }),
    );

    expect(() => parseBacklog(text)).toThrow("T001 → T002 → T001");
  });

  it("refuses a backlog without a task", () => {
    expect(() => parseBacklog("# Backlog\n")).toThrow(BacklogError);
  });
});
