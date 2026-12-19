import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { startingColours } from "@/lib/catalogue/colors";
import { sizeValues, variantLabel } from "@/lib/catalogue/sizes";
import { seedArticles, seedCoaches, seedTeams } from "@/lib/seed/seed-data";

// The mock is read as text, and only its list of articles is evaluated, on its
// own: nothing is imported from docs/.
type MockArticle = [
  name: string,
  category: "B" | "H" | "R",
  emoji: string,
  colour: string,
  sizes: Record<string, number>,
];

function mockArticles(): MockArticle[] {
  const html = readFileSync(
    new URL(
      "../../../docs/design/costumes/costumes-mock.html",
      import.meta.url,
    ),
    "utf8",
  );
  const list = /const SEED=(\[[\s\S]*?\])\.map\(/.exec(html)?.[1];
  if (!list) {
    throw new Error("The mock no longer holds its list of articles.");
  }
  return JSON.parse(
    runInNewContext(`JSON.stringify(${list})`, {}, { timeout: 1000 }),
  );
}

const categories = { B: "BOTTOM", H: "TOP", R: "DRESS_JUMPSUIT" } as const;

// The mock's category letter, found back from the row's id: the seed links its
// models to the rows the migration creates (docs/DECISIONS.md, 067).
const categoryKeyOf = (categoryId: string) => {
  for (const [key, id] of Object.entries(startingCategoryIds)) {
    if (id === categoryId) {
      return key;
    }
  }
  throw new Error(
    `The seed names a category row that does not exist: ${categoryId}`,
  );
};

const variants = seedArticles.flatMap((article) => article.variants);

describe("the seeded articles match the mock", () => {
  test("names, categories, the order of sizes and quantities", () => {
    const expected = mockArticles().map(([name, category, , , sizes]) => ({
      name,
      category: categories[category],
      // Paréos indiens gave each colour its own quantity in the mock; colours
      // now belong to the model and stock is counted per size, so the seed
      // keeps their total on one child size.
      quantities:
        name === "Paréos indiens"
          ? [Object.values(sizes).reduce((sum, quantity) => sum + quantity, 0)]
          : Object.values(sizes),
    }));

    expect(
      seedArticles.map(({ name, categoryId, variants }) => ({
        name,
        category: categoryKeyOf(categoryId),
        quantities: variants.map(({ totalQty }) => totalQty),
      })),
    ).toEqual(expected);
  });

  test("15 models, 31 variants and 246 items", () => {
    expect(seedArticles).toHaveLength(15);
    expect(variants).toHaveLength(31);
    expect(variants.reduce((sum, { totalQty }) => sum + totalQty, 0)).toBe(246);
  });

  test("each stored size is a value of its type's list", () => {
    for (const { sizeType, sizeValue } of variants) {
      expect(sizeValues[sizeType]).toContain(sizeValue);
    }
  });

  test("the labels follow the lists, so the invalid mock label is replaced", () => {
    const labelOf = (name: string, index: number) => {
      const variant = seedArticles
        .find((article) => article.name === name)
        ?.variants.at(index);
      if (!variant) {
        throw new Error(`no variant ${index} for ${name}`);
      }
      return variantLabel(variant);
    };

    // The mock says « TU 4-5 ans », which no fixed list allows: the seed uses
    // the child one-size value instead.
    expect(labelOf("Tutus rouges", 0)).toBe("TU enfant");
    expect(labelOf("Jupes dorées", 1)).toBe("7 ans");
    expect(labelOf("T-shirt or", 0)).toBe("34");
    expect(labelOf("Costume velours rouge", 0)).toBe("2XL");
    // The mock's five colour "sizes" are now one size and five model colours.
    expect(labelOf("Paréos indiens", 0)).toBe("TU enfant");
  });

  test("the variants of a model are numbered from 0, in order", () => {
    for (const article of seedArticles) {
      expect(article.variants.map(({ sortOrder }) => sortOrder)).toEqual(
        article.variants.map((_, index) => index),
      );
    }
  });

  test("every colour of a model is a starting colour", () => {
    const keys = startingColours.map(({ key }) => key);
    for (const { colours } of seedArticles) {
      for (const colour of colours) {
        expect(keys).toContain(colour);
      }
      // The seed writes at least one colour per article, so that the filter
      // works.
      expect(colours.length).toBeGreaterThan(0);
    }
    // Paréos indiens has the five colours the mock gave it as "sizes".
    expect(seedArticles[2]?.colours).toEqual([
      "ORANGE",
      "PURPLE",
      "YELLOW",
      "RED",
      "NAVY",
    ]);
  });
});

describe("the seeded ids and coaches", () => {
  test("every id is a UUID, and none is used twice", () => {
    const ids = [
      ...seedArticles,
      ...variants,
      ...seedCoaches,
      ...seedTeams,
    ].map(({ id }) => id);

    for (const id of ids) {
      expect(z.uuid().safeParse(id).success).toBe(true);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  // A changed id would make the next run insert the row a second time.
  test("the ids stay the same from one version to the next", () => {
    expect(seedArticles[0]?.id).toBe("5eed0000-0000-7000-8001-000000000001");
    expect(seedArticles[14]?.variants[0]?.id).toBe(
      "5eed0000-0000-7000-8002-000000001501",
    );
    expect(seedCoaches[0]?.id).toBe("5eed0000-0000-7000-8003-000000000001");
    expect(seedTeams[0]?.id).toBe("5eed0000-0000-7000-8004-000000000001");
  });

  test("three teams: one coach has several, and one team is shared", () => {
    expect(seedTeams.map(({ name }) => name)).toEqual([
      "Poussines",
      "Benjamins",
      "Minimes",
    ]);
    const perCoach = new Map<string, number>();
    for (const coachId of seedTeams.flatMap((team) => team.coachIds)) {
      perCoach.set(coachId, (perCoach.get(coachId) ?? 0) + 1);
    }
    expect([...perCoach.values()]).toContain(2);
    expect(seedTeams.some((team) => team.coachIds.length > 1)).toBe(true);
    for (const coachId of seedTeams.flatMap((team) => team.coachIds)) {
      expect(seedCoaches.map(({ id }) => id)).toContain(coachId);
    }
  });

  test("three coaches, with invented addresses and no other role", () => {
    expect(seedCoaches).toHaveLength(3);
    for (const coach of seedCoaches) {
      expect(coach.email).toMatch(/^[a-z.]+@example\.com$/);
      expect(coach.role).toBe("COACH");
      expect(Object.keys(coach).sort()).toEqual([
        "email",
        "id",
        "name",
        "role",
      ]);
    }
  });
});
