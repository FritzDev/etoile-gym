// Used by integration and end-to-end tests: relative imports, with extensions.
import type { PrismaClient } from "../../src/generated/prisma/client.ts";

// Empties every table. Refuses any database that is not made for tests.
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
}
