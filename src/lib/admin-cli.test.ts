import { spawnSync } from "node:child_process";
import { describe, expect, test } from "vitest";
import { describeDatabase, reasonNotToRun } from "@/lib/admin-cli";

const terminal = { input: true, output: true };

describe("reasonNotToRun", () => {
  test("allows a person at a terminal", () => {
    expect(reasonNotToRun({}, terminal)).toBeNull();
  });

  test.each([{ CI: "true" }, { CI: "1" }, { GITHUB_ACTIONS: "true" }])(
    "refuses CI, even with a terminal: %j",
    (env) => {
      expect(reasonNotToRun(env, terminal)).toContain("never runs in CI");
    },
  );

  test.each([
    { input: false, output: true },
    { input: true, output: false },
  ])("refuses piped input or output: %j", (isTerminal) => {
    expect(reasonNotToRun({}, isTerminal)).toContain("interactive terminal");
  });
});

describe("describeDatabase", () => {
  test("shows the server and database, never the credentials", () => {
    expect(
      describeDatabase(
        "postgresql://some-user:some-password@db.invalid:6543/portal?sslmode=require",
      ),
    ).toBe("db.invalid:6543/portal");
  });
});

// The real command, as Node runs it. Its output is captured here, so it is not
// a terminal.
describe("pnpm admin:create", () => {
  function run(env: Record<string, string>) {
    const parent: Record<string, string | undefined> = { ...process.env };
    delete parent.CI;
    delete parent.GITHUB_ACTIONS;
    return spawnSync(process.execPath, ["scripts/create-admin.ts"], {
      env: { ...parent, NODE_ENV: "test", ...env },
      encoding: "utf8",
      input: "admin@example.com\nAdmin Exemple\nyes\n",
    });
  }

  test("refuses to run in CI", () => {
    const result = run({ CI: "true" });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("never runs in CI");
    expect(result.stdout).toBe("");
  });

  test("refuses to run when its output is captured", () => {
    const result = run({});

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("interactive terminal");
    expect(result.stdout).toBe("");
  });
});
