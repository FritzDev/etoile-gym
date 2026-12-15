// The colour rules on a real PostgreSQL: the admin's operations, and what only
// the database can refuse (docs/DECISIONS.md, 036). `prisma migrate diff` does
// not see the check constraints or the expression index, so these tests are
// what notices them missing.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { findModel } from "@/lib/catalogue/catalogue";
import { startingColours } from "@/lib/catalogue/colors";
import {
  createColour,
  listActiveColours,
  nextColourSortOrder,
  parseColourFilters,
  readColoursPages,
  setColourDeactivated,
  updateColour,
} from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import { decodePageCursor } from "@/lib/core/pagination";
import { createCostumeModel } from "../../../tests/support/costume-records";
import { refusalOf } from "../../../tests/support/database-refusal";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

const insertColour = (name: string, { hex = "#123456", sortOrder = 50 } = {}) =>
  refusalOf(
    () => db.$executeRaw`
      INSERT INTO "Colour" ("id", "name", "hex", "sortOrder", "updatedAt")
      VALUES (${randomUUID()}, ${name}, ${hex}, ${sortOrder}, now())`,
  );

describe("the database's colour rules", () => {
  test.each([
    ["empty", ""],
    ["only spaces", "   "],
    ["a no-break space", "\u00A0"],
    ["invisible characters", "\u200B"],
    ["two spaces", "Rouge  cerise"],
    ["a trailing space", "Rouge "],
    ["a decomposed accent", "Rouge\u0301"],
    ["more than 50 characters", "a".repeat(51)],
  ])("refuses a name that is %s", async (_case, name) => {
    expect(await insertColour(name)).toBe("23514 Colour_name_check");
  });

  test.each([
    ["#fff", "#fff"],
    ["without #", "e30613"],
    ["not hexadecimal", "#GGGGGG"],
    ["too short", "#e3061"],
    ["uppercase", "#E30613"],
  ])("refuses a swatch that is %s", async (_case, hex) => {
    expect(await insertColour(`Couleur ${randomUUID()}`, { hex })).toBe(
      "23514 Colour_hex_check",
    );
  });

  test("refuses a name already used, ignoring case and accents", async () => {
    const suffix = randomUUID();
    expect(await insertColour(`Rouge ${suffix}`)).toBe("accepted");

    for (const taken of [`ROUGE ${suffix}`, `Rougé ${suffix}`]) {
      expect(await insertColour(taken)).toBe("23505 Colour_name_key");
    }
  });

  test("holds the 17 starting colours with their names, swatches and order", async () => {
    expect(
      await db.colour.findMany({
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, hex: true, sortOrder: true },
      }),
    ).toEqual(
      startingColours.map(({ id, name, hex, sortOrder }) => ({
        id,
        name,
        hex,
        sortOrder,
      })),
    );
  });

  test("a colour that a costume model has cannot be deleted", async () => {
    const red = startingColours.find(({ key }) => key === "RED");
    if (!red) {
      throw new Error("the starting colour RED is missing");
    }
    await createCostumeModel(db, { colours: ["RED"] });

    expect(
      await refusalOf(() => db.colour.delete({ where: { id: red.id } })),
    ).toBe("23001 CostumeModelColour_colourId_fkey");
  });
});

// Another admin's transaction holds the name, uncommitted: a read cannot see
// it, so only the unique index can decide. This is the race the advisory lock
// and the P2002 fallback are there for.
async function holdName(name: string) {
  let inserted = () => {};
  const hasInserted = new Promise<void>((resolve) => {
    inserted = resolve;
  });
  const holding = db.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO "Colour" ("id", "name", "hex", "sortOrder", "updatedAt")
      VALUES (${randomUUID()}, ${name}, '#123456', 50, now())`;
    inserted();
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  await hasInserted;
  return holding;
}

describe("what an admin does with colours", () => {
  test("creates a colour and lists it with its costume model count", async () => {
    const name = `Couleur ${randomUUID()}`;
    const result = await createColour(db, {
      name,
      hex: "#123abc",
      sortOrder: 20,
    });

    expect(result).toMatchObject({ status: "created" });
    expect(
      (
        await readColoursPages(
          db,
          parseColourFilters({ state: "all" }),
          1,
          null,
          1000,
        )
      ).items,
    ).toContainEqual({
      id: result.status === "created" ? result.colourId : "",
      name,
      hex: "#123abc",
      sortOrder: 20,
      deactivated: false,
      modelCount: 0,
    });
  });

  test("refuses a name already used, and says whether that colour is active", async () => {
    const name = `Couleur ${randomUUID()}`;
    const active = await createColour(db, {
      name,
      hex: "#111111",
      sortOrder: 20,
    });
    const inactive = await createColour(db, {
      name: `${name} 2`,
      hex: "#222222",
      sortOrder: 21,
    });
    if (inactive.status !== "created") {
      throw new Error(inactive.status);
    }
    await setColourDeactivated(db, {
      colourId: inactive.colourId,
      deactivated: true,
    });

    expect(
      await createColour(db, {
        name: name.toUpperCase(),
        hex: "#333333",
        sortOrder: 22,
      }),
    ).toEqual({
      status: "name-taken",
      deactivated: false,
      colourId: active.status === "created" ? active.colourId : "",
    });
    expect(
      await createColour(db, {
        name: `${name} 2`.toUpperCase(),
        hex: "#333333",
        sortOrder: 22,
      }),
    ).toEqual({
      status: "name-taken",
      deactivated: true,
      colourId: inactive.colourId,
    });
  });

  test("a name taken between the check and the write is refused, not a failure", async () => {
    const name = `Couleur ${randomUUID()}`;

    const holding = await holdName(name);
    const result = await createColour(db, {
      name,
      hex: "#123456",
      sortOrder: 20,
    });
    await holding;

    expect(result).toMatchObject({ status: "name-taken" });
    expect(await db.colour.count({ where: { name } })).toBe(1);
  });

  test("a database refusal that is not a name clash still fails loudly", async () => {
    await expect(
      createColour(db, {
        name: `Couleur ${randomUUID()}\u200B`,
        hex: "#123456",
        sortOrder: 20,
      }),
    ).rejects.toThrow();
    const colour = await createColour(db, {
      name: `Couleur ${randomUUID()}`,
      hex: "#123456",
      sortOrder: 20,
    });
    if (colour.status !== "created") {
      throw new Error(colour.status);
    }
    await expect(
      updateColour(db, {
        colourId: colour.colourId,
        name: `Couleur ${randomUUID()}\u200B`,
        hex: "#123456",
        sortOrder: 20,
      }),
    ).rejects.toThrow();
  });

  test("renames, changes the swatch and order of a colour", async () => {
    const created = await createColour(db, {
      name: `Couleur ${randomUUID()}`,
      hex: "#123456",
      sortOrder: 20,
    });
    if (created.status !== "created") {
      throw new Error(created.status);
    }
    const name = `Couleur ${randomUUID()}`;

    expect(
      await updateColour(db, {
        colourId: created.colourId,
        name,
        hex: "#abcdef",
        sortOrder: 4,
      }),
    ).toEqual({ status: "updated" });
    expect(
      await db.colour.findUniqueOrThrow({ where: { id: created.colourId } }),
    ).toMatchObject({ name, hex: "#abcdef", sortOrder: 4 });
    // Changing only the case of its own name is not a conflict.
    expect(
      await updateColour(db, {
        colourId: created.colourId,
        name: name.toUpperCase(),
        hex: "#abcdef",
        sortOrder: 4,
      }),
    ).toEqual({ status: "updated" });
    expect(
      await updateColour(db, {
        colourId: randomUUID(),
        name,
        hex: "#abcdef",
        sortOrder: 4,
      }),
    ).toEqual({ status: "not-found" });
  });

  test("a rename shows at once where a costume model is shown", async () => {
    const red = startingColours.find(({ key }) => key === "RED");
    if (!red) {
      throw new Error("the starting colour RED is missing");
    }
    const model = await createCostumeModel(db, { colours: ["RED"] });

    expect(
      (await findModel(db, model.id))?.colours.map(({ name }) => name),
    ).toEqual(["Rouge"]);
    expect(
      await updateColour(db, {
        colourId: red.id,
        name: `Rouge ${randomUUID()}`,
        hex: red.hex,
        sortOrder: red.sortOrder,
      }),
    ).toEqual({ status: "updated" });
    expect(
      (await findModel(db, model.id))?.colours.map(({ name }) => name),
    ).toEqual([
      (await db.colour.findUniqueOrThrow({ where: { id: red.id } })).name,
    ]);
  });

  test("deactivates and reactivates a colour, and offers only active ones", async () => {
    const created = await createColour(db, {
      name: `Couleur ${randomUUID()}`,
      hex: "#123456",
      sortOrder: 20,
    });
    if (created.status !== "created") {
      throw new Error(created.status);
    }
    const activeBefore = await listActiveColours(db);

    expect(
      await setColourDeactivated(db, {
        colourId: created.colourId,
        deactivated: true,
      }),
    ).toEqual({ status: "deactivated" });
    expect(
      await setColourDeactivated(db, {
        colourId: created.colourId,
        deactivated: true,
      }),
    ).toEqual({ status: "already-deactivated" });
    expect(
      (await listActiveColours(db)).some(({ id }) => id === created.colourId),
    ).toBe(false);
    expect(await listActiveColours(db)).toHaveLength(activeBefore.length - 1);
    expect(
      (
        await readColoursPages(
          db,
          parseColourFilters({ state: "all" }),
          1,
          null,
          1000,
        )
      ).items,
    ).toContainEqual(
      expect.objectContaining({ id: created.colourId, deactivated: true }),
    );

    expect(
      await setColourDeactivated(db, {
        colourId: created.colourId,
        deactivated: false,
      }),
    ).toEqual({ status: "reactivated" });
    expect(
      await setColourDeactivated(db, {
        colourId: created.colourId,
        deactivated: false,
      }),
    ).toEqual({ status: "not-deactivated" });
    expect(
      (await listActiveColours(db)).some(({ id }) => id === created.colourId),
    ).toBe(true);
    expect(
      await setColourDeactivated(db, {
        colourId: randomUUID(),
        deactivated: true,
      }),
    ).toEqual({ status: "not-found" });
  });
});

describe("the colours list pages", () => {
  test("reads two colours at a time in order without a duplicate", async () => {
    const token = randomUUID().slice(0, 8);
    for (const [index, name] of ["B", "D", "A", "C"].entries()) {
      await createColour(db, {
        name: `${name} ${token}`,
        hex: "#123456",
        sortOrder: 100 + index,
      });
    }

    const filters = parseColourFilters({ q: token });
    const first = await readColoursPages(db, filters, 1, null, 2);
    expect(first.items.map(({ name }) => name)).toEqual([
      `B ${token}`,
      `D ${token}`,
    ]);
    const cursor = decodePageCursor(first.nextCursor, 2);
    expect(cursor).not.toBeNull();

    const second = await readColoursPages(db, filters, 1, cursor, 2);
    expect(second.items.map(({ name }) => name)).toEqual([
      `A ${token}`,
      `C ${token}`,
    ]);
    const downloaded = [...first.items, ...second.items].map(({ id }) => id);
    expect(new Set(downloaded).size).toBe(downloaded.length);
  });

  test("filters by state and keeps the search in the query", async () => {
    const token = randomUUID().slice(0, 8);
    const active = await createColour(db, {
      name: `Active ${token}`,
      hex: "#123456",
      sortOrder: 90,
    });
    const inactive = await createColour(db, {
      name: `Arrêtée ${token}`,
      hex: "#654321",
      sortOrder: 91,
    });
    if (active.status !== "created" || inactive.status !== "created") {
      throw new Error("setup");
    }
    await setColourDeactivated(db, {
      colourId: inactive.colourId,
      deactivated: true,
    });

    const deactivated = await readColoursPages(
      db,
      parseColourFilters({ q: token, state: "deactivated" }),
    );
    expect(deactivated.items.map(({ id }) => id)).toEqual([inactive.colourId]);

    // Without a state, the list reads only the active colour.
    const byDefault = await readColoursPages(
      db,
      parseColourFilters({ q: token }),
    );
    expect(byDefault.items.map(({ id }) => id)).toEqual([
      active.status === "created" ? active.colourId : "",
    ]);
    // The whole list, not just the first page: the deactivated colour is in it.
    const all = await readColoursPages(
      db,
      parseColourFilters({ state: "all" }),
      1,
      null,
      1000,
    );
    expect(all.items.length).toBeGreaterThanOrEqual(19);
    expect(all.items).toContainEqual(
      expect.objectContaining({ id: inactive.colourId, deactivated: true }),
    );
  });
});

describe("the colours list without a search", () => {
  test("reads the active colours by default, and every state on request", async () => {
    const byDefault = await readColoursPages(db, parseColourFilters({}));
    expect(byDefault.items.length).toBeGreaterThanOrEqual(17);
    expect(byDefault.items.every(({ deactivated }) => !deactivated)).toBe(true);
    expect(byDefault.pages).toBe(1);

    const all = await readColoursPages(
      db,
      parseColourFilters({ state: "all" }),
    );
    expect(all.items.length).toBeGreaterThanOrEqual(17);

    const active = await readColoursPages(
      db,
      parseColourFilters({ state: "active" }),
    );
    expect(active.items.every(({ deactivated }) => !deactivated)).toBe(true);

    const empty = await readColoursPages(
      db,
      parseColourFilters({ q: randomUUID() }),
    );
    expect(empty).toEqual({ items: [], nextCursor: null, pages: 1 });

    const highest = await db.colour.aggregate({ _max: { sortOrder: true } });
    expect(await nextColourSortOrder(db)).toBe(
      (highest._max.sortOrder ?? -1) + 1,
    );
  });
});
