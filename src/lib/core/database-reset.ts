// Drops and recreates a schema before a test run migrates it. The test
// databases are shared with every worktree, and `prisma migrate deploy` keeps
// what another branch's migration left there, so the run must start empty.
// It lives here, not in the scripts, so tests and the coverage threshold see it.
import { escapeIdentifier } from "pg";

type Queryable = {
  query: (text: string) => Promise<unknown>;
};

// The schema name comes from the caller (a test connection URL or a scratch
// name a test made), never from a user. Escaping still keeps it one identifier.
export async function resetSchema(client: Queryable, schema: string) {
  await client.query(
    `DROP SCHEMA IF EXISTS ${escapeIdentifier(schema)} CASCADE`,
  );
  await client.query(`CREATE SCHEMA ${escapeIdentifier(schema)}`);
}
