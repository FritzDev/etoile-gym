// The `pnpm admin:create` command. Loaded by Node: relative imports, with their
// extension.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { ACTIVATION_LINK_DAYS } from "./activation-link.ts";
import { emailSchema, nameSchema } from "./auth-schemas.ts";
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

// Where the data goes, without the user name or password.
export function describeDatabase(databaseUrl: string) {
  const url = new URL(databaseUrl);
  return `${url.host}${url.pathname}`;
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
  print(`Database: ${describeDatabase(databaseUrl)}`);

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
