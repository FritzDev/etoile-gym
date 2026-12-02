import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { colors } from "@/lib/catalogue/colors";
import { seedCoaches, seedCostumes, seedTeams } from "@/lib/seed/seed-data";

// The mock is read as text, and only its list of costumes is evaluated, on its
// own: nothing is imported from docs/.
type MockCostume = [
  name: string,
  category: "B" | "H" | "R",
  emoji: string,
  colour: string,
  sizes: Record<string, number>,
];

function mockCostumes(): MockCostume[] {
  const html = readFileSync(
    new URL(
      "../../../docs/design/costumes/costumes-mock.html",
      import.meta.url,
    ),
    "utf8",
  );
  const list = /const SEED=(\[[\s\S]*?\])\.map\(/.exec(html)?.[1];
  if (!list) {
    throw new Error("The mock no longer holds its list of costumes.");
  }
  return JSON.parse(
    runInNewContext(`JSON.stringify(${list})`, {}, { timeout: 1000 }),
  );
}

const categories = { B: "BOTTOM", H: "TOP", R: "DRESS_JUMPSUIT" } as const;

// The mock has no size types: this is the type chosen for each of its labels.
const labelsByType = {
  AGE: ["5 ans", "6 ans", "7 ans", "8 ans", "9 ans", "10 ans", "12 ans"],
  LETTER: ["XS", "S", "M", "L", "2XL"],
  NUMBER: ["34", "36"],
  ONE_SIZE: ["TU 4-5 ans"],
  COLOR: ["orange", "violet", "jaune", "rouge", "bleu marine"],
};

const variants = seedCostumes.flatMap((costume) => costume.variants);

describe("the seeded costumes match the mock", () => {
  test("names, categories, labels, their order and quantities", () => {
    const expected = mockCostumes().map(([name, category, , , sizes]) => ({
      name,
      category: categories[category],
      sizes: Object.entries(sizes),
    }));

    expect(
      seedCostumes.map(({ name, category, variants }) => ({
        name,
        category,
        sizes: variants.map(({ label, totalQty }) => [label, totalQty]),
      })),
    ).toEqual(expected);
  });

  test("15 models, 35 variants and 246 items", () => {
    expect(seedCostumes).toHaveLength(15);
    expect(variants).toHaveLength(35);
    expect(variants.reduce((sum, { totalQty }) => sum + totalQty, 0)).toBe(246);
  });

  test("each label has the size type chosen for it", () => {
    const typeOf = Object.fromEntries(
      Object.entries(labelsByType).flatMap(([type, labels]) =>
        labels.map((label) => [label, type]),
      ),
    );
    const mockLabels = mockCostumes().flatMap(([, , , , sizes]) =>
      Object.keys(sizes),
    );

    // Every label of the mock has a type here, and no other label does.
    expect(Object.keys(typeOf).sort()).toEqual([...new Set(mockLabels)].sort());
    for (const { label, sizeType } of variants) {
      expect([label, sizeType]).toEqual([label, typeOf[label]]);
    }
  });

  test("the variants of a model are numbered from 0, in order", () => {
    for (const costume of seedCostumes) {
      expect(costume.variants.map(({ sortOrder }) => sortOrder)).toEqual(
        costume.variants.map((_, index) => index),
      );
    }
  });

  test("every colour is in the fixed list, and a colour variant has one", () => {
    for (const { sizeType, colors: variantColors } of variants) {
      for (const color of variantColors) {
        expect(colors).toContain(color);
      }
      if (sizeType === "COLOR") {
        expect(variantColors.length).toBeGreaterThan(0);
      }
    }
    // The seed writes a colour for all its variants, so that the filter works.
    for (const { colors: variantColors } of variants) {
      expect(variantColors.length).toBeGreaterThan(0);
    }
  });
});

describe("the seeded ids and coaches", () => {
  test("every id is a UUID, and none is used twice", () => {
    const ids = [
      ...seedCostumes,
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
    expect(seedCostumes[0]?.id).toBe("5eed0000-0000-7000-8001-000000000001");
    expect(seedCostumes[14]?.variants[0]?.id).toBe(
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
