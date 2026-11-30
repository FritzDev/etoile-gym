import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SIGN_IN_LIMIT } from "@/lib/auth/auth";
import { db } from "@/lib/core/db";
import {
  createAccount,
  sendSignIn,
  signInRequest,
} from "../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));
afterEach(() => vi.resetModules());

const ip = "198.18.7.7";
const key = `${ip}|/sign-in/email`;
const wrong = "not-the-password";

async function attempts(count: number, email: string, from = ip) {
  const statuses: number[] = [];
  for (let index = 0; index < count; index += 1) {
    statuses.push((await sendSignIn(email, wrong, { ip: from })).status);
  }
  return statuses;
}

const refused = (count: number, status: number) =>
  Array.from({ length: count }, () => status);

test("allows 10 attempts per address, then refuses even the right password", async () => {
  expect(SIGN_IN_LIMIT).toEqual({ window: 60, max: 10 });
  const user = await createAccount();

  expect(await attempts(10, user.email)).toEqual(refused(10, 401));
  const response = await sendSignIn(user.email, user.password, { ip });

  expect(response.status).toBe(429);
  expect(Number(response.headers.get("x-retry-after"))).toBeGreaterThan(50);
  expect(await db.session.count()).toBe(0);
});

test("counts in the database, so every server instance shares the limit", async () => {
  const user = await createAccount();
  await attempts(10, user.email);

  expect(await db.rateLimit.findMany()).toMatchObject([{ key, count: 10 }]);

  // A new instance, with empty memory, as another serverless function has.
  vi.resetModules();
  const fresh = (await import("@/lib/auth/auth-route")).handleAuthRequest;
  const response = await fresh(
    signInRequest(user.email, user.password, { ip }),
  );
  expect(response.status).toBe(429);
});

test("never lets a burst of simultaneous attempts pass the limit", async () => {
  const user = await createAccount();

  const statuses = await Promise.all(
    Array.from({ length: 40 }, async () => {
      return (await sendSignIn(user.email, wrong, { ip })).status;
    }),
  );

  expect(statuses.filter((status) => status === 401)).toHaveLength(10);
  expect(statuses.filter((status) => status === 429)).toHaveLength(30);
  expect((await db.rateLimit.findFirstOrThrow()).count).toBe(10);
});

test("holds a burst once the counter exists", async () => {
  const user = await createAccount();
  await attempts(7, user.email);

  const statuses = await Promise.all(
    Array.from({ length: 20 }, async () => {
      return (await sendSignIn(user.email, wrong, { ip })).status;
    }),
  );

  expect(statuses.filter((status) => status === 401)).toHaveLength(3);
  expect(statuses.filter((status) => status === 429)).toHaveLength(17);
});

test("does not block another address", async () => {
  const user = await createAccount();
  await attempts(11, user.email);

  const response = await sendSignIn(user.email, user.password, {
    ip: "198.18.8.8",
  });

  expect(response.status).toBe(200);
});

test("allows attempts again 60 seconds after the last accepted one", async () => {
  const user = await createAccount();
  await attempts(11, user.email);
  const lastAcceptedAgo = (seconds: number) =>
    db.rateLimit.update({
      where: { key },
      data: { lastRequest: BigInt(Date.now() - seconds * 1000) },
    });

  await lastAcceptedAgo(58);
  expect((await sendSignIn(user.email, user.password, { ip })).status).toBe(
    429,
  );
  await lastAcceptedAgo(61);
  expect((await sendSignIn(user.email, user.password, { ip })).status).toBe(
    200,
  );
});
