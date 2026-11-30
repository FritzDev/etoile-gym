import { describe, expect, it } from "vitest";
import { createBacklogIssues, type Run } from "./backlog-issues.ts";

const task = (
  key: string,
  { labels = "profile:standard", depends = "none", ticked = false } = {},
) => `## ${key} — Task ${key}

- milestone: ${key.startsWith("H") ? 1 : 2}
- labels: ${labels}
- depends: ${depends}

### Acceptance criteria
- [${ticked ? "x" : " "}] Done.
`;

// T001 is finished. H1 is done by a human, and T003 waits for it.
const BACKLOG = [
  "# Backlog\n",
  task("T001", { ticked: true }),
  task("T002", { depends: "T001" }),
  task("H1", { labels: "agent:skip" }),
  task("T003", { depends: "T002, H1" }),
].join("\n");

type FakeIssue = {
  number: number;
  title: string;
  body: string;
  locked: boolean;
  comments: number;
  user: { login: string } | null;
  pull_request?: object;
  blockedBy: number[];
};

const someIssue = (number: number, title: string, login = "maintainer") => ({
  number,
  title,
  body: "",
  locked: false,
  comments: 0,
  user: { login },
  blockedBy: [],
});

// Stands in for gh and git, with what GitHub would keep between two runs.
function fakeGitHub({
  issues = [] as FakeIssue[],
  labels = [] as string[],
  milestones = [] as string[],
  published = BACKLOG,
  failOn = "",
} = {}) {
  const writes: string[] = [];
  const state = { issues, labels, milestones, writes, failOn };
  // Pages of one item each, to check that every page is read.
  const pages = (items: unknown[]) =>
    JSON.stringify(items.map((item) => [item]));
  const flagValue = (args: string[], flag: string) =>
    args[args.indexOf(flag) + 1] ?? "";

  const run: Run = (command, args, input) => {
    const line = `${command} ${args.join(" ")}`;
    if (state.failOn && line.startsWith(state.failOn)) {
      throw new Error("the command failed");
    }
    if (command === "git") {
      return args[0] === "show" ? published : "";
    }
    const [group, action, third = ""] = args;
    if (group === "api" && action === "user") {
      return "maintainer\n";
    }
    if (group === "api" && action === "--paginate") {
      const path = args.at(-1) ?? "";
      const blocked = /issues\/(\d+)\/dependencies/.exec(path)?.[1];
      if (blocked) {
        const issue = state.issues.find((i) => i.number === Number(blocked));
        return pages((issue?.blockedBy ?? []).map((number) => ({ number })));
      }
      return path.includes("milestones")
        ? pages(state.milestones.map((title) => ({ title })))
        : pages(state.issues);
    }
    if (group === "label" && action === "list") {
      return JSON.stringify(state.labels.map((name) => ({ name })));
    }

    state.writes.push(line);
    if (group === "label") {
      state.labels.push(third);
    } else if (group === "api") {
      const title = args.find((arg) => arg.startsWith("title=")) ?? "";
      state.milestones.push(title.slice("title=".length));
    } else if (action === "create") {
      const number = state.issues.length + 1;
      state.issues.push({
        ...someIssue(number, flagValue(args, "--title")),
        body: input ?? "",
      });
      return `https://github.com/example/example/issues/${number}\n`;
    } else {
      const issue = state.issues.find((i) => i.number === Number(third));
      if (issue && action === "lock") {
        issue.locked = true;
      }
      if (issue && action === "edit") {
        const added = flagValue(args, "--add-blocked-by")
          .split(",")
          .map(Number);
        issue.blockedBy.push(...added);
      }
    }
    return "";
  };
  return { run, state };
}

function sync(
  github: ReturnType<typeof fakeGitHub>,
  apply: boolean,
  backlog = BACKLOG,
) {
  const lines: string[] = [];
  createBacklogIssues({
    run: github.run,
    backlog,
    apply,
    print: (line) => lines.push(line),
  });
  return lines.join("\n");
}

const byKey = (github: ReturnType<typeof fakeGitHub>, key: string) => {
  const issue = github.state.issues.find(
    (i) => i.user?.login === "maintainer" && i.title.startsWith(`${key}: `),
  );
  if (!issue) {
    throw new Error(`no issue for ${key}`);
  }
  return issue;
};

describe("createBacklogIssues", () => {
  it("writes nothing in a dry run, and says what it would do", () => {
    const github = fakeGitHub();

    const output = sync(github, false);

    expect(github.state.writes).toEqual([]);
    expect(output).toContain("Finished, so no issue: T001.");
    expect(output).toContain(
      "Create   T002: Task T002 [Inventory; profile:standard]",
    );
    expect(output).toContain("T003 blocked by T002, H1");
    expect(output).toContain("Before launching T003, close H1");
    expect(output).toContain("nothing was written");
  });

  it("creates locked issues for the unfinished tasks only", () => {
    const github = fakeGitHub();

    sync(github, true);

    expect(github.state.issues.map((issue) => issue.title)).toEqual([
      "T002: Task T002",
      "H1: Task H1",
      "T003: Task T003",
    ]);
    expect(github.state.issues.every((issue) => issue.locked)).toBe(true);
    expect(byKey(github, "T002").body).toBe(
      "### Acceptance criteria\n- [ ] Done.\n",
    );
  });

  it("locks each issue before it creates the next one", () => {
    const github = fakeGitHub();

    sync(github, true);

    const steps = github.state.writes
      .filter((line) => /^gh issue (create|lock)/.test(line))
      .map((line) => line.split(" ")[2]);
    expect(steps).toEqual([
      "create",
      "lock",
      "create",
      "lock",
      "create",
      "lock",
    ]);
  });

  it("links each issue to the unfinished tasks it waits for", () => {
    const github = fakeGitHub();

    sync(github, true);

    // T001 is finished, so T002 waits for nothing.
    expect(byKey(github, "T002").blockedBy).toEqual([]);
    expect(byKey(github, "T003").blockedBy).toEqual([
      byKey(github, "T002").number,
      byKey(github, "H1").number,
    ]);
  });

  it("creates only the labels and milestones that are missing and used", () => {
    const github = fakeGitHub({
      labels: ["agent:skip"],
      milestones: ["Foundation"],
    });

    sync(github, true);

    expect(github.state.labels).toEqual(["agent:skip", "profile:standard"]);
    expect(github.state.milestones).toEqual(["Foundation", "Inventory"]);
  });

  it("does nothing the second time", () => {
    const github = fakeGitHub();
    sync(github, true);
    github.state.writes.length = 0;

    const output = sync(github, true);

    expect(github.state.writes).toEqual([]);
    expect(output).toContain("Exists   #1 T002: Task T002");
    expect(output).not.toContain("Linked");
  });

  it.each(["gh issue lock 2", "gh issue edit"])(
    "continues after a failure at '%s' without a duplicate",
    (failOn) => {
      const github = fakeGitHub({ failOn });
      expect(() => sync(github, true)).toThrow("the command failed");

      github.state.failOn = "";
      sync(github, true);

      expect(github.state.issues).toHaveLength(3);
      expect(github.state.issues.every((issue) => issue.locked)).toBe(true);
      expect(byKey(github, "T003").blockedBy).toHaveLength(2);
    },
  );

  it("adds only the link that is missing", () => {
    const github = fakeGitHub();
    sync(github, true);
    byKey(github, "T003").blockedBy.pop();
    github.state.writes.length = 0;

    sync(github, true);

    expect(github.state.writes).toEqual([
      `gh issue edit ${byKey(github, "T003").number} --add-blocked-by ${byKey(github, "H1").number}`,
    ]);
  });

  it("ignores pull requests and the issues of other people", () => {
    const github = fakeGitHub({
      issues: [
        someIssue(1, "T002: Not the real task", "stranger"),
        { ...someIssue(2, "T003: A pull request"), pull_request: {} },
        { ...someIssue(3, "H1: From a deleted account"), user: null },
      ],
    });

    sync(github, true);

    expect(github.state.issues).toHaveLength(6);
    expect(github.state.issues[0]?.locked).toBe(false);
    expect(byKey(github, "T003").blockedBy).not.toContain(1);
  });

  it("warns when an issue it locks already has comments", () => {
    const github = fakeGitHub({
      issues: [{ ...someIssue(1, "T002: Task T002"), comments: 2 }],
    });

    const output = sync(github, true);

    expect(output).toContain("#1 already has comments (2)");
  });

  it("stops when a task has two issues", () => {
    const github = fakeGitHub({
      issues: [someIssue(1, "T002: One"), someIssue(2, "T002: Two")],
    });

    expect(() => sync(github, true)).toThrow("several issues (#1, #2)");
    expect(github.state.writes).toEqual([]);
  });

  it("creates nothing from a backlog that is not on the main branch", () => {
    const github = fakeGitHub({ published: "# Backlog\n" });

    expect(() => sync(github, true)).toThrow("differs from the one");
    expect(github.state.writes).toEqual([]);
  });

  it("previews a backlog that is not on the main branch yet", () => {
    const github = fakeGitHub({ published: "# Backlog\n" });

    expect(sync(github, false)).toContain("Create   T002");
  });

  it("stops when gh does not say which issue it created", () => {
    const github = fakeGitHub();
    const silent: Run = (command, args, input) => {
      const output = github.run(command, args, input);
      return args[1] === "create" && args[0] === "issue" ? "" : output;
    };

    expect(() => sync({ ...github, run: silent }, true)).toThrow(
      "did not print",
    );
  });

  it("says when no task is finished", () => {
    const backlog = `# Backlog\n\n${task("T002")}`;

    expect(sync(fakeGitHub(), false, backlog)).toContain("no issue: none.");
  });
});
