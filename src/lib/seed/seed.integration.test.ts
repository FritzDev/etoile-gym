import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { planFirstAdmin } from "@/lib/accounts/first-admin";
import { startingColourIds } from "@/lib/catalogue/colors";
import { db } from "@/lib/core/db";
import { LOCAL_DATABASE_MARKER, runSeed, seedDatabase } from "@/lib/seed/seed";
import { seedCoaches, seedCostumes, seedTeams } from "@/lib/seed/seed-data";
import { testDatabaseUrl } from "../../../tests/integration/test-database-url";
import { emptyDatabase } from "../../../tests/support/empty-database";

// What `pnpm db:up` does to the development database. COMMENT takes no
// parameter: the name comes from the server, and the text from the tests.
async function markDatabase(comment: string | null) {
  const [current] = await db.$queryRaw<{ name: string }[]>`
    SELECT current_database()::text AS name`;
  const value = comment === null ? "NULL" : `'${comment}'`;
  await db.$executeRawUnsafe(
    `COMMENT ON DATABASE "${current?.name}" IS ${value}`,
  );
}

beforeEach(async () => {
  await emptyDatabase(db);
  await markDatabase(LOCAL_DATABASE_MARKER);
});

afterAll(() => markDatabase(null));

const nothing = {
  coaches: 0,
  teams: 0,
  teamLinks: 0,
  models: 0,
  variants: 0,
  modelColours: 0,
};
const everything = {
  coaches: 3,
  teams: 3,
  teamLinks: 4,
  models: 15,
  variants: 31,
  modelColours: 19,
};

async function counts() {
  // Prisma does not expose the implicit many-to-many table as a model.
  const [teamLinks] = await db.$queryRaw<{ count: number }[]>`
    SELECT count(*)::int AS count FROM "_CoachTeams"`;
  return {
    coaches: await db.user.count(),
    teams: await db.team.count(),
    teamLinks: teamLinks?.count ?? 0,
    models: await db.costumeModel.count(),
    variants: await db.variant.count(),
    modelColours: await db.costumeModelColour.count(),
  };
}

// Every column of every seeded table, to see that nothing at all changed.
async function snapshot() {
  const orderBy = { id: "asc" } as const;
  return {
    users: await db.user.findMany({ orderBy }),
    teams: await db.team.findMany({
      orderBy,
      include: { coaches: { select: { id: true }, orderBy } },
    }),
    models: await db.costumeModel.findMany({ orderBy }),
    variants: await db.variant.findMany({ orderBy }),
    modelColours: await db.costumeModelColour.findMany({
      orderBy: [{ costumeModelId: "asc" }, { colourId: "asc" }],
    }),
  };
}

const seeded = (added: typeof everything) => ({ status: "seeded", added });

describe("a first run", () => {
  test("adds the coaches and the costumes, all stock available", async () => {
    expect(await seedDatabase(db)).toEqual(seeded(everything));

    const stored = await db.costumeModel.findMany({
      orderBy: { id: "asc" },
      include: { variants: { orderBy: { sortOrder: "asc" } } },
    });
    expect(stored).toMatchObject(
      seedCostumes.map(({ colours: _colours, ...costume }) => ({
        ...costume,
        archivedAt: null,
        photoKey: null,
        variants: costume.variants.map((variant) => ({
          ...variant,
          availableQty: variant.totalQty,
          archivedAt: null,
        })),
      })),
    );
    expect(await db.costumeModelColour.count()).toBe(19);
    expect(
      await db.variant.aggregate({
        _sum: { totalQty: true, availableQty: true },
      }),
    ).toMatchObject({ _sum: { totalQty: 246, availableQty: 246 } });
  });

  test("adds no admin, no way to sign in and no booking", async () => {
    await seedDatabase(db);

    expect(await db.user.findMany({ orderBy: { id: "asc" } })).toMatchObject(
      seedCoaches.map((coach) => ({ ...coach, deactivatedAt: null })),
    );
    expect(await db.user.count({ where: { role: "ADMIN" } })).toBe(0);
    expect(await db.account.count()).toBe(0);
    expect(await db.activationToken.count()).toBe(0);
    expect(await db.session.count()).toBe(0);
    expect(await db.reservation.count()).toBe(0);
    expect(await db.bookingWindow.count()).toBe(0);
    expect(await db.team.findMany({ orderBy: { id: "asc" } })).toMatchObject(
      seedTeams.map(({ id, name }) => ({ id, name, deactivatedAt: null })),
    );
  });

  test("leaves `admin:create` able to create the first admin", async () => {
    await seedDatabase(db);

    expect(await planFirstAdmin(db, "first.admin@example.com")).toEqual({
      action: "create",
    });
  });
});

describe("a second run", () => {
  test("adds nothing and changes nothing", async () => {
    await seedDatabase(db);
    const before = await snapshot();

    expect(await seedDatabase(db)).toEqual(seeded(nothing));
    expect(await snapshot()).toEqual(before);
  });

  test("leaves booked stock and edited rows as they are", async () => {
    await seedDatabase(db);
    const [first, second] = seedCostumes;
    const [coach] = seedCoaches;
    await db.variant.update({
      where: { id: first?.variants[0]?.id },
      data: { availableQty: { decrement: 7 } },
    });
    await db.variant.update({
      where: { id: second?.variants[0]?.id },
      data: {
        sizeValue: "ADULT",
        totalQty: 1,
        availableQty: 0,
        archivedAt: new Date(),
      },
    });
    await db.costumeModel.update({
      where: { id: first?.id },
      data: { name: "Nom changé", archivedAt: new Date() },
    });
    await db.user.update({
      where: { id: coach?.id },
      data: {
        name: "Autre Exemple",
        role: "ADMIN",
        deactivatedAt: new Date(),
      },
    });
    // A renamed team, with one of its coaches removed, stays as the admin made
    // it: the seed only adds the links of a team it creates.
    const [team] = seedTeams;
    await db.team.update({
      where: { id: team?.id },
      data: {
        name: "Équipe renommée",
        coaches: { set: [] },
      },
    });
    const before = await snapshot();

    expect(await seedDatabase(db)).toEqual(seeded(nothing));
    expect(await snapshot()).toEqual(before);
  });

  test("brings back only what was deleted", async () => {
    await seedDatabase(db);
    const id = seedCostumes[0]?.variants[0]?.id;
    await db.variant.delete({ where: { id } });

    // The colours belong to the model, so they did not go with the variant.
    expect(await seedDatabase(db)).toEqual(seeded({ ...nothing, variants: 1 }));
    expect(await counts()).toEqual(everything);
  });

  test("leaves a model whose colours were all removed without colours", async () => {
    await seedDatabase(db);
    const model = seedCostumes[0];
    await db.costumeModelColour.deleteMany({
      where: { costumeModelId: model?.id },
    });
    const before = await snapshot();

    // Zero colours is a state an admin can choose, so it stands.
    expect(await seedDatabase(db)).toEqual(seeded(nothing));
    expect(await snapshot()).toEqual(before);
  });

  test("leaves a colour an admin changed as it is", async () => {
    await seedDatabase(db);
    const model = seedCostumes[0];
    const replaced = model?.colours.includes("PINK") ? "RED" : "PINK";
    await db.costumeModelColour.deleteMany({
      where: { costumeModelId: model?.id },
    });
    await db.costumeModelColour.create({
      data: {
        costumeModelId: model?.id ?? "",
        colourId: startingColourIds[replaced],
      },
    });
    const before = await snapshot();

    // The model has a colour, so the seed does not add the one it was seeded
    // with beside the admin's.
    expect(await seedDatabase(db)).toEqual(seeded(nothing));
    expect(await snapshot()).toEqual(before);
  });

  test("adds no twin of a size or an email already there", async () => {
    await seedDatabase(db);
    const [costume] = seedCostumes;
    const [coach] = seedCoaches;
    const variant = costume?.variants[0];
    await db.variant.delete({ where: { id: variant?.id } });
    await db.variant.create({
      data: {
        costumeModelId: costume?.id ?? "",
        sizeValue: "CHILD",
        sizeType: "ONE_SIZE",
        sortOrder: 0,
        totalQty: 1,
        availableQty: 1,
      },
    });
    await db.user.delete({ where: { id: coach?.id } });
    await db.user.create({
      data: { name: "Autre Exemple", email: coach?.email ?? "" },
    });

    expect(await seedDatabase(db)).toEqual(seeded(nothing));
    // The copy has another id, so the seed cannot put its team links back.
    expect(await counts()).toEqual({
      ...everything,
      teamLinks: 2,
    });
  });
});

describe("two runs at the same moment", () => {
  test("add every row once", async () => {
    const results = await Promise.all([seedDatabase(db), seedDatabase(db)]);

    const added = results.map((result) =>
      result.status === "seeded" ? result.added : null,
    );
    expect(added).toEqual(expect.arrayContaining([everything, nothing]));
    expect(await counts()).toEqual(everything);
  });

  test("a run that has to wait skips what the other added", async () => {
    let run: ReturnType<typeof seedDatabase> | undefined;

    await db.$transaction(
      async (transaction) => {
        await transaction.user.createMany({ data: seedCoaches });
        run = seedDatabase(db);
        await expect
          .poll(async () => {
            const [row] = await db.$queryRaw<{ waiting: number }[]>`
              SELECT count(*)::int AS waiting FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'`;
            return row?.waiting;
          })
          .toBe(1);
      },
      { timeout: 15_000 },
    );

    expect(await run).toEqual(seeded({ ...everything, coaches: 0 }));
    expect(await counts()).toEqual(everything);
  });
});

describe("a database not marked as local", () => {
  test.each([
    ["without a comment", null],
    ["with another comment", "etoile-gym:production"],
    ["with a longer comment", `${LOCAL_DATABASE_MARKER}-copy`],
    ["with a space after the marker", `${LOCAL_DATABASE_MARKER} `],
  ])("%s gets nothing", async (_, comment) => {
    await markDatabase(comment);

    expect(await seedDatabase(db)).toMatchObject({
      status: "refused",
      reason: expect.stringContaining("not marked"),
    });
    expect(await counts()).toEqual(nothing);
  });
});

describe("the whole command", () => {
  async function run(env: Record<string, string | undefined>) {
    const print = vi.fn<(line: string) => void>();
    const done = await runSeed({ env, print });
    return { done, lines: print.mock.calls.map(([line]) => line) };
  }

  // Only the address: CI sets variables the seed refuses.
  const local = () => ({ DATABASE_URL: testDatabaseUrl() });

  test("seeds a marked local database and says what it added", async () => {
    const { done, lines } = await run(local());

    expect(done).toBe(true);
    expect(lines).toEqual([
      "Added 3 coaches, 3 teams with 4 team links, 15 costume models, 31 variants and 19 model colours. Rows already there were left as they are.",
    ]);
    expect(await counts()).toEqual(everything);
  });

  test("stops on a refused environment, even for a local address", async () => {
    const { done, lines } = await run({ ...local(), CI: "true" });

    expect(done).toBe(false);
    expect(lines).toEqual([
      expect.stringMatching(/^Nothing was written\. .*CI is set/),
    ]);
    expect(await counts()).toEqual(nothing);
  });

  test("stops on an address that is not this computer", async () => {
    const { done, lines } = await run({
      DATABASE_URL: "postgresql://user:example-password@db.example.invalid/app",
    });

    expect(done).toBe(false);
    expect(lines).toEqual([
      expect.stringMatching(/^Nothing was written\. .*this computer/),
    ]);
    expect(await counts()).toEqual(nothing);
  });

  test("stops on a local database without the marker", async () => {
    await markDatabase(null);

    const { done, lines } = await run(local());

    expect(done).toBe(false);
    expect(lines).toEqual([
      expect.stringMatching(/^Nothing was written\. .*not marked/),
    ]);
    expect(await counts()).toEqual(nothing);
  });

  test("lets a connection failure reach its caller", async () => {
    // Nothing listens on port 1.
    await expect(
      run({ DATABASE_URL: "postgresql://user@127.0.0.1:1/app" }),
    ).rejects.toThrow();
  });
});
