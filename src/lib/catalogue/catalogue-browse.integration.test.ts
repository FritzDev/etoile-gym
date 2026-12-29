import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { beforeEach, describe, expect, test } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import {
  countCatalogueModels,
  headerColours,
  parseCatalogueFilters,
  readCatalogueFilterOptions,
  readCatalogueModel,
  readCataloguePage,
  readCataloguePages,
  readCatalogueScreen,
} from "@/lib/catalogue/catalogue-browse";
import {
  type StartingCategoryKey,
  startingCategoryIds,
} from "@/lib/catalogue/categories";
import { startingColourIds } from "@/lib/catalogue/colors";
import { db } from "@/lib/core/db";
import { decodePageCursor } from "@/lib/core/pagination";
import { testDatabaseUrl } from "../../../tests/integration/test-database-url";
import {
  createArticleModel,
  createVariant,
} from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

const noFilters = parseCatalogueFilters({});

// A listed model: an active model with an active size in stock. Tests that
// need a sold-out or size-less model create one without this helper.
async function model(name: string, category: StartingCategoryKey = "BOTTOM") {
  const created = await db.articleModel.create({
    data: { name, categoryId: startingCategoryIds[category] },
  });
  await createVariant(db, {
    articleModelId: created.id,
    sizeValue: "M",
    totalQty: 3,
    availableQty: 3,
  });
  return created;
}

async function archiveModel(id: string) {
  await db.articleModel.update({
    where: { id },
    data: { archivedAt: new Date() },
  });
}

async function archiveVariant(id: string) {
  await db.variant.update({
    where: { id },
    data: { archivedAt: new Date() },
  });
}

describe("reading the catalogue as a coach", () => {
  test("models come in French order, without the archived ones", async () => {
    for (const [name, category] of [
      ["Zèbre", "TOP"],
      ["Étoile", "BOTTOM"],
      ["Alpha", "TOP"],
    ] as const) {
      await model(name, category);
    }
    const archived = await createArticleModel(db);
    await archiveModel(archived.id);

    const page = await readCataloguePage(db, noFilters);

    expect(page.items.map(({ name }) => name)).toEqual([
      "Alpha",
      "Étoile",
      "Zèbre",
    ]);
    expect(page.items.map(({ id }) => id)).not.toContain(archived.id);
  });

  test("a model comes with its active sizes in order, and what is out", async () => {
    const found = await createArticleModel(db, { colours: ["BLUE", "RED"] });
    await createVariant(db, {
      articleModelId: found.id,
      sizeValue: "M",
      totalQty: 5,
      availableQty: 2,
    });
    const second = await createVariant(db, {
      articleModelId: found.id,
      sizeValue: "S",
      totalQty: 3,
    });
    const hidden = await createVariant(db, {
      articleModelId: found.id,
      sizeValue: "XL",
      totalQty: 4,
    });
    await db.variant.update({
      where: { id: second.id },
      data: { sortOrder: 1 },
    });
    await archiveVariant(hidden.id);

    const detail = await readCatalogueModel(db, found.id);

    expect(detail?.variants.map(({ label }) => label)).toEqual(["M", "S"]);
    expect(detail?.variants.find(({ label }) => label === "M")).toMatchObject({
      totalQty: 5,
      availableQty: 2,
      outQty: 3,
    });
    expect(detail?.colours.map(({ name }) => name)).toEqual(["Rouge", "Bleu"]);
  });

  test("a model comes with its colours in the list's order", async () => {
    const found = await createArticleModel(db, { colours: ["NAVY", "WHITE"] });

    const detail = await readCatalogueModel(db, found.id);

    expect(detail?.colours.map(({ name }) => name)).toEqual([
      "Blanc",
      "Bleu marine",
    ]);
  });

  test("a listed model comes with its active colour names", async () => {
    const found = await createArticleModel(db, {
      name: "Tutus colorés",
      colours: ["RED", "BLUE"],
    });
    await createVariant(db, { articleModelId: found.id, sizeValue: "M" });

    const page = await readCataloguePage(db, noFilters);

    expect(page.items[0]?.colours).toEqual(["Rouge", "Bleu"]);
  });

  test("a model with no active size in stock is not listed", async () => {
    const found = await createArticleModel(db);
    const archived = await createVariant(db, {
      articleModelId: found.id,
      sizeValue: "S",
    });
    await archiveVariant(archived.id);
    await createVariant(db, {
      articleModelId: found.id,
      sizeValue: "M",
      totalQty: 3,
      availableQty: 0,
    });
    await createArticleModel(db);

    const page = await readCataloguePage(db, noFilters);

    expect(page.items).toEqual([]);
  });
});

describe("a page of the list", () => {
  test("the first request reads one page of rows, in one query", async () => {
    for (let index = 1; index <= 5; index += 1) {
      await model(`Modèle ${String(index).padStart(2, "0")}`);
    }
    const queries: string[] = [];
    const logged = new PrismaClient({
      adapter: new PrismaPg({ connectionString: testDatabaseUrl() }),
      log: [{ emit: "event", level: "query" }],
    });
    logged.$on("query", (event) => queries.push(event.query));

    try {
      const page = await readCataloguePage(logged, noFilters, null, 2);

      expect(page.items).toHaveLength(2);
      expect(page.nextCursor).not.toBeNull();
      expect(
        queries.filter((query) => query.includes('FROM "ArticleModel"')),
      ).toHaveLength(1);
    } finally {
      await logged.$disconnect();
    }
  });

  test("a next page continues after the last row shown, without a gap", async () => {
    for (let index = 1; index <= 7; index += 1) {
      await model(`Modèle ${String(index).padStart(2, "0")}`);
    }

    const first = await readCataloguePage(db, noFilters, null, 3);
    // A row arrives between the two loads, before the cursor: it was not in
    // the first page, so the next one must not repeat or skip an original row.
    await model("Aaa arrivé entre-temps");
    const cursor = decodePageCursor(first.nextCursor, 1);
    const second = await readCataloguePage(db, noFilters, cursor, 3);
    const thirdCursor = decodePageCursor(second.nextCursor, 1);
    const third = await readCataloguePage(db, noFilters, thirdCursor, 3);

    const names = [...first.items, ...second.items, ...third.items].map(
      ({ name }) => name,
    );

    expect(first.items.map(({ name }) => name)).toEqual([
      "Modèle 01",
      "Modèle 02",
      "Modèle 03",
    ]);
    expect(second.items.map(({ name }) => name)).toEqual([
      "Modèle 04",
      "Modèle 05",
      "Modèle 06",
    ]);
    expect(third.items.map(({ name }) => name)).toEqual(["Modèle 07"]);
    expect(names).not.toContain("Aaa arrivé entre-temps");
    expect(new Set(names).size).toBe(names.length);
    expect(third.nextCursor).toBeNull();
  });

  test("a row arriving after the cursor shows on a later page", async () => {
    for (let index = 1; index <= 4; index += 1) {
      await model(`Modèle ${String(index).padStart(2, "0")}`);
    }

    const first = await readCataloguePage(db, noFilters, null, 2);
    await model("Zzz arrivé après");
    const second = await readCataloguePage(
      db,
      noFilters,
      decodePageCursor(first.nextCursor, 1),
      2,
    );
    const third = await readCataloguePage(
      db,
      noFilters,
      decodePageCursor(second.nextCursor, 1),
      2,
    );

    expect(second.items.map(({ name }) => name)).toEqual([
      "Modèle 03",
      "Modèle 04",
    ]);
    expect(third.items.map(({ name }) => name)).toEqual(["Zzz arrivé après"]);
  });

  test("reads again the pages the address says are loaded, in one query", async () => {
    for (let index = 1; index <= 5; index += 1) {
      await model(`Modèle ${index}`);
    }
    const queries: string[] = [];
    const logged = new PrismaClient({
      adapter: new PrismaPg({ connectionString: testDatabaseUrl() }),
      log: [{ emit: "event", level: "query" }],
    });
    logged.$on("query", (event) => queries.push(event.query));

    try {
      const pages = await readCataloguePages(logged, noFilters, 3, 2);

      expect(pages.items.map(({ name }) => name)).toEqual([
        "Modèle 1",
        "Modèle 2",
        "Modèle 3",
        "Modèle 4",
        "Modèle 5",
      ]);
      expect(pages.pages).toBe(3);
      expect(pages.nextCursor).toBeNull();
      // A reload or a return to a long list costs one round trip, not one per
      // page, and every row comes from the same snapshot.
      expect(
        queries.filter((query) => query.includes('FROM "ArticleModel"')),
      ).toHaveLength(1);
    } finally {
      await logged.$disconnect();
    }
  });

  test("the last loaded page hands the next one a cursor after its last row", async () => {
    for (let index = 1; index <= 5; index += 1) {
      await model(`Modèle ${index}`);
    }

    const pages = await readCataloguePages(db, noFilters, 2, 2);
    const next = await readCataloguePage(
      db,
      noFilters,
      decodePageCursor(pages.nextCursor, 1),
      2,
    );

    expect(pages.items.map(({ name }) => name)).toEqual([
      "Modèle 1",
      "Modèle 2",
      "Modèle 3",
      "Modèle 4",
    ]);
    expect(pages.pages).toBe(2);
    expect(next.items.map(({ name }) => name)).toEqual(["Modèle 5"]);
  });

  test("stops early when the address asks for more pages than there are", async () => {
    await model("Seul");

    const pages = await readCataloguePages(db, noFilters, 5, 2);

    expect(pages.items.map(({ name }) => name)).toEqual(["Seul"]);
    expect(pages.pages).toBe(1);
    expect(pages.nextCursor).toBeNull();
  });

  test("reads the stock again on each request", async () => {
    const variant = await createVariant(db, {
      sizeValue: "M",
      totalQty: 5,
      availableQty: 5,
    });

    expect(
      (await readCataloguePage(db, noFilters)).items[0]?.availableQty,
    ).toBe(5);

    await db.variant.update({
      where: { id: variant.id },
      data: { availableQty: 2 },
    });

    expect(
      (await readCataloguePage(db, noFilters)).items[0]?.availableQty,
    ).toBe(2);
  });
});

describe("the list's filters", () => {
  async function catalogue() {
    const tutus = await createArticleModel(db, {
      name: "Tutus d’été",
      category: "BOTTOM",
      colours: ["RED"],
    });
    await createVariant(db, {
      articleModelId: tutus.id,
      sizeValue: "7",
      totalQty: 5,
      availableQty: 3,
    });
    await createVariant(db, {
      articleModelId: tutus.id,
      sizeValue: "S",
      totalQty: 1,
      availableQty: 0,
    });
    const robes = await createArticleModel(db, {
      name: "Robes étoilées",
      category: "DRESS_JUMPSUIT",
      colours: ["BLUE"],
    });
    await createVariant(db, {
      articleModelId: robes.id,
      sizeValue: "M",
      totalQty: 4,
      availableQty: 2,
    });
    const pareo = await createArticleModel(db, {
      name: "Paréo orangé",
      category: "BOTTOM",
      colours: ["ORANGE"],
    });
    await createVariant(db, {
      articleModelId: pareo.id,
      sizeValue: "2",
      totalQty: 4,
      availableQty: 0,
    });
    const vide = await createArticleModel(db, {
      name: "Modèle sans taille",
      category: "TOP",
    });
    const hidden = await createArticleModel(db, {
      name: "Costume archivé",
      category: "TOP",
      colours: ["GREEN"],
    });
    await createVariant(db, {
      articleModelId: hidden.id,
      sizeValue: "7",
      totalQty: 4,
    });
    await archiveModel(hidden.id);
    return { tutus, robes, pareo, vide };
  }

  test("searches a name ignoring case and accents", async () => {
    const { tutus } = await catalogue();

    for (const search of ["TUTUS D'ETE", "tutus d’été", "ete"]) {
      const page = await readCataloguePage(
        db,
        parseCatalogueFilters({ q: search }),
      );
      expect(page.items.map(({ id }) => id)).toEqual([tutus.id]);
    }
    expect(
      (
        await readCataloguePage(
          db,
          parseCatalogueFilters({ q: "coeur introuvable" }),
        )
      ).items,
    ).toEqual([]);
  });

  test("the search and the order use the same name key", async () => {
    // Characters `unaccent` maps beyond stripping diacritics: the typed name
    // must find itself, as the order's key is the one it is compared with.
    const straße = await model("Straße");
    const øst = await model("Øst");
    const ﬁn = await model("ﬁn");

    for (const [search, found] of [
      ["Straße", straße.id],
      ["STRASSE", straße.id],
      ["Øst", øst.id],
      ["ost", øst.id],
      ["ﬁn", ﬁn.id],
      ["FIN", ﬁn.id],
    ] as const) {
      const page = await readCataloguePage(
        db,
        parseCatalogueFilters({ q: search }),
      );
      expect(page.items.map(({ id }) => id)).toEqual([found]);
    }
  });

  test("filters by category", async () => {
    const { robes } = await catalogue();

    const page = await readCataloguePage(
      db,
      parseCatalogueFilters({ category: startingCategoryIds.DRESS_JUMPSUIT }),
    );

    expect(page.items.map(({ id }) => id)).toEqual([robes.id]);
  });

  test("with a size, lists only its models, with that size's availability", async () => {
    const { tutus } = await catalogue();

    const page = await readCataloguePage(
      db,
      parseCatalogueFilters({ size: "7" }),
    );

    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: tutus.id,
      availableQty: 3,
    });
  });

  test("a size that no variant offers lists nothing", async () => {
    await catalogue();

    expect(
      (await readCataloguePage(db, parseCatalogueFilters({ size: "XXL" })))
        .items,
    ).toEqual([]);
  });

  test("a colour lists only its in-stock models and counts their in-stock variants", async () => {
    const { tutus } = await catalogue();

    const red = await readCataloguePage(
      db,
      parseCatalogueFilters({ color: startingColourIds.RED }),
    );
    const orange = await readCataloguePage(
      db,
      parseCatalogueFilters({ color: startingColourIds.ORANGE }),
    );

    expect(red.items.map(({ id }) => id)).toEqual([tutus.id]);
    expect(red.items[0]).toMatchObject({ availableQty: 3 });
    // The only orange model is sold out, so it is not listed.
    expect(orange.items).toEqual([]);
  });

  test("a size and a colour must belong to the same model", async () => {
    await catalogue();

    expect(
      (
        await readCataloguePage(
          db,
          parseCatalogueFilters({
            size: "S",
            color: startingColourIds.BLUE,
          }),
        )
      ).items,
    ).toEqual([]);
    expect(
      (
        await readCataloguePage(
          db,
          parseCatalogueFilters({
            size: "M",
            color: startingColourIds.BLUE,
          }),
        )
      ).items,
    ).toHaveLength(1);
  });

  test("lists only models with an in-stock size, and combines with the other filters", async () => {
    const { tutus, robes } = await catalogue();

    const all = await readCataloguePage(db, noFilters);
    const bottom = await readCataloguePage(
      db,
      parseCatalogueFilters({ category: startingCategoryIds.BOTTOM }),
    );
    const soldOutSize = await readCataloguePage(
      db,
      parseCatalogueFilters({ size: "2" }),
    );

    expect(all.items.map(({ id }) => id)).toEqual([robes.id, tutus.id]);
    expect(bottom.items.map(({ id }) => id)).toEqual([tutus.id]);
    expect(soldOutSize.items).toEqual([]);
  });

  test("a sold-out model is not listed even though it has an active size", async () => {
    const { pareo } = await catalogue();

    expect(
      (await readCataloguePage(db, noFilters)).items.map(({ id }) => id),
    ).not.toContain(pareo.id);
  });
});

describe("the result count", () => {
  test("counts every matching model, not only a page", async () => {
    for (let index = 1; index <= 25; index += 1) {
      await model(`Modèle ${String(index).padStart(2, "0")}`, "TOP");
    }
    await model("Autre catégorie", "BOTTOM");
    const archived = await model("Modèle archivé", "TOP");
    await archiveModel(archived.id);

    expect(await countCatalogueModels(db, noFilters)).toBe(26);
    expect(
      await countCatalogueModels(
        db,
        parseCatalogueFilters({ category: startingCategoryIds.TOP }),
      ),
    ).toBe(25);
    expect(
      await countCatalogueModels(db, parseCatalogueFilters({ q: "modèle 1" })),
    ).toBe(10);
  });

  test("uses the same size, colour and in-stock rules as the list", async () => {
    const found = await createArticleModel(db, {
      name: "Tutus d’été",
      colours: ["RED"],
    });
    await createVariant(db, {
      articleModelId: found.id,
      sizeValue: "7",
      totalQty: 2,
      availableQty: 2,
    });
    const other = await createArticleModel(db, {
      name: "Robes d’hiver",
      colours: ["BLUE"],
    });
    await createVariant(db, {
      articleModelId: other.id,
      sizeValue: "7",
      totalQty: 2,
      availableQty: 0,
    });

    expect(await countCatalogueModels(db, noFilters)).toBe(1);
    expect(
      await countCatalogueModels(
        db,
        parseCatalogueFilters({ size: "7", color: startingColourIds.RED }),
      ),
    ).toBe(1);
    expect(
      await countCatalogueModels(
        db,
        parseCatalogueFilters({ size: "7", color: startingColourIds.BLUE }),
      ),
    ).toBe(0);
  });
});

describe("the filter options", () => {
  test("offer only in-stock sizes and the colours of models the list can show", async () => {
    const first = await createArticleModel(db, {
      name: "Tutus",
      colours: ["RED"],
    });
    await createVariant(db, {
      articleModelId: first.id,
      sizeValue: "7",
      totalQty: 2,
      availableQty: 2,
    });
    // A sold-out size and an archived size are not offered.
    await createVariant(db, {
      articleModelId: first.id,
      sizeValue: "S",
      totalQty: 2,
      availableQty: 0,
    });
    const archived = await createVariant(db, {
      articleModelId: first.id,
      sizeValue: "10",
      totalQty: 2,
      availableQty: 2,
    });
    await archiveVariant(archived.id);
    const second = await createArticleModel(db, {
      name: "Robes",
      colours: ["NAVY"],
    });
    await createVariant(db, {
      articleModelId: second.id,
      sizeValue: "M",
      totalQty: 2,
      availableQty: 2,
    });
    // A colour whose only model is sold out or has no active variant is not
    // offered: the filter must not open an empty list.
    const soldOut = await createArticleModel(db, {
      name: "Paréo",
      colours: ["ORANGE"],
    });
    await createVariant(db, {
      articleModelId: soldOut.id,
      sizeValue: "2",
      totalQty: 2,
      availableQty: 0,
    });
    await createArticleModel(db, { name: "Sans taille", colours: ["GREEN"] });
    const hidden = await createArticleModel(db, {
      name: "Archivé",
      colours: ["BLACK"],
    });
    await createVariant(db, {
      articleModelId: hidden.id,
      sizeValue: "XL",
      availableQty: 2,
    });
    await archiveModel(hidden.id);
    await db.colour.update({
      where: { id: startingColourIds.NAVY },
      data: { deactivatedAt: new Date() },
    });

    const options = await readCatalogueFilterOptions(db);

    expect(options.sizes).toEqual([
      {
        sizeType: "AGE",
        sizes: [{ value: "7", label: "7 ans" }],
      },
      {
        sizeType: "LETTER",
        sizes: [{ value: "M", label: "M" }],
      },
    ]);
    expect(options.colours.map(({ name }) => name)).toEqual(["Rouge"]);
  });
});

describe("the detail of a model", () => {
  test("an archived model, or an unknown one, has no detail page", async () => {
    const archived = await createArticleModel(db);
    await archiveModel(archived.id);

    expect(await readCatalogueModel(db, archived.id)).toBeNull();
    expect(await readCatalogueModel(db, randomUUID())).toBeNull();
  });
});

// An article that counts its stock per colour (docs/DECISIONS.md, 079 and 081):
// the colour filter needs stock in that colour, not just in the article.
describe("an article that counts its stock per colour", () => {
  // Rouge: size 7 sold out, size 9 in stock. Bleu: sold out. Vert: size 7 in
  // stock. A plain article in Rouge and Bleu with one in-stock size shows the
  // rule of 045 is unchanged for it.
  async function scrunchies() {
    const found = await createArticleModel(db, {
      name: "Chouchous",
      colours: ["RED", "BLUE", "GREEN"],
      stockByColour: true,
    });
    for (const [colour, sizeValue, availableQty] of [
      ["RED", "7", 0],
      ["RED", "9", 2],
      ["BLUE", "7", 0],
      ["GREEN", "7", 4],
    ] as const) {
      await createVariant(db, {
        articleModelId: found.id,
        colour,
        sizeValue,
        totalQty: 5,
        availableQty,
      });
    }
    return found;
  }

  async function plain() {
    const found = await createArticleModel(db, {
      name: "Tutus",
      colours: ["RED", "BLUE"],
    });
    await createVariant(db, {
      articleModelId: found.id,
      sizeValue: "7",
      totalQty: 5,
      availableQty: 3,
    });
    return found;
  }

  const listed = async (filters: {
    size?: string | string[];
    color?: string | string[];
  }) => (await readCataloguePage(db, parseCatalogueFilters(filters))).items;

  test("a colour lists the article only when that colour has stock, and counts its stock", async () => {
    const chouchous = await scrunchies();

    const red = await listed({ color: startingColourIds.RED });
    const green = await listed({ color: startingColourIds.GREEN });

    expect(red.map(({ id }) => id)).toEqual([chouchous.id]);
    expect(red[0]?.availableQty).toBe(2);
    expect(green[0]?.availableQty).toBe(4);
    // Blue has no stock, though other colours of the article do.
    expect(await listed({ color: startingColourIds.BLUE })).toEqual([]);
  });

  test("with no colour, the article counts every colour's stock", async () => {
    await scrunchies();

    expect((await listed({}))[0]?.availableQty).toBe(6);
  });

  test("a size and a colour need stock in both together", async () => {
    await scrunchies();

    // Red has size 9 in stock, and size 7 in stock only in green.
    expect(await listed({ size: "7", color: startingColourIds.RED })).toEqual(
      [],
    );
    expect(
      (await listed({ size: "9", color: startingColourIds.RED }))[0]
        ?.availableQty,
    ).toBe(2);
    expect(
      (await listed({ size: "7", color: startingColourIds.GREEN }))[0]
        ?.availableQty,
    ).toBe(4);
    expect(await listed({ size: "9", color: startingColourIds.GREEN })).toEqual(
      [],
    );
  });

  test("the counts match the list, and an article that does not count by colour is unchanged", async () => {
    await scrunchies();
    const tutus = await plain();

    for (const filters of [
      {},
      { color: startingColourIds.RED },
      { color: startingColourIds.BLUE },
      { color: startingColourIds.GREEN },
      { size: "7", color: startingColourIds.RED },
      { size: "9", color: startingColourIds.RED },
      { size: "7", color: startingColourIds.GREEN },
    ]) {
      expect(
        await countCatalogueModels(db, parseCatalogueFilters(filters)),
      ).toBe((await listed(filters)).length);
    }
    // The plain article keeps the rule of 045: it only needs the colour.
    expect(
      (await listed({ color: startingColourIds.BLUE })).map(({ id }) => id),
    ).toEqual([tutus.id]);
    expect(
      (await listed({ color: startingColourIds.RED })).map(({ id }) => id),
    ).toHaveLength(2);
  });

  test("several colours and sizes need one variant matching both, each counted once", async () => {
    const chouchous = await scrunchies();
    const tutus = await plain();
    const found = async (filters: { size?: string[]; color?: string[] }) =>
      Object.fromEntries(
        (await listed(filters)).map(({ id, availableQty }) => [
          id,
          availableQty,
        ]),
      );
    const { RED, BLUE, GREEN } = startingColourIds;

    // Tutus have both colours, and are still listed and counted once.
    expect(await found({ color: [RED, BLUE] })).toEqual({
      [chouchous.id]: 2,
      [tutus.id]: 3,
    });
    expect(await found({ color: [RED, GREEN] })).toEqual({
      [chouchous.id]: 6,
      [tutus.id]: 3,
    });
    // The scrunchies have size 7 in stock in green only.
    expect(await found({ size: ["7"], color: [RED, BLUE] })).toEqual({
      [tutus.id]: 3,
    });
    expect(await found({ size: ["7", "9"], color: [RED, GREEN] })).toEqual({
      [chouchous.id]: 6,
      [tutus.id]: 3,
    });
    for (const filters of [
      { color: [RED, BLUE] },
      { size: ["7"], color: [RED, BLUE] },
      { size: ["7", "9"], color: [RED, GREEN] },
    ]) {
      expect(
        await countCatalogueModels(db, parseCatalogueFilters(filters)),
      ).toBe((await listed(filters)).length);
    }
  });

  test("the colour options keep only colours with stock for such an article", async () => {
    await scrunchies();

    const options = await readCatalogueFilterOptions(db);

    expect(options.colours.map(({ name }) => name)).toEqual(["Rouge", "Vert"]);

    await plain();
    expect(
      (await readCatalogueFilterOptions(db)).colours.map(({ name }) => name),
    ).toEqual(["Rouge", "Vert", "Bleu"]);
  });

  test("the card and the header name only the colours with stock, unless the article does not count by colour", async () => {
    const chouchous = await scrunchies();
    // An archived size does not keep its colour: blue stays sold out.
    const archived = await createVariant(db, {
      articleModelId: chouchous.id,
      colour: "BLUE",
      sizeValue: "9",
      totalQty: 5,
      availableQty: 5,
    });
    await archiveVariant(archived.id);
    const tutus = await plain();

    const cards = async (filters: { size?: string }) =>
      Object.fromEntries(
        (await listed(filters)).map(({ id, colours }) => [id, colours]),
      );
    expect(await cards({})).toEqual({
      [chouchous.id]: ["Rouge", "Vert"],
      [tutus.id]: ["Rouge", "Bleu"],
    });
    // The size filter does not narrow the names: red has no size 7 left.
    expect((await cards({ size: "7" }))[chouchous.id]).toEqual([
      "Rouge",
      "Vert",
    ]);

    const header = async (id: string) => {
      const detail = await readCatalogueModel(db, id);
      if (!detail) {
        throw new Error("The article has no page.");
      }
      return headerColours(detail).map(({ name }) => name);
    };
    expect(await header(chouchous.id)).toEqual(["Rouge", "Vert"]);
    expect(await header(tutus.id)).toEqual(["Rouge", "Bleu"]);
  });

  test("the detail comes with the setting, each size's colour and its label", async () => {
    const chouchous = await scrunchies();

    const detail = await readCatalogueModel(db, chouchous.id);

    expect(detail?.stockByColour).toBe(true);
    expect(
      detail?.variants.map(({ label, sizeLabel, colour }) => [
        label,
        sizeLabel,
        colour?.name,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ["7 ans · Rouge", "7 ans", "Rouge"],
        ["9 ans · Rouge", "9 ans", "Rouge"],
        ["7 ans · Vert", "7 ans", "Vert"],
      ]),
    );
    expect(
      (await readCatalogueModel(db, (await plain()).id))?.variants[0]?.colour,
    ).toBeNull();
  });
});

describe("filtering on several sizes", () => {
  async function article(name: string, stock: Record<string, number>) {
    const created = await db.articleModel.create({
      data: { name, categoryId: startingCategoryIds.BOTTOM },
    });
    for (const [sizeValue, availableQty] of Object.entries(stock)) {
      await createVariant(db, {
        articleModelId: created.id,
        sizeValue,
        totalQty: 5,
        availableQty,
      });
    }
    return created;
  }

  test("any chosen size lists an article once, counts only those sizes, and pages", async () => {
    const both = await article("Alpha", { "8": 1, "10": 2, "12": 4 });
    const one = await article("Beta", { "8": 0, "10": 3 });
    await article("Gamma", { "12": 5 });
    const filters = parseCatalogueFilters({ size: ["8", "10"] });

    const first = await readCataloguePage(db, filters, null, 1);
    const second = await readCataloguePage(
      db,
      filters,
      decodePageCursor(first.nextCursor ?? "", 1, ["string"]),
      1,
    );

    expect(
      [...first.items, ...second.items].map(({ id, availableQty }) => [
        id,
        availableQty,
      ]),
    ).toEqual([
      [both.id, 3],
      [one.id, 3],
    ]);
    expect(second.nextCursor).toBeNull();
    expect(await countCatalogueModels(db, filters)).toBe(2);
  });
});

describe("reading the catalogue screen", () => {
  // A client that notes each read as it starts and holds the filter options
  // until released, to see whether the list waits for them.
  function heldOptions() {
    const started: string[] = [];
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const client = {
      $queryRaw: async (query: { sql: string }) => {
        const isList = query.sql.includes('AS "sortKey"');
        started.push(isList ? "list" : "option");
        if (!isList) {
          await held;
        }
        return db.$queryRaw(query as Parameters<typeof db.$queryRaw>[0]);
      },
      articleCategory: {
        findMany: async (args: object) => {
          started.push("option");
          await held;
          return db.articleCategory.findMany(args);
        },
      },
    } as unknown as PrismaClient;
    return { client, started, release };
  }

  test("without a size, colour or category, the list does not wait for the options", async () => {
    const listed = await model("Alpha");
    const { client, started, release } = heldOptions();

    const read = readCatalogueScreen(
      client,
      parseCatalogueFilters({ q: "alp" }),
      1,
    );

    // All four reads have started while the three options are still held.
    expect([...started].sort()).toEqual(["list", "option", "option", "option"]);
    release();
    const screen = await read;
    expect(screen.page.items.map(({ id }) => id)).toEqual([listed.id]);
    expect(screen.sizes).not.toEqual([]);
    expect(screen.categories).not.toEqual([]);
  });

  test.each([
    { size: "M" },
    { color: startingColourIds.RED },
    { category: startingCategoryIds.BOTTOM },
  ])("with %o, the list waits for the options", async (address) => {
    const { client, started, release } = heldOptions();

    const read = readCatalogueScreen(client, parseCatalogueFilters(address), 1);

    expect(started).not.toContain("list");
    release();
    await read;
    expect(started).toContain("list");
  });

  test("a size, colour or category no longer offered is ignored", async () => {
    const listed = await model("Alpha");

    const screen = await readCatalogueScreen(
      db,
      parseCatalogueFilters({
        size: "XXL",
        color: startingColourIds.RED,
        category: randomUUID(),
      }),
      1,
    );

    expect(screen.filters).toEqual(noFilters);
    expect(screen.sizeLabel).toBeNull();
    expect(screen.colourName).toBeNull();
    expect(screen.page.items.map(({ id }) => id)).toEqual([listed.id]);
  });

  test("an offered size and category filter the list, in the catalogue's case", async () => {
    const listed = await model("Alpha");
    await model("Beta", "TOP");

    const screen = await readCatalogueScreen(
      db,
      parseCatalogueFilters({
        size: "m",
        category: startingCategoryIds.BOTTOM,
      }),
      1,
    );

    expect(screen.filters.sizes).toEqual(["M"]);
    expect(screen.sizeLabel).toBe("M");
    expect(screen.filters.category).toBe(startingCategoryIds.BOTTOM);
    expect(screen.page.items.map(({ id }) => id)).toEqual([listed.id]);
  });

  test("a value no longer offered leaves the others, and several are not named", async () => {
    const listed = await model("Alpha");
    await createVariant(db, {
      articleModelId: listed.id,
      sizeValue: "7",
      totalQty: 2,
      availableQty: 2,
    });
    const read = (size: string[]) =>
      readCatalogueScreen(db, parseCatalogueFilters({ size }), 1);

    const one = await read(["XXL", "M"]);
    expect(one.filters.sizes).toEqual(["M"]);
    expect(one.sizeLabel).toBe("M");

    const two = await read(["M", "XXL", "7"]);
    expect(two.filters.sizes).toEqual(["7", "M"]);
    expect(two.sizeLabel).toBeNull();
    expect(two.page.items[0]?.availableQty).toBe(5);
  });
});
