// The ranges added to the age list move the position of every age from 9 up
// (docs/DECISIONS.md, 072). The test database is migrated while empty, so this
// runs the migration's own update, between its markers, on rows ordered the way
// the previous release stored them.
import { readFileSync } from "node:fs";
import { beforeEach, expect, test } from "vitest";
import { ageValues, sizeValueRank } from "@/lib/catalogue/sizes";
import { db } from "@/lib/core/db";
import { createVariant } from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

const migration = readFileSync(
  new URL(
    "../../../prisma/migrations/20261216000000_sizes_none_and_ranges/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

function reorderSql() {
  const start = "-- --- reorder:start";
  const from = migration.indexOf(start);
  const to = migration.indexOf("-- --- reorder:end");
  if (from < 0 || to < from) {
    throw new Error("The migration's reorder markers are missing.");
  }
  // The table was called "Variant" when this migration ran (078).
  return migration
    .slice(from + start.length, to)
    .replaceAll('"Variant"', '"ArticleVariant"')
    .trim();
}

beforeEach(async () => {
  await emptyDatabase(db);
});

test("moves a default order to the new position and keeps a typed one", async () => {
  // The list before the ranges: the single years only.
  const years = ageValues.filter((value) => !value.includes("-"));
  const defaults = [];
  for (const [oldRank, sizeValue] of years.entries()) {
    defaults.push(
      await createVariant(db, {
        sizeType: "AGE",
        sizeValue,
        sortOrder: oldRank,
      }),
    );
  }
  const typed = await createVariant(db, {
    sizeType: "AGE",
    sizeValue: "11",
    sortOrder: 40,
  });
  const number = await createVariant(db, {
    sizeType: "NUMBER",
    sizeValue: "34",
    sortOrder: 7,
  });

  await db.$executeRawUnsafe(reorderSql());

  const stored = new Map(
    (await db.variant.findMany()).map((row) => [row.id, row.sortOrder]),
  );
  expect(defaults.map(({ id }) => stored.get(id))).toEqual(
    years.map((value) => sizeValueRank("AGE", value)),
  );
  expect(stored.get(typed.id)).toBe(40);
  expect(stored.get(number.id)).toBe(7);
});
