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

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.status !== 0) {
    console.error(`${command} ${args.join(" ")} failed.`);
    process.exit(result.status ?? 1);
  }
}

let plan: ReturnType<typeof deploymentPlan>;
try {
  plan = deploymentPlan(process.env);
} catch (error) {
  if (error instanceof DeploymentError) {
    console.error(error.message);
    process.exit(1);
  }
  // Anything else could carry a value: name its kind only.
  console.error(`Unexpected ${(error as Error).name} while checking settings.`);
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

console.log("Applying migrations over the direct connection.");
// prisma7.config.ts reads DATABASE_URL: only this child process sees the
// direct one.
run("pnpm", ["exec", "prisma", "migrate", "deploy"], {
  ...process.env,
  DATABASE_URL: plan.migrationDatabaseUrl,
});
