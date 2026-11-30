// Reads docs/backlog/BACKLOG.md, whose introduction describes the format. It
// refuses whatever it does not understand: a task read wrongly would become a
// wrong issue, or lose a dependency (docs/lessons-learned.md, L2).
// Also loaded by scripts run with Node.

export const MILESTONES: Record<
  number,
  { title: string; description: string }
> = {
  1: {
    title: "Foundation",
    description: "Tooling, sign-in, coach accounts, first deployment.",
  },
  2: {
    title: "Inventory",
    description: "Data model, catalogue admin, photos, PDF import, catalogue.",
  },
  3: {
    title: "Booking and loans",
    description: "Booking window, reservations, basket, checkout, returns.",
  },
  4: {
    title: "Launch",
    description: "Backups, load test, user guide, rehearsal.",
  },
};

export const SKIP_LABEL = "agent:skip";

export const LABELS: Record<string, { color: string; description: string }> = {
  "profile:light": {
    color: "c5def5",
    description: "fritz-factory profile for small, mechanical work",
  },
  "profile:standard": {
    color: "5319e7",
    description: "fritz-factory profile for normal work",
  },
  "profile:critical": {
    color: "b60205",
    description: "fritz-factory profile for complex or security-sensitive work",
  },
  [SKIP_LABEL]: {
    color: "000000",
    description: "Done outside fritz-factory",
  },
};

export type Task = {
  key: string;
  title: string;
  milestone: number;
  labels: string[];
  depends: string[];
  body: string;
  // Every criterion is ticked: the task gets no issue.
  finished: boolean;
};

export class BacklogError extends Error {
  override name = "BacklogError";
}

const list = (value: string) =>
  value === "none"
    ? []
    : value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

function parseSection(section: string): Task {
  const [heading = "", ...lines] = section.split("\n");
  const [, key, title] = /^([A-Z]\d+) — (.+)$/.exec(heading.trim()) ?? [];
  if (!key || !title) {
    throw new BacklogError(`Bad task heading: "## ${heading}"`);
  }

  const fields = new Map<string, string>();
  const bodyLines: string[] = [];
  let inBody = false;
  for (const line of lines) {
    const [, name, value] =
      /^- (milestone|labels|depends): (.*)$/.exec(line) ?? [];
    if (!inBody && name && value !== undefined) {
      fields.set(name, value.trim());
    } else {
      inBody ||= line.trim() !== "";
      bodyLines.push(line);
    }
  }
  const field = (name: string) => {
    const value = fields.get(name);
    if (!value) {
      throw new BacklogError(`${key}: missing "- ${name}:"`);
    }
    return value;
  };

  const milestone = Number(field("milestone"));
  if (!MILESTONES[milestone]) {
    throw new BacklogError(`${key}: unknown milestone`);
  }

  const labels = list(field("labels"));
  const unknown = labels.find((label) => !LABELS[label]);
  if (unknown) {
    throw new BacklogError(`${key}: unknown label ${unknown}`);
  }
  const choices = labels.filter(
    (label) => label === SKIP_LABEL || label.startsWith("profile:"),
  );
  if (choices.length !== 1) {
    throw new BacklogError(
      `${key}: needs exactly one profile label, or ${SKIP_LABEL}`,
    );
  }

  const body = bodyLines
    .join("\n")
    .trim()
    .replace(/\n+---$/, "")
    .trim();
  const criteria = body.match(/^- \[[ x]\] /gm) ?? [];
  if (criteria.length === 0) {
    throw new BacklogError(`${key}: no acceptance criteria`);
  }

  return {
    key,
    title: title.trim(),
    milestone,
    labels,
    depends: list(field("depends")),
    body,
    finished: criteria.every((criterion) => criterion.startsWith("- [x]")),
  };
}

function checkDependencies(tasks: Task[]) {
  const byKey = new Map(tasks.map((task) => [task.key, task]));
  const checked = new Set<string>();
  const visit = (task: Task, path: string[]) => {
    if (path.includes(task.key)) {
      throw new BacklogError(
        `Tasks depend on each other: ${[...path, task.key].join(" → ")}`,
      );
    }
    if (checked.has(task.key)) {
      return;
    }
    for (const key of task.depends) {
      const dependency = byKey.get(key);
      if (!dependency) {
        throw new BacklogError(`${task.key}: unknown dependency ${key}`);
      }
      visit(dependency, [...path, task.key]);
    }
    checked.add(task.key);
  };
  for (const task of tasks) {
    visit(task, []);
  }
}

export function parseBacklog(text: string): Task[] {
  const tasks = text.split(/^## /m).slice(1).map(parseSection);
  if (tasks.length === 0) {
    throw new BacklogError("No task found in the backlog.");
  }
  const keys = tasks.map((task) => task.key);
  const twice = keys.find((key, index) => keys.indexOf(key) !== index);
  if (twice) {
    throw new BacklogError(`${twice}: the key is used twice`);
  }
  checkDependencies(tasks);
  return tasks;
}
