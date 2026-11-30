import { beforeEach, describe, expect, test } from "vitest";
import {
  hashToken,
  issueActivationLink,
  setPasswordFromLink,
} from "@/lib/auth/activation-link";
import { db } from "@/lib/core/db";
import { emptyDatabase } from "../../../tests/support/empty-database";

const appUrl = "http://localhost:3000";
const day = 24 * 60 * 60 * 1000;
const fakeHash = async (password: string) => `hashed:${password}`;

beforeEach(() => emptyDatabase(db));

function createCoach(email = "coach@example.com") {
  return db.user.create({ data: { name: "Camille Exemple", email } });
}

function issue(userId: string, now?: Date) {
  return db.$transaction((tx) =>
    issueActivationLink(tx, { userId, appUrl, now }),
  );
}

function tokenOf(url: string) {
  return new URL(url).hash.slice(1);
}

function passwordsOf(userId: string) {
  return db.account.findMany({
    where: { userId },
    select: { providerId: true, accountId: true, password: true },
  });
}

describe("issueActivationLink", () => {
  test("puts the token in the fragment, so no server receives it", async () => {
    const user = await createCoach();

    const { url } = await issue(user.id);

    const parsed = new URL(url);
    expect(parsed.origin).toBe(appUrl);
    expect(parsed.pathname).toBe("/activate");
    expect(parsed.search).toBe("");
    // 32 random bytes in base64url.
    expect(tokenOf(url)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test("stores only the hash of the token", async () => {
    const user = await createCoach();

    const { url } = await issue(user.id);

    const rows = await db.activationToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(hashToken(tokenOf(url)));
    expect(rows[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain(tokenOf(url));
  });

  test("gives a link valid for 7 days", async () => {
    const user = await createCoach();
    const now = new Date("2026-03-27T10:00:00Z");

    const { expiresAt } = await issue(user.id, now);

    expect(expiresAt.getTime() - now.getTime()).toBe(7 * day);
    const row = await db.activationToken.findFirstOrThrow();
    expect(row.expiresAt).toEqual(expiresAt);
  });

  test("cancels the user's earlier unused links only", async () => {
    const user = await createCoach();
    const other = await createCoach("other@example.com");
    const used = await issue(user.id);
    await setPasswordFromLink(
      db,
      { token: tokenOf(used.url), password: "first-password" },
      fakeHash,
    );
    const earlier = await issue(user.id);
    const othersLink = await issue(other.id);

    const latest = await issue(user.id);

    const stored = await db.activationToken.findMany();
    expect(stored.map((row) => row.tokenHash).sort()).toEqual(
      [used.url, latest.url, othersLink.url]
        .map((url) => hashToken(tokenOf(url)))
        .sort(),
    );
    expect(
      await setPasswordFromLink(
        db,
        { token: tokenOf(earlier.url), password: "second-password" },
        fakeHash,
      ),
    ).toBe(false);
  });

  test("leaves one usable link when two are issued at once", async () => {
    const user = await createCoach();

    await Promise.all(Array.from({ length: 5 }, () => issue(user.id)));

    expect(await db.activationToken.count({ where: { usedAt: null } })).toBe(1);
  });
});

describe("setPasswordFromLink", () => {
  async function linkForNewCoach(now?: Date) {
    const user = await createCoach();
    const link = await issue(user.id, now);
    return { user, token: tokenOf(link.url), expiresAt: link.expiresAt };
  }

  function submit(token: string, password = "a-new-password", now?: Date) {
    return setPasswordFromLink(db, { token, password }, fakeHash, now);
  }

  test("stores the password as the user's credential account", async () => {
    const { user, token } = await linkForNewCoach();

    expect(await submit(token)).toBe(true);

    expect(await passwordsOf(user.id)).toEqual([
      {
        providerId: "credential",
        accountId: user.id,
        password: "hashed:a-new-password",
      },
    ]);
    const row = await db.activationToken.findFirstOrThrow();
    expect(row.usedAt).not.toBeNull();
  });

  test("replaces the password and ends the user's sessions only", async () => {
    const { user, token } = await linkForNewCoach();
    await submit(token, "old-password-1");
    const other = await createCoach("other@example.com");
    const expiresAt = new Date(Date.now() + day);
    await db.session.createMany({
      data: [
        { userId: user.id, token: "session-a", expiresAt },
        { userId: user.id, token: "session-b", expiresAt },
        { userId: other.id, token: "session-c", expiresAt },
      ],
    });
    const reset = await issue(user.id);

    expect(await submit(tokenOf(reset.url), "new-password-2")).toBe(true);

    expect(await passwordsOf(user.id)).toMatchObject([
      { password: "hashed:new-password-2" },
    ]);
    expect(await db.session.findMany()).toMatchObject([{ userId: other.id }]);
  });

  test("refuses a used link and keeps the first password", async () => {
    const { user, token } = await linkForNewCoach();
    await submit(token, "first-password");

    expect(await submit(token, "second-password")).toBe(false);

    expect(await passwordsOf(user.id)).toMatchObject([
      { password: "hashed:first-password" },
    ]);
  });

  test("accepts a link just before it expires", async () => {
    const { token, expiresAt } = await linkForNewCoach();

    const justBefore = new Date(expiresAt.getTime() - 1);

    expect(await submit(token, "a-new-password", justBefore)).toBe(true);
  });

  test("refuses a link from the moment it expires", async () => {
    const { user, token, expiresAt } = await linkForNewCoach();

    expect(await submit(token, "a-new-password", expiresAt)).toBe(false);

    expect(await passwordsOf(user.id)).toEqual([]);
  });

  test("refuses an unknown token", async () => {
    const { user } = await linkForNewCoach();

    expect(await submit("A".repeat(43))).toBe(false);

    expect(await passwordsOf(user.id)).toEqual([]);
  });

  test("refuses the stored hash used as a token", async () => {
    await linkForNewCoach();
    const row = await db.activationToken.findFirstOrThrow();

    expect(await submit(row.tokenHash)).toBe(false);
  });

  test("refuses the link of a deactivated account", async () => {
    const { user, token } = await linkForNewCoach();
    await db.user.update({
      where: { id: user.id },
      data: { deactivatedAt: new Date() },
    });

    expect(await submit(token)).toBe(false);

    expect(await passwordsOf(user.id)).toEqual([]);
  });

  test("refuses an account deactivated while the password is hashed", async () => {
    const { user, token } = await linkForNewCoach();

    const done = await setPasswordFromLink(
      db,
      { token, password: "a-new-password" },
      async (password) => {
        await db.user.update({
          where: { id: user.id },
          data: { deactivatedAt: new Date() },
        });
        return fakeHash(password);
      },
    );

    expect(done).toBe(false);
    expect(await passwordsOf(user.id)).toEqual([]);
    const row = await db.activationToken.findFirstOrThrow();
    expect(row.usedAt).toBeNull();
  });

  test("does not hash anything for a link that cannot work", async () => {
    let hashed = 0;

    await setPasswordFromLink(
      db,
      { token: "A".repeat(43), password: "a-new-password" },
      async (password) => {
        hashed += 1;
        return fakeHash(password);
      },
    );

    expect(hashed).toBe(0);
  });

  test("sets the password once when one link is submitted at the same moment", async () => {
    const { user, token } = await linkForNewCoach();
    const submissions = 10;
    // Every submission passes the first check, then they all reach the
    // transaction together: the race is certain, not a matter of timing.
    let waiting = 0;
    let release = () => {};
    const everyoneArrived = new Promise<void>((resolve) => {
      release = resolve;
    });
    const hashTogether = async (password: string) => {
      waiting += 1;
      if (waiting === submissions) {
        release();
      }
      await everyoneArrived;
      return fakeHash(password);
    };
    const passwords = Array.from(
      { length: submissions },
      (_, index) => `password-number-${index}`,
    );

    const results = await Promise.all(
      passwords.map((password) =>
        setPasswordFromLink(db, { token, password }, hashTogether),
      ),
    );

    expect(waiting).toBe(submissions);
    expect(results.filter(Boolean)).toHaveLength(1);
    const winner = passwords[results.indexOf(true)];
    expect(await passwordsOf(user.id)).toEqual([
      {
        providerId: "credential",
        accountId: user.id,
        password: `hashed:${winner}`,
      },
    ]);
  });
});

describe("database rules", () => {
  test("refuses an email that is not lowercase", async () => {
    await expect(createCoach("Coach@example.com")).rejects.toThrow(
      "User_email_lowercase_check",
    );
  });

  test("does not delete a user who has an activation link", async () => {
    const user = await createCoach();
    await issue(user.id);

    await expect(db.user.delete({ where: { id: user.id } })).rejects.toThrow();
  });
});
