// The team actions, called directly as anyone on the internet could. Only the
// headers of the request being served are faked: sessions and cookies are real.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/manage/teams/actions";
import { db } from "@/lib/core/db";
import {
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../../../tests/support/empty-database";

const incoming = vi.hoisted(() => ({ cookie: "" }));
const perRequest = new AsyncLocalStorage<string>();
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: perRequest.getStore() ?? incoming.cookie }),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

beforeEach(async () => {
  incoming.cookie = "";
  vi.mocked(refresh).mockClear();
  await emptyDatabase(db);
});
afterEach(() => vi.restoreAllMocks());

let address = 0;
function nextAddress() {
  address += 1;
  return `198.23.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  const response = await sendSignIn(user.email, user.password, {
    ip: nextAddress(),
  });
  incoming.cookie = cookieOf(response);
  return user;
}

async function created(name = "Poussines") {
  const result = await actions.createTeam({ name });
  if (result.status !== "created") {
    throw new Error(result.status);
  }
  return result;
}

const versionOf = async (teamId: string) =>
  (
    await db.team.findUniqueOrThrow({
      where: { id: teamId },
      select: { updatedAt: true },
    })
  ).updatedAt.toISOString();

test("exports only the team actions", () => {
  expect(Object.keys(actions).sort()).toEqual([
    "createTeam",
    "deactivateTeam",
    "linkAccount",
    "reactivateTeam",
    "renameTeam",
    "unlinkAccount",
  ]);
});

describe("who may call the team actions", () => {
  test.each([
    ["a visitor", async () => {}, "signed-out"],
    ["a coach", () => signedIn("COACH"), "forbidden"],
  ])("%s is refused, and nothing changes", async (_who, become, status) => {
    await become();

    expect(
      await actions.createTeam({ name: `Équipe ${randomUUID()}` }),
    ).toEqual({ status });
    expect(
      await actions.renameTeam({ teamId: randomUUID(), name: "Minimes" }),
    ).toEqual({ status });
    expect(await actions.deactivateTeam({ teamId: randomUUID() })).toEqual({
      status,
    });
    expect(await actions.reactivateTeam({ teamId: randomUUID() })).toEqual({
      status,
    });
    const target = {
      teamId: randomUUID(),
      userId: randomUUID(),
      version: "2026-12-01T10:00:00.000Z",
    };
    expect(await actions.linkAccount(target)).toEqual({ status });
    expect(await actions.unlinkAccount(target)).toEqual({ status });
    expect(await db.team.count()).toBe(0);
  });
});

describe("an admin creates, renames, deactivates and reactivates", () => {
  test("a team", async () => {
    await signedIn("ADMIN");

    const result = await actions.createTeam({ name: "  Poussines  " });

    expect(result).toMatchObject({ status: "created" });
    expect(await db.team.findFirstOrThrow()).toMatchObject({
      name: "Poussines",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("a team, until it is deactivated and reactivated again", async () => {
    await signedIn("ADMIN");
    const { teamId } = await created();

    expect(
      await actions.renameTeam({ teamId, name: "Poussines étoiles" }),
    ).toEqual({ status: "renamed" });
    expect(await actions.deactivateTeam({ teamId })).toEqual({
      status: "deactivated",
    });
    expect(await actions.deactivateTeam({ teamId })).toEqual({
      status: "already-deactivated",
    });
    expect(await actions.reactivateTeam({ teamId })).toEqual({
      status: "reactivated",
    });
    expect(await actions.reactivateTeam({ teamId })).toEqual({
      status: "not-deactivated",
    });
  });

  test("refuses a name already used, and a team that does not exist", async () => {
    await signedIn("ADMIN");
    const first = await created("Poussines");
    await created("Benjamins");

    expect(await actions.createTeam({ name: "POUSSINES" })).toMatchObject({
      status: "name-taken",
      deactivated: false,
      teamId: first.teamId,
    });
    expect(
      await actions.renameTeam({
        teamId: randomUUID(),
        name: "Poussines",
      }),
    ).toEqual({ status: "not-found" });
    expect(await actions.deactivateTeam({ teamId: randomUUID() })).toEqual({
      status: "not-found",
    });
    expect(await actions.reactivateTeam({ teamId: randomUUID() })).toEqual({
      status: "not-found",
    });
  });

  test("explains an invalid name, and saves nothing", async () => {
    await signedIn("ADMIN");
    const { teamId } = await created();

    expect(await actions.createTeam({ name: " " })).toEqual({
      status: "invalid-fields",
      errors: { name: "Saisissez le nom de l’équipe." },
    });
    expect(await actions.renameTeam({ teamId, name: "" })).toEqual({
      status: "invalid-fields",
      errors: { name: "Saisissez le nom de l’équipe." },
    });
    expect(await actions.renameTeam({ teamId: "x", name: "Minimes" })).toEqual({
      status: "invalid",
    });
    expect(await actions.deactivateTeam("x")).toEqual({ status: "invalid" });
  });

  test("links and unlinks a coach, and refreshes the team screen", async () => {
    await signedIn("ADMIN");
    const { teamId } = await created();
    const coach = await createAccount({ role: "COACH" });
    vi.mocked(refresh).mockClear();

    expect(
      await actions.linkAccount({
        teamId,
        userId: coach.id,
        version: await versionOf(teamId),
      }),
    ).toEqual({ status: "linked" });
    expect(refresh).toHaveBeenCalledOnce();
    expect(
      await db.team.findUniqueOrThrow({
        where: { id: teamId },
        select: { coaches: { select: { id: true } } },
      }),
    ).toEqual({ coaches: [{ id: coach.id }] });

    expect(
      await actions.unlinkAccount({
        teamId,
        userId: coach.id,
        version: await versionOf(teamId),
      }),
    ).toEqual({ status: "unlinked" });
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(
      await db.team.findUniqueOrThrow({
        where: { id: teamId },
        select: { coaches: { select: { id: true } } },
      }),
    ).toEqual({ coaches: [] });
  });

  test("explains an invalid link, an unchanged refusal, and a database failure", async () => {
    await signedIn("ADMIN");
    const { teamId } = await created();
    const coach = await createAccount({ role: "COACH" });
    vi.mocked(refresh).mockClear();

    expect(
      await actions.linkAccount({ teamId, userId: coach.id, version: "x" }),
    ).toEqual({ status: "invalid" });
    expect(
      await actions.unlinkAccount({
        teamId,
        userId: coach.id,
        version: await versionOf(teamId),
      }),
    ).toEqual({ status: "not-linked" });
    expect(refresh).toHaveBeenCalledOnce();

    vi.spyOn(db, "$transaction").mockRejectedValueOnce(
      new Error("connection lost"),
    );
    expect(
      await actions.linkAccount({
        teamId,
        userId: coach.id,
        version: await versionOf(teamId),
      }),
    ).toEqual({ status: "failed" });
  });

  test("answers a database failure without saying what it was", async () => {
    await signedIn("ADMIN");
    vi.spyOn(db, "$transaction").mockRejectedValueOnce(
      new Error("connection lost"),
    );

    expect(await actions.createTeam({ name: "Poussines" })).toEqual({
      status: "failed",
    });
  });
});
