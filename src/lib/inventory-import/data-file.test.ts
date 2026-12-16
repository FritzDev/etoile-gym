import { describe, expect, test } from "vitest";
import {
  type DataModel,
  sizeFromLabel,
  validateDataFile,
} from "@/lib/inventory-import/data-file";

function model(changes: Partial<DataModel> = {}): DataModel {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    source: "Sample p1",
    name: "Cape​ d'essai ",
    category: "Hauts",
    colours: [],
    photo: null,
    variants: [{ size: "M", quantity: 2 }],
    ...changes,
  };
}

function errors(...models: DataModel[]) {
  const result = validateDataFile({ newColours: [], leftOut: [], models });
  return result.status === "invalid" ? result.errors : [];
}

describe("validateDataFile", () => {
  test("accepts a file and removes invisible characters", () => {
    const result = validateDataFile({
      newColours: [],
      leftOut: [],
      models: [model()],
    });
    expect(result.status === "ok" && result.data.models[0]?.name).toBe(
      "Cape d'essai",
    );
  });

  test("names the costume of every problem", () => {
    expect(
      errors(
        model({ variants: [{ size: null, quantity: null }] }),
        model({
          source: "Sample p2",
          variants: [
            { size: "M", quantity: 1 },
            { size: "M", quantity: 1 },
          ],
        }),
      ),
    ).toEqual([
      "Sample p1 « Cape d'essai »: size null is in no list.",
      "Sample p1 « Cape d'essai »: the quantity of a size is missing.",
      "Sample p2 « Cape d'essai »: the id is used twice.",
      "Sample p2 « Cape d'essai »: size M appears twice.",
    ]);
  });

  test("asks for a size, unless the costume is left out", () => {
    expect(errors(model({ variants: [] }))).toHaveLength(1);
    expect(errors(model({ variants: [], skip: "Perdu" }))).toEqual([]);
  });

  test("refuses a malformed file", () => {
    expect(errors(model({ name: " " }))[0]).toMatch(
      /^Sample p1: models\.0\.name/,
    );
    expect(validateDataFile(null).status).toBe("invalid");
  });
});

test("reads a size as the screens write it", () => {
  expect(sizeFromLabel("TU enfant")).toEqual({
    sizeType: "ONE_SIZE",
    sizeValue: "CHILD",
  });
  expect(sizeFromLabel("7 ans")?.sizeType).toBe("AGE");
  expect(sizeFromLabel("7ans")).toBeUndefined();
});
