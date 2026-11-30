// `pnpm issues:create`, run by hand: a dry run, unless --apply is given. Needs
// the GitHub CLI, signed in. Logic: src/lib/backlog-issues.ts.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BacklogError } from "../src/lib/backlog.ts";
import {
  BACKLOG_PATH,
  createBacklogIssues,
  type Run,
} from "../src/lib/backlog-issues.ts";
import { describeError } from "../src/lib/log.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

// gh and git print their own errors.
const run: Run = (command, args, input) =>
  execFileSync(command, args, {
    cwd: root,
    encoding: "utf8",
    input,
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["pipe", "pipe", "inherit"],
  });

// Anything unexpected is refused, so a mistyped option cannot write to GitHub.
const options = process.argv.slice(2);
if (
  options.length > 1 ||
  !["--apply", "--dry-run", undefined].includes(options[0])
) {
  console.error("Usage: pnpm issues:create [--dry-run | --apply]");
  process.exit(1);
}

try {
  createBacklogIssues({
    run,
    backlog: readFileSync(
      new URL(`../${BACKLOG_PATH}`, import.meta.url),
      "utf8",
    ),
    apply: options[0] === "--apply",
    print: (line) => process.stdout.write(`${line}\n`),
  });
} catch (error) {
  console.error(
    error instanceof BacklogError
      ? error.message
      : `Stopped: ${describeError(error)}. Running it again continues.`,
  );
  process.exitCode = 1;
}
