// Used by integration and end-to-end tests: relative imports, with extensions.
import type { PrismaClient } from "../../src/generated/prisma/client.ts";
import { startingCategories } from "../../src/lib/catalogue/categories.ts";
import { startingColours } from "../../src/lib/catalogue/colors.ts";

// Empties every table. Refuses any database that is not made for tests.
//
// The 17 starting colours and the four starting categories come back
// afterwards: the migration creates them, and every screen needs them. A test
// that needs another list deletes from it.
export async function emptyDatabase(client: PrismaClient) {
  const [current] = await client.$queryRaw<{ name: string }[]>`
    SELECT current_database()::text AS name`;
  if (!current || !/_(test|e2e)$/.test(current.name)) {
    throw new Error("Only a _test or _e2e database may be emptied.");
  }

  const tables = await client.$queryRaw<{ name: string }[]>`
    SELECT tablename::text AS name FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  if (tables.length > 0) {
    const list = tables.map(({ name }) => `"${name}"`).join(", ");
    // Table names come from the catalogue above, not from a user.
    await client.$executeRawUnsafe(`TRUNCATE TABLE ${list} CASCADE`);
  }
  await client.colour.createMany({
    data: startingColours.map(({ id, name, hex, sortOrder }) => ({
      id,
      name,
      hex,
      sortOrder,
    })),
    skipDuplicates: true,
  });
  await client.articleCategory.createMany({
    data: startingCategories.map(({ id, name, symbol, sortOrder }) => ({
      id,
      name,
      symbol,
      sortOrder,
    })),
    skipDuplicates: true,
  });
}
