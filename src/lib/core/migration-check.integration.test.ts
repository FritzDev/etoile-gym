import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";
import { schemaDiffArgs } from "@/lib/core/migration-check";

test("the migrated test database matches prisma/schema.prisma", () => {
  const result = spawnSync("pnpm", [...schemaDiffArgs], {
    env: { ...process.env },
    encoding: "utf8",
  });

  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr).toBe(0);
});
