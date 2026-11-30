// The `pnpm admin:create` command. Loaded by Node: relative imports, with their
// extension.
import { isIPv6 } from "node:net";
import { Client } from "pg";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { ACTIVATION_LINK_DAYS } from "../auth/activation-link.ts";
import { emailSchema, nameSchema } from "../auth/auth-schemas.ts";
import {
  createFirstAdminLink,
  planFirstAdmin,
  type Refusal,
} from "./first-admin.ts";

// The activation link is printed for the person at the keyboard, and must never
// end up in a log. CI logs are public, and piped or redirected output is how a
// command's output usually reaches a file or a log.
export function reasonNotToRun(
  env: Record<string, string | undefined>,
  isTerminal: { input: boolean; output: boolean },
) {
  if (env.CI || env.GITHUB_ACTIONS) {
    return "This command never runs in CI: it prints an activation link.";
  }
  if (!isTerminal.input || !isTerminal.output) {
    return "This command needs an interactive terminal: it prints an activation link, so its output cannot be piped or redirected.";
  }
  return null;
}

// Where the data goes, without the user name or password, or null when that
// cannot be shown. The driver reads an address in its own way: "?host=" and
// "?port=" win over the server named before the path, and PGPORT can set the
// port. So the driver is asked, with the address src/lib/core/db.ts gives it. Making
// a client does not connect.
export function describeDatabase(databaseUrl: string) {
  const { pathname, search, hash } = new URL(databaseUrl);
  // Without a database in the path, the driver takes PGDATABASE or the user
  // name. An unencoded "/", "?" or "#" in a password ends the server part early,
  // and the "@" that follows shows that what comes next may be the password.
  if (pathname.length <= 1 || `${pathname}${search}${hash}`.includes("@")) {
    return null;
  }
  const { host, port, database } = new Client({
    connectionString: databaseUrl,
  });
  const server = isIPv6(host) ? `[${host}]` : host;
  // Encodes spaces and control characters: a decoded carriage return could
  // otherwise overwrite the line with another server.
  return `${server}:${port}/${database}`.replace(
    /[\p{C}\p{Z}]/gu,
    encodeURIComponent,
  );
}

const refusals: Record<Refusal, string> = {
  "admin-exists":
    "An admin already exists. Other accounts are managed in the app. To get a new link for an admin, enter that admin's email.",
  "not-an-admin": "This email belongs to a coach account.",
  deactivated: "This account is deactivated.",
};

export async function runCreateAdmin({
  client,
  appUrl,
  databaseUrl,
  ask,
  print,
}: {
  client: PrismaClient;
  appUrl: string;
  databaseUrl: string;
  ask: (question: string) => Promise<string>;
  print: (line: string) => void;
}) {
  print(`App:      ${appUrl}`);
  const database = describeDatabase(databaseUrl);
  if (database === null) {
    print(
      'DATABASE_URL cannot be shown safely. It must name its database after the server, and any "@" after the server must be written %40, as must special characters in the password. Nothing changed.',
    );
    return false;
  }
  print(`Database: ${database}`);

  const email = emailSchema.safeParse(await ask("Email: "));
  if (!email.success) {
    print("This is not a valid email address.");
    return false;
  }

  const plan = await planFirstAdmin(client, email.data);
  if (plan.action === "refuse") {
    print(refusals[plan.reason]);
    return false;
  }

  let name = "";
  if (plan.action === "create") {
    const parsed = nameSchema.safeParse(await ask("Name: "));
    if (!parsed.success) {
      print("The name must have 1 to 100 characters.");
      return false;
    }
    name = parsed.data;
    print(`This creates the first admin, ${email.data}.`);
  } else {
    print(
      `This admin already exists. A new link replaces any unused one; using it replaces the password.`,
    );
  }

  const answer = await ask('Type "yes" to continue: ');
  if (answer.trim() !== "yes") {
    print("Cancelled. Nothing changed.");
    return false;
  }

  const result = await createFirstAdminLink(client, {
    email: email.data,
    name,
    appUrl,
  });
  if (result.status === "refused") {
    print(refusals[result.reason]);
    return false;
  }

  print("");
  print(
    `Activation link, valid ${ACTIVATION_LINK_DAYS} days and usable once. It is not shown again:`,
  );
  print(result.url);
  return true;
}
