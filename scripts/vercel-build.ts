// Vercel's build command (vercel.json, docs/DEPLOYMENT.md). It checks the
// settings, builds the app, then, in production only, applies the committed
// migrations over the direct connection. Any failure exits non-zero, which
// fails the deployment: the live one keeps serving.
//
// Building comes first, so a build that fails leaves the database alone. The
// live deployment then runs briefly on the migrated schema, so a migration
// must keep working with the code before it.
import { spawnSync } from "node:child_process";
import { DeploymentError, deploymentPlan } from "../src/lib/core/deployment.ts";
import { describeError } from "../src/lib/core/log.ts";

// Runs a command and returns its exit status, or 1 when it could not start or
// was stopped by a signal. Errors are described by kind: they can hold values.
function exec(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const name = `${command} ${args.join(" ")}`;
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.error) {
    console.error(`${name} could not start: ${describeError(result.error)}.`);
    return 1;
  }
  if (result.signal) {
    console.error(`${name} was stopped by ${result.signal}.`);
    return 1;
  }
  if (result.status !== 0) {
    console.error(`${name} failed.`);
  }
  return result.status ?? 1;
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const status = exec(command, args, env);
  if (status !== 0) {
    process.exit(status);
  }
}

let plan: ReturnType<typeof deploymentPlan>;
try {
  plan = deploymentPlan(process.env);
} catch (error) {
  // A DeploymentError names variables, never values. Anything else could
  // carry a value: name its kind only.
  console.error(
    error instanceof DeploymentError
      ? error.message
      : `Unexpected ${describeError(error)} while checking settings.`,
  );
  process.exit(1);
}

// Vercel restores node_modules from its cache and then skips install scripts,
// so `postinstall` does not generate the client: src/generated is untracked.
run("pnpm", ["exec", "prisma", "generate"], process.env);
run("pnpm", ["run", "build"], process.env);

if (!plan.migrate) {
  console.log(`No migrations: this is a ${plan.environment} build.`);
  process.exit(0);
}

// prisma7.config.ts reads DATABASE_URL: only this child process sees the
// direct one.
const migrationEnv = {
  ...process.env,
  DATABASE_URL: plan.migrationDatabaseUrl,
};

// Neon suspends an idle database after 5 minutes, and the connection that
// wakes it can fail: the first T004 deployment got P1001 and its redeploy
// worked. A retry is safe: applied migrations are skipped, and a migration
// that really fails is recorded as failed, so every later attempt fails too.
const attempts = 3;
for (let attempt = 1; ; attempt++) {
  console.log(
    `Applying migrations over the direct connection (attempt ${attempt} of ${attempts}).`,
  );
  const status = exec(
    "pnpm",
    ["exec", "prisma", "migrate", "deploy"],
    migrationEnv,
  );
  if (status === 0) {
    break;
  }
  if (attempt === attempts) {
    process.exit(status);
  }
  console.log("Retrying in 10 seconds, in case the database was waking up.");
  await new Promise((resolve) => setTimeout(resolve, 10_000));
}
