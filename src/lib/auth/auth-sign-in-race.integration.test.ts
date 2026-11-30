// A sign-in reads the password, spends time checking it, then saves the session.
// A change that revokes access in between must still win. Each test makes the
// change at an exact point of a real sign-in request, so no timing is involved.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  issueActivationLink,
  setPasswordFromLink,
} from "@/lib/auth/activation-link";
import { auth, hashPassword } from "@/lib/auth/auth";
import { db } from "@/lib/core/db";
import {
  appUrl,
  createAccount,
  deactivate,
  sendSignIn,
} from "../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));
afterEach(() => vi.restoreAllMocks());

type Account = Awaited<ReturnType<typeof createAccount>>;

async function resetPassword(userId: string) {
  const { url } = await db.$transaction((tx) =>
    issueActivationLink(tx, { userId, appUrl }),
  );
  await setPasswordFromLink(
    db,
    { token: new URL(url).hash.slice(1), password: "a-brand-new-password" },
    hashPassword,
  );
}

async function endSessions(userId: string) {
  await db.session.deleteMany({ where: { userId } });
}

const changes: [string, (user: Account) => Promise<void>][] = [
  ["a password reset", (user) => resetPassword(user.id)],
  [
    "a deactivation",
    async (user) => {
      await deactivate(user.id);
      await endSessions(user.id);
    },
  ],
  [
    "an email change",
    async (user) => {
      await db.user.update({
        where: { id: user.id },
        data: { email: "changed@example.com" },
      });
      await endSessions(user.id);
    },
  ],
  [
    "the removal of the password",
    async (user) => {
      await db.account.deleteMany({ where: { userId: user.id } });
      await endSessions(user.id);
    },
  ],
];

// Runs `change` right after the submitted password has been accepted.
async function afterPasswordCheck(change: () => Promise<void>) {
  const { password } = await auth.$context;
  const verify = password.verify;
  const spy = vi
    .spyOn(password, "verify")
    .mockImplementationOnce(async (input) => {
      const accepted = await verify(input);
      await change();
      return accepted;
    });
  return spy;
}

// Runs `change` once the library has decided to save the session, just before
// the row is written.
function beforeSessionInsert(change: () => Promise<void>) {
  const create = db.session.create.bind(db.session);
  return vi
    .spyOn(db.session, "create")
    .mockImplementationOnce(((args: Parameters<typeof create>[0]) =>
      change().then(() => create(args))) as unknown as typeof create);
}

async function expectRefused(response: Response) {
  expect(response.status).toBe(401);
  expect(response.headers.getSetCookie()).toEqual([]);
  // Nothing is left that could work again later, after a reactivation.
  expect(await db.session.count()).toBe(0);
}

describe("a sign-in overtaken by", () => {
  test.each(changes)(
    "%s while the password is checked is refused",
    async (_name, change) => {
      const user = await createAccount();
      const spy = await afterPasswordCheck(() => change(user));

      const response = await sendSignIn(user.email, user.password);

      expect(spy).toHaveBeenCalled();
      await expectRefused(response);
    },
  );

  test.each(changes)(
    "%s just before the session is saved is refused",
    async (_name, change) => {
      const user = await createAccount();
      const spy = beforeSessionInsert(() => change(user));

      const response = await sendSignIn(user.email, user.password);

      expect(spy).toHaveBeenCalled();
      await expectRefused(response);
    },
  );

  // The change has already removed the sessions it could see, and is not saved
  // yet: the check must wait for it, not read what it is about to replace.
  test("a reset that is still being saved is refused", async () => {
    const user = await createAccount();
    const passwordHash = await hashPassword("a-brand-new-password");
    const create = db.session.create.bind(db.session);
    let reset: Promise<unknown> = Promise.resolve();
    const spy = vi.spyOn(db.session, "create").mockImplementationOnce(((
      args: Parameters<typeof create>[0],
    ) =>
      create(args).then(async (session) => {
        let written = () => {};
        const changesWritten = new Promise<void>((resolve) => {
          written = resolve;
        });
        reset = db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;
          await tx.account.updateMany({
            where: { userId: user.id },
            data: { password: passwordHash },
          });
          await tx.session.deleteMany({ where: { userId: user.id } });
          written();
          // Long enough for a check that does not wait to read the old values.
          await new Promise((resolve) => setTimeout(resolve, 600));
        });
        await changesWritten;
        return session;
      })) as unknown as typeof create);

    const response = await sendSignIn(user.email, user.password);
    await reset;

    expect(spy).toHaveBeenCalled();
    await expectRefused(response);
  });
});

describe("the check after a sign-in", () => {
  test("opens no session when it cannot run", async () => {
    const user = await createAccount();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    beforeSessionInsert(async () => {
      vi.spyOn(db, "$transaction").mockRejectedValueOnce(
        Object.assign(new Error(user.password), { code: "P1001" }),
      );
    });

    const response = await sendSignIn(user.email, user.password);

    expect(response.status).toBe(500);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await db.session.count()).toBe(0);
    expect(log.mock.calls.flat().join(" ")).not.toContain(user.password);
  });

  test("accepts an email typed with capitals", async () => {
    const user = await createAccount();

    const response = await sendSignIn(user.email.toUpperCase(), user.password);

    expect(response.status).toBe(200);
    expect(await db.session.count()).toBe(1);
  });
});
