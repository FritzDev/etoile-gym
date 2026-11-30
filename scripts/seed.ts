// `pnpm db:seed`, run by hand on your computer. Logic: src/lib/seed/seed.ts.
import { existsSync } from "node:fs";
import { describeError } from "../src/lib/core/log.ts";
import { runSeed } from "../src/lib/seed/seed.ts";

// Variables already set win over .env. The seed checks what results from both.
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

try {
  const done = await runSeed({
    env: process.env,
    print: (line) => process.stdout.write(`${line}\n`),
  });
  process.exitCode = done ? 0 : 1;
} catch (error) {
  console.error(`The seed failed: ${describeError(error)}`);
  process.exitCode = 1;
}
