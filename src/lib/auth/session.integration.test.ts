import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  checkAccess,
  getCurrentUser,
  readCurrentUser,
  requireAccess,
} from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import {
  cookieOf,
  createAccount,
  deactivate,
  sendSignIn,
} from "../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../tests/support/empty-database";

// The only fake: the headers of the request being served. Sessions and cookies
// are real ones.
const incoming = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: incoming.cookie }),
}));

beforeEach(async () => {
  incoming.cookie = "";
  await emptyDatabase(db);
});

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  incoming.cookie = cookieOf(await sendSignIn(user.email, user.password));
  return user;
}

// What Next.js throws for redirect() and notFound().
const toSignIn = { digest: expect.stringContaining(";/sign-in;") };
const notFound = { digest: expect.stringContaining(";404") };

async function expectNoAccess() {
  for (const role of ["COACH", "ADMIN"] as const) {
    expect(await checkAccess(role)).toEqual({
      allowed: false,
      reason: "signed-out",
    });
    await expect(requireAccess(role)).rejects.toMatchObject(toSignIn);
  }
}

describe("a visitor", () => {
  test("is refused coach and admin access", async () => {
    await expectNoAccess();
    expect(await getCurrentUser()).toBeNull();
  });
});

describe("a coach", () => {
  test("has coach access", async () => {
    const user = await signedIn("COACH");
    const expected = {
      id: user.id,
      name: "Camille Exemple",
      email: user.email,
      role: "COACH",
    };

    expect(await checkAccess("COACH")).toEqual({
      allowed: true,
      user: expected,
    });
    expect(await requireAccess("COACH")).toEqual(expected);
  });

  test("is refused admin access", async () => {
    await signedIn("COACH");

    expect(await checkAccess("ADMIN")).toEqual({
      allowed: false,
      reason: "forbidden",
    });
    await expect(requireAccess("ADMIN")).rejects.toMatchObject(notFound);
  });
});

describe("an admin", () => {
  test("has admin and coach access", async () => {
    const user = await signedIn("ADMIN");

    for (const role of ["COACH", "ADMIN"] as const) {
      expect(await requireAccess(role)).toMatchObject({
        id: user.id,
        role: "ADMIN",
      });
    }
  });
});

// Nothing about a session or a role is kept between two checks.
describe("changes apply at the next check", () => {
  test("a deactivated account loses its open session", async () => {
    const user = await signedIn("ADMIN");
    await requireAccess("ADMIN");

    await deactivate(user.id);

    expect(await db.session.count()).toBe(1);
    await expectNoAccess();
  });

  test("a demoted admin loses admin access", async () => {
    const user = await signedIn("ADMIN");
    await requireAccess("ADMIN");

    await db.user.update({ where: { id: user.id }, data: { role: "COACH" } });

    await expect(requireAccess("ADMIN")).rejects.toMatchObject(notFound);
  });

  test("an ended session is refused", async () => {
    await signedIn("COACH");
    await requireAccess("COACH");

    await db.session.deleteMany();

    await expectNoAccess();
  });

  test("an expired session is refused", async () => {
    await signedIn("COACH");

    await db.session.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await expectNoAccess();
  });
});

describe("a forged cookie", () => {
  async function realToken() {
    await signedIn("ADMIN");
    return (await db.session.findFirstOrThrow()).token;
  }

  test("with a real token but no signature is refused", async () => {
    incoming.cookie = `better-auth.session_token=${await realToken()}`;

    await expectNoAccess();
  });

  test("with a wrong signature is refused", async () => {
    const token = await realToken();
    const signature = `${"A".repeat(43)}=`;
    incoming.cookie = `better-auth.session_token=${encodeURIComponent(
      `${token}.${signature}`,
    )}`;

    await expectNoAccess();
  });
});

describe("readCurrentUser", () => {
  test("gives no access to a role it does not know", async () => {
    await signedIn("COACH");
    vi.spyOn(
      (await import("@/lib/auth/auth")).auth.api,
      "getSession",
    ).mockResolvedValueOnce({
      session: {},
      user: { id: "x", name: "X", role: "OWNER", deactivatedAt: null },
    } as never);

    expect(await readCurrentUser(new Headers())).toBeNull();
  });

  test.each([
    ["with a cause", new Error("outer", { cause: new TypeError("secret") })],
    ["without a cause", new TypeError("secret")],
    ["that is not an error", "secret"],
  ])("rethrows an error %s without its text", async (_case, failure) => {
    vi.spyOn(
      (await import("@/lib/auth/auth")).auth.api,
      "getSession",
    ).mockRejectedValueOnce(failure);

    const error = await readCurrentUser(new Headers()).catch((e) => e);

    expect(error.message).toMatch(/^Session lookup failed: /);
    expect(error.message).not.toContain("secret");
    expect(error.cause).toBeUndefined();
  });
});
