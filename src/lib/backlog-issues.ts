// Creates the GitHub issues of the backlog (docs/DECISIONS.md, 029). It only
// adds what is missing: issues, "blocked by" links and conversation locks, with
// their labels and milestones. It never edits the text of an issue.
// Also loaded by scripts run with Node: relative imports, with their extension.
import { z } from "zod";
import {
  BacklogError,
  LABELS,
  MILESTONES,
  parseBacklog,
  SKIP_LABEL,
  type Task,
} from "./backlog.ts";

export const BACKLOG_PATH = "docs/backlog/BACKLOG.md";

// Runs a command and returns what it printed. It throws when the command fails.
export type Run = (
  command: "gh" | "git",
  args: string[],
  input?: string,
) => string;

type Options = {
  run: Run;
  backlog: string;
  // Without it, nothing is written: the run only says what it would do.
  apply: boolean;
  print: (line: string) => void;
};

const issueSchema = z.object({
  number: z.number(),
  title: z.string(),
  locked: z.boolean(),
  comments: z.number(),
  user: z.object({ login: z.string() }).nullable(),
  // The issues endpoint of GitHub lists pull requests too.
  pull_request: z.unknown().optional(),
});
type Issue = z.infer<typeof issueSchema>;

// Every page of a list of the GitHub API.
function readAll<Item>(run: Run, path: string, item: z.ZodType<Item>) {
  const pages = run("gh", ["api", "--paginate", "--slurp", path]);
  return z.array(z.array(item)).parse(JSON.parse(pages)).flat();
}

const issueTitle = (task: Task) => `${task.key}: ${task.title}`;

// The issue of each task that already has one. The repository is public: anyone
// can open an issue titled like a task, so only the issues of the person running
// this count.
function findIssues(run: Run, tasks: Task[]) {
  const me = run("gh", ["api", "user", "--jq", ".login"]).trim();
  const mine = readAll(
    run,
    "repos/{owner}/{repo}/issues?state=all&per_page=100",
    issueSchema,
  ).filter((issue) => !issue.pull_request && issue.user?.login === me);

  const found = new Map<string, Issue>();
  for (const task of tasks) {
    const matches = mine.filter((issue) =>
      issue.title.startsWith(`${task.key}: `),
    );
    if (matches.length > 1) {
      const numbers = matches.map((issue) => `#${issue.number}`).join(", ");
      throw new BacklogError(
        `${task.key} has several issues (${numbers}): keep one, and take the key out of the other titles.`,
      );
    }
    const [match] = matches;
    if (match) {
      found.set(task.key, match);
    }
  }
  return found;
}

// Agents read the backlog's documents from the main branch, so issues are only
// created from the backlog that is there.
function requirePublishedBacklog(run: Run, backlog: string) {
  run("git", ["fetch", "--quiet", "origin", "main"]);
  const published = run("git", ["show", `origin/main:${BACKLOG_PATH}`]);
  if (published.trimEnd() !== backlog.trimEnd()) {
    throw new BacklogError(
      `${BACKLOG_PATH} differs from the one on origin/main: merge your changes, or update this checkout, first.`,
    );
  }
}

function addMissingLabels(run: Run, tasks: Task[]) {
  const existing = z
    .array(z.object({ name: z.string() }))
    .parse(
      JSON.parse(
        run("gh", ["label", "list", "--limit", "500", "--json", "name"]),
      ),
    )
    .map((label) => label.name);
  const needed = new Set(tasks.flatMap((task) => task.labels));
  for (const [name, { color, description }] of Object.entries(LABELS)) {
    if (needed.has(name) && !existing.includes(name)) {
      run("gh", [
        "label",
        "create",
        name,
        "--color",
        color,
        "--description",
        description,
      ]);
    }
  }
}

function addMissingMilestones(run: Run, tasks: Task[]) {
  const existing = readAll(
    run,
    "repos/{owner}/{repo}/milestones?state=all&per_page=100",
    z.object({ title: z.string() }),
  ).map((milestone) => milestone.title);
  const needed = new Set(tasks.map((task) => task.milestone));
  for (const [number, { title, description }] of Object.entries(MILESTONES)) {
    if (needed.has(Number(number)) && !existing.includes(title)) {
      run("gh", [
        "api",
        "--method",
        "POST",
        "repos/{owner}/{repo}/milestones",
        "--raw-field",
        `title=${title}`,
        "--raw-field",
        `description=${description}`,
      ]);
    }
  }
}

// A locked conversation takes comments from people with write access only. The
// factory hands every comment of an issue to its agents.
function lock(run: Run, number: number) {
  run("gh", ["issue", "lock", String(number)]);
}

function createIssue(run: Run, task: Task): Issue {
  const milestone = MILESTONES[task.milestone]?.title ?? "";
  const output = run(
    "gh",
    [
      "issue",
      "create",
      "--title",
      issueTitle(task),
      "--body-file",
      "-",
      "--milestone",
      milestone,
      ...task.labels.flatMap((label) => ["--label", label]),
    ],
    `${task.body}\n`,
  );
  const number = Number(/\/issues\/(\d+)\s*$/.exec(output)?.[1]);
  if (!number) {
    throw new BacklogError(
      `${task.key}: gh did not print the new issue's address. Check GitHub, then run again.`,
    );
  }
  return {
    number,
    title: issueTitle(task),
    locked: false,
    comments: 0,
    user: null,
  };
}

// The unfinished tasks a task waits for. A finished one has nothing to wait for.
const blockersOf = (task: Task, open: Map<string, Task>) =>
  task.depends.flatMap((key) => open.get(key) ?? []);

function linkedBlockers(run: Run, number: number) {
  return readAll(
    run,
    `repos/{owner}/{repo}/issues/${number}/dependencies/blocked_by?per_page=100`,
    z.object({ number: z.number() }),
  ).map((blocker) => blocker.number);
}

export function createBacklogIssues({ run, backlog, apply, print }: Options) {
  const tasks = parseBacklog(backlog);
  const open = new Map(
    tasks.filter((task) => !task.finished).map((task) => [task.key, task]),
  );
  const todo = [...open.values()];
  if (apply) {
    requirePublishedBacklog(run, backlog);
  }
  const issues = findIssues(run, todo);
  const finished = tasks
    .filter((task) => task.finished)
    .map((task) => task.key);
  print(
    `${tasks.length} tasks. Finished, so no issue: ${finished.join(", ") || "none"}.`,
  );

  if (apply) {
    const missing = todo.filter((task) => !issues.has(task.key));
    addMissingLabels(run, missing);
    addMissingMilestones(run, missing);
  }

  // Every issue first: a link needs both of its ends.
  const created = new Set<string>();
  for (const task of todo) {
    let issue = issues.get(task.key);
    if (issue) {
      print(`Exists   #${issue.number} ${issueTitle(task)}`);
    } else if (apply) {
      issue = createIssue(run, task);
      issues.set(task.key, issue);
      created.add(task.key);
      print(`Created  #${issue.number} ${issueTitle(task)}`);
    } else {
      const milestone = MILESTONES[task.milestone]?.title;
      print(
        `Create   ${issueTitle(task)} [${milestone}; ${task.labels.join(", ")}]`,
      );
    }
    if (issue && !issue.locked) {
      if (apply) {
        lock(run, issue.number);
      }
      print(`  ${apply ? "Locked" : "Lock"} #${issue.number}`);
    }
    if (issue && !issue.locked && issue.comments > 0) {
      print(
        `  Warning: #${issue.number} already has comments (${issue.comments}). Read them before launching it.`,
      );
    }
  }

  for (const task of todo) {
    const blockers = blockersOf(task, open);
    if (blockers.length === 0) {
      continue;
    }
    const issue = issues.get(task.key);
    // A new issue has no link yet, so there is nothing to read.
    const linked =
      issue && !created.has(task.key) ? linkedBlockers(run, issue.number) : [];
    const missing = blockers.filter((blocker) => {
      const number = issues.get(blocker.key)?.number;
      return number === undefined || !linked.includes(number);
    });
    if (missing.length === 0) {
      continue;
    }
    if (apply && issue) {
      // Every task has an issue by now.
      const numbers = missing.map((blocker) => issues.get(blocker.key)?.number);
      run("gh", [
        "issue",
        "edit",
        String(issue.number),
        "--add-blocked-by",
        numbers.join(","),
      ]);
    }
    const keys = missing.map((blocker) => blocker.key).join(", ");
    print(`${apply ? "Linked " : "Link   "}  ${task.key} blocked by ${keys}`);
  }

  // The factory only warns about these, so say it before the first launch.
  for (const task of todo) {
    const outside = blockersOf(task, open).filter((blocker) =>
      blocker.labels.includes(SKIP_LABEL),
    );
    if (!task.labels.includes(SKIP_LABEL) && outside.length > 0) {
      const keys = outside.map((blocker) => blocker.key).join(", ");
      print(
        `Before launching ${task.key}, close ${keys}: done outside the factory.`,
      );
    }
  }

  if (!apply) {
    print("Dry run: nothing was written. Add --apply to do it.");
  }
}
