import { describe, expect, test } from "vitest";
import {
  colourFieldErrors,
  colourSchema,
  colourUpdateSchema,
} from "@/lib/catalogue/colour-schemas";

const colourId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";

const colour = { name: "Rouge", hex: "#e30613", sortOrder: "2" };

describe("colourSchema", () => {
  test("normalizes the name and lowercases the swatch", () => {
    expect(
      colourSchema.parse({
        name: "  Rouge\u200B\u00A0 cerise ",
        hex: " #E30613 ",
        sortOrder: "3",
      }),
    ).toEqual({ name: "Rouge cerise", hex: "#e30613", sortOrder: 3 });
  });

  test.each(["", " ", "\u200B", "\u00A0", "\t\n"])(
    "refuses the blank name %j",
    (name) => {
      const result = colourSchema.safeParse({ ...colour, name });

      expect(result.error?.issues.map((issue) => issue.message)).toContain(
        "Saisissez le nom de la couleur.",
      );
    },
  );

  test("refuses a name longer than 50 characters", () => {
    const result = colourSchema.safeParse({ ...colour, name: "a".repeat(51) });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Le nom de la couleur doit contenir au plus 50 caractères.",
    );
  });

  test.each(["#fff", "#GGGGGG", "e30613", "#e3061", "red", "#e306133"])(
    "refuses the swatch %j",
    (hex) => {
      const result = colourSchema.safeParse({ ...colour, hex });

      expect(result.error?.issues.map((issue) => issue.message)).toContain(
        "Choisissez une nuance au format #rrggbb.",
      );
    },
  );

  test.each([
    ["blank order", "", "Saisissez un ordre."],
    ["fractional order", "1.5", "Saisissez un ordre."],
    ["negative order", "-1", "L’ordre ne peut pas être négatif."],
    ["order above int4", "2147483648", "L’ordre est trop grand."],
  ])("refuses a %s", (_case, sortOrder, message) => {
    const result = colourSchema.safeParse({ ...colour, sortOrder });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      message,
    );
  });

  test("an update names the colour", () => {
    expect(
      colourUpdateSchema.parse({ ...colour, colourId, sortOrder: "1" }),
    ).toEqual({ name: "Rouge", hex: "#e30613", sortOrder: 1, colourId });
    expect(
      colourUpdateSchema.safeParse({ ...colour, colourId: "1" }).success,
    ).toBe(false);
  });
});

describe("colourFieldErrors", () => {
  test("keeps the first message of each field", () => {
    const result = colourSchema.safeParse({
      name: "",
      hex: "nope",
      sortOrder: "-1",
    });
    if (result.success) {
      throw new Error("the schema accepted the form");
    }

    expect(colourFieldErrors(result.error)).toEqual({
      name: "Saisissez le nom de la couleur.",
      hex: "Choisissez une nuance au format #rrggbb.",
      sortOrder: "L’ordre ne peut pas être négatif.",
    });
  });
});
