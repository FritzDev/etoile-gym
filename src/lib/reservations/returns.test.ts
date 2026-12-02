// The parts of the return engine that need no database: what the losses list
// keeps, and the order it shows.
import { describe, expect, test } from "vitest";
import type { SizeType } from "@/generated/prisma/enums";
import {
  type StartingColourKey,
  startingColours,
} from "@/lib/catalogue/colors";
import {
  type LossLine,
  lossesOf,
  type StoredLossLine,
} from "@/lib/reservations/returns";

function storedColour(key: StartingColourKey) {
  const colour = startingColours.find((row) => row.key === key);
  if (!colour) {
    throw new Error(`the starting colour ${key} is missing`);
  }
  return { ...colour, deactivatedAt: null };
}

function row(overrides: {
  quantity: number;
  returnedQty: number | null;
  returnedAt: Date;
  name: string;
  // null is a colour variant's value, not a missing one.
  sizeValue?: string | null;
  sizeType?: SizeType;
  colors?: StartingColourKey[];
  sortOrder?: number;
  team?: string;
  admin?: string;
}): StoredLossLine {
  return {
    id: `${overrides.name}:${overrides.sizeValue ?? "S"}`,
    reservationId: `reservation-${overrides.team ?? "team"}`,
    quantity: overrides.quantity,
    returnedQty: overrides.returnedQty,
    variant: {
      sizeValue: overrides.sizeValue === undefined ? "S" : overrides.sizeValue,
      sizeType: overrides.sizeType ?? "LETTER",
      colors: (overrides.colors ?? []).map((key) => ({
        colour: storedColour(key),
      })),
      sortOrder: overrides.sortOrder ?? 0,
      costumeModel: { name: overrides.name },
    },
    reservation: {
      teamName: overrides.team ?? "Poussines — pirates",
      returnedAt: overrides.returnedAt,
      coach: { name: "Aline Martin" },
      returnedBy: { name: overrides.admin ?? "Admin Exemple" },
    },
  };
}

describe("lossesOf", () => {
  test("keeps only what did not all come back, with its missing quantity", () => {
    const losses = lossesOf([
      row({
        quantity: 3,
        returnedQty: 2,
        returnedAt: new Date(),
        name: "Tutus rouges",
        sizeValue: "7",
        sizeType: "AGE",
      }),
      row({
        quantity: 2,
        returnedQty: 2,
        returnedAt: new Date(),
        name: "Jupes bleues",
      }),
    ]);

    expect(losses).toHaveLength(1);
    expect(losses[0]).toMatchObject({
      costumeModelName: "Tutus rouges",
      label: "7 ans",
      quantity: 3,
      returnedQty: 2,
      missingQty: 1,
    });
  });

  test("shows the most recent return first, then orders lines as the catalogue does", () => {
    const older = new Date("2026-06-01T10:00:00.000Z");
    const newer = new Date("2026-06-02T10:00:00.000Z");
    // A model whose text order differs from its variants' sort order.
    const losses = lossesOf([
      row({
        quantity: 2,
        returnedQty: 1,
        returnedAt: older,
        name: "Zorro",
        sizeValue: "10",
        sizeType: "AGE",
        sortOrder: 1,
      }),
      row({
        quantity: 2,
        returnedQty: 0,
        returnedAt: older,
        name: "Zorro",
        sizeValue: "8",
        sizeType: "AGE",
        sortOrder: 0,
      }),
      row({
        quantity: 1,
        returnedQty: 0,
        returnedAt: newer,
        name: "Abracadabra",
      }),
    ]);

    expect(
      losses.map(({ costumeModelName, label }) => [costumeModelName, label]),
    ).toEqual([
      ["Abracadabra", "S"],
      ["Zorro", "8 ans"],
      ["Zorro", "10 ans"],
    ]);
  });

  test("orders two one-size lines of one sort order by their list", () => {
    const at = new Date("2026-06-01T10:00:00.000Z");
    const losses = lossesOf([
      row({
        quantity: 1,
        returnedQty: 0,
        returnedAt: at,
        name: "Zorro",
        sizeType: "ONE_SIZE",
        sizeValue: "CHILD",
      }),
      row({
        quantity: 1,
        returnedQty: 0,
        returnedAt: at,
        name: "Zorro",
        sizeType: "ONE_SIZE",
        sizeValue: "ADULT",
      }),
    ]);

    expect(losses.map(({ label }) => label)).toEqual([
      "TU adulte",
      "TU enfant",
    ]);
  });

  test("orders two colour lines of one sort order by their label", () => {
    const at = new Date("2026-06-01T10:00:00.000Z");
    const losses = lossesOf([
      row({
        quantity: 1,
        returnedQty: 0,
        returnedAt: at,
        name: "Zorro",
        sizeType: "COLOR",
        sizeValue: null,
        colors: ["PINK"],
      }),
      row({
        quantity: 1,
        returnedQty: 0,
        returnedAt: at,
        name: "Zorro",
        sizeType: "COLOR",
        sizeValue: null,
        colors: ["BLUE"],
      }),
    ]);

    expect(losses.map(({ label }) => label)).toEqual(["Bleu", "Rose"]);
  });

  test("names the coach, the team and the admin of the return", () => {
    const [loss] = lossesOf([
      row({
        quantity: 4,
        returnedQty: 1,
        returnedAt: new Date("2026-06-01T10:00:00.000Z"),
        name: "Tutus rouges",
        sizeValue: "7",
        sizeType: "AGE",
        team: "Minimes — étoiles",
        admin: "Bruno Petit",
      }),
    ]);
    if (!loss) {
      throw new Error("the loss is missing");
    }
    const named: LossLine = loss;
    expect(named.teamName).toBe("Minimes — étoiles");
    expect(named.coachName).toBe("Aline Martin");
    expect(named.returnedByName).toBe("Bruno Petit");
  });

  // The database check for RETURNED guarantees an admin exists; the guard
  // only keeps the screen honest if one is ever missing.
  test("survives a row whose return has no admin, and one that recorded nothing", () => {
    const rows = [
      {
        ...row({
          quantity: 1,
          returnedQty: 0,
          returnedAt: new Date("2026-06-01T10:00:00.000Z"),
          name: "Tutus rouges",
          sizeValue: "7",
          sizeType: "AGE",
        }),
        reservation: {
          teamName: "Poussines — pirates",
          returnedAt: new Date("2026-06-01T10:00:00.000Z"),
          coach: { name: "Aline Martin" },
          returnedBy: null,
        },
      },
      // A line no return ever answered counts as fully missing.
      {
        ...row({
          quantity: 2,
          returnedQty: null,
          returnedAt: new Date("2026-06-01T10:00:00.000Z"),
          name: "Jupes bleues",
        }),
      },
    ];

    const losses = lossesOf(rows);

    expect(losses).toHaveLength(2);
    // « Jupes bleues » sorts before « Tutus rouges » within one return.
    expect(losses[0]).toMatchObject({
      costumeModelName: "Jupes bleues",
      returnedQty: 0,
      missingQty: 2,
      returnedByName: "Admin Exemple",
    });
    // A missing admin stays missing instead of a made-up name.
    expect(losses[1]?.returnedByName).toBe(null);
  });
});
