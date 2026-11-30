// `pnpm admin:create`, run by hand on your computer. Logic: src/lib/accounts/admin-cli.ts.
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import {
  reasonNotToRun,
  runCreateAdmin,
} from "../src/lib/accounts/admin-cli.ts";
import { parseAppUrlEnv, parseDatabaseEnv } from "../src/lib/core/env.ts";
import { describeError } from "../src/lib/core/log.ts";

const reason = reasonNotToRun(process.env, {
  input: Boolean(process.stdin.isTTY),
  output: Boolean(process.stdout.isTTY),
});
if (reason) {
  console.error(reason);
  process.exit(1);
}

// Variables already set, for example to reach another database, win over .env.
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

const { DATABASE_URL } = parseDatabaseEnv(process.env);
const { BETTER_AUTH_URL } = parseAppUrlEnv(process.env);
// Imported late, so nothing connects when the command refuses to run.
const { db } = await import("../src/lib/core/db.ts");

const terminal = createInterface({
  input: process.stdin,
  output: process.stdout,
});

try {
  const done = await runCreateAdmin({
    client: db,
    appUrl: BETTER_AUTH_URL,
    databaseUrl: DATABASE_URL,
    ask: (question) => terminal.question(question),
    // Written directly to the terminal, never through a logger.
    print: (line) => process.stdout.write(`${line}\n`),
  });
  process.exitCode = done ? 0 : 1;
} catch (error) {
  console.error(`The command failed: ${describeError(error)}`);
  process.exitCode = 1;
} finally {
  terminal.close();
  await db.$disconnect();
}
