// `pnpm db:seed`: invented data for development. It must never reach a real
// database, so it refuses whenever it cannot be sure (docs/lessons-learned.md,
// L2). It only inserts: it never changes or deletes a row.
// Also loaded by scripts run with Node: relative imports, with their extension.
import { PrismaPg } from "@prisma/adapter-pg";
import { type Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { startingColourIds } from "../catalogue/colors.ts";
import { seedCoaches, seedCostumes, seedTeams } from "./seed-data.ts";

// The comment `pnpm db:up` puts on the local database
// (scripts/mark-local-database.sh).
export const LOCAL_DATABASE_MARKER = "etoile-gym:local-development";

type Environment = Record<string, string | undefined>;

const HOSTED_OR_CI = ["VERCEL", "VERCEL_ENV", "CI", "GITHUB_ACTIONS"];
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

// The first of three checks. Why this environment is refused, or null.
export function seedEnvironmentRefusal(env: Environment) {
  if (env.NODE_ENV === "production") {
    return "The seed never runs when NODE_ENV is production.";
  }
  // Refused even when empty: the variable alone says where this is running.
  const variable = HOSTED_OR_CI.find((name) => env[name] !== undefined);
  return variable
    ? `The seed never runs when ${variable} is set: it is for your own computer.`
    : null;
}

// The second check. It returns the parts the client is built from, so that what
// was checked is what gets connected to. A driver can read another host from a
// connection string than `URL` does, for example from "?host=".
// The messages never quote the address: it holds a password, and a badly
// written one can put part of it where the host or database should be.
export function localDatabaseTarget(databaseUrl: string | undefined) {
  const refused = (reason: string) => ({
    status: "refused" as const,
    reason,
  });
  if (!databaseUrl) {
    return refused("DATABASE_URL is missing.");
  }
  if (/[?#]/.test(databaseUrl)) {
    return refused(
      "DATABASE_URL must have no query string or fragment: they can change where it connects.",
    );
  }
  try {
    const url = new URL(databaseUrl);
    if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
      return refused("DATABASE_URL must be a postgresql:// address.");
    }
    if (!LOCAL_HOSTS.has(url.hostname)) {
      return refused(
        "DATABASE_URL must point to this computer: localhost, 127.0.0.1 or [::1].",
      );
    }
    const user = decodeURIComponent(url.username);
    const database = decodeURIComponent(url.pathname.slice(1));
    // The driver would replace an empty or zero part with a PG* variable.
    const port = url.port === "" ? 5432 : Number(url.port);
    if (!user || !database || database.includes("/") || port === 0) {
      return refused(
        "DATABASE_URL must name a user and one database, on a port above 0.",
      );
    }
    return {
      status: "local" as const,
      target: {
        host: url.hostname.replace(/^\[(.*)\]$/, "$1"),
        port,
        user,
        password: decodeURIComponent(url.password),
        database,
      },
    };
  } catch {
    return refused("DATABASE_URL cannot be read.");
  }
}

async function insertMissingRows(transaction: Prisma.TransactionClient) {
  // `skipDuplicates` leaves an existing row alone, whether its id, a coach's
  // email or a model's label is already there.
  const coaches = await transaction.user.createMany({
    data: seedCoaches,
    skipDuplicates: true,
  });
  // A team an admin renamed stays as it is, and so do its coaches: only a team
  // this run creates gets its seeded coaches.
  const existingTeams = await transaction.team.findMany({
    where: { id: { in: seedTeams.map(({ id }) => id) } },
    select: { id: true },
  });
  const existingTeamIds = new Set(existingTeams.map(({ id }) => id));
  const teams = await transaction.team.createMany({
    data: seedTeams.map(({ id, name }) => ({ id, name })),
    skipDuplicates: true,
  });
  let teamLinks = 0;
  for (const team of seedTeams) {
    if (existingTeamIds.has(team.id)) {
      continue;
    }
    await transaction.team.update({
      where: { id: team.id },
      data: { coaches: { connect: team.coachIds.map((id) => ({ id })) } },
    });
    teamLinks += team.coachIds.length;
  }
  const models = await transaction.costumeModel.createMany({
    data: seedCostumes.map(({ id, name, category }) => ({
      id,
      name,
      category,
    })),
    skipDuplicates: true,
  });
  const variantRows = seedCostumes.flatMap((model) =>
    model.variants.map(({ colors: _colors, ...variant }) => ({
      ...variant,
      costumeModelId: model.id,
      availableQty: variant.totalQty,
    })),
  );
  const variants = await transaction.variant.createMany({
    data: variantRows,
    skipDuplicates: true,
  });
  // A colour row points at a seed variant and a starting colour that this
  // database has. The migration creates the colours; the seed never does. On a
  // database seeded before colours existed, the variant rows are there but
  // their colours are not: this run inserts only those rows and leaves
  // everything else alone.
  const seedVariantIds = new Set(variantRows.map(({ id }) => id));
  const present = await transaction.variant.findMany({
    where: { id: { in: [...seedVariantIds] } },
    select: { id: true },
  });
  const presentIds = new Set(present.map(({ id }) => id));
  // A variant that already has a colour was coloured here or by an admin. The
  // rows are only added to variants that have none, so an admin's change stands
  // instead of coming back beside the seed's colour.
  const coloured = await transaction.variantColor.findMany({
    where: { variantId: { in: [...presentIds] } },
    select: { variantId: true },
    distinct: ["variantId"],
  });
  const colouredIds = new Set(coloured.map(({ variantId }) => variantId));
  const variantColors = await transaction.variantColor.createMany({
    data: seedCostumes.flatMap((model) =>
      model.variants.flatMap((variant) =>
        presentIds.has(variant.id) && !colouredIds.has(variant.id)
          ? variant.colors.map((key) => ({
              variantId: variant.id,
              colourId: startingColourIds[key],
            }))
          : [],
      ),
    ),
    skipDuplicates: true,
  });
  return {
    coaches: coaches.count,
    teams: teams.count,
    teamLinks,
    models: models.count,
    variants: variants.count,
    variantColors: variantColors.count,
  };
}

// The third check, kept with the writes so that no caller can skip it: the
// database itself must say it is a local one. An SSH tunnel or a proxy also
// looks like localhost, and only this tells them apart.
export function seedDatabase(client: PrismaClient) {
  return client.$transaction(async (transaction) => {
    const [row] = await transaction.$queryRaw<{ marker: string | null }[]>`
      SELECT shobj_description(oid, 'pg_database') AS marker
      FROM pg_database WHERE datname = current_database()`;
    if (row?.marker !== LOCAL_DATABASE_MARKER) {
      return {
        status: "refused" as const,
        reason:
          "This database is not marked as the local development one. `pnpm db:up` marks the database of the local Docker setup.",
      };
    }
    return {
      status: "seeded" as const,
      added: await insertMissingRows(transaction),
    };
  });
}

export async function runSeed({
  env,
  print,
}: {
  env: Environment;
  print: (line: string) => void;
}) {
  const refuse = (reason: string) => {
    print(`Nothing was written. ${reason}`);
    return false;
  };

  const environmentRefusal = seedEnvironmentRefusal(env);
  if (environmentRefusal) {
    return refuse(environmentRefusal);
  }
  const address = localDatabaseTarget(env.DATABASE_URL);
  if (address.status === "refused") {
    return refuse(address.reason);
  }

  const client = new PrismaClient({ adapter: new PrismaPg(address.target) });
  try {
    const result = await seedDatabase(client);
    if (result.status === "refused") {
      return refuse(result.reason);
    }
    const { coaches, teams, teamLinks, models, variants, variantColors } =
      result.added;
    print(
      `Added ${coaches} coaches, ${teams} teams with ${teamLinks} team links, ${models} costume models, ${variants} variants and ${variantColors} colours. Rows already there were left as they are.`,
    );
    return true;
  } finally {
    await client.$disconnect();
  }
}
