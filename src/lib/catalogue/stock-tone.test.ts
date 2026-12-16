import { describe, expect, test } from "vitest";
import { stockTone } from "@/lib/catalogue/stock-tone";

describe("stockTone", () => {
  test("warns on the last piece, and settles above it", () => {
    expect(stockTone(5)).toBe("success");
    expect(stockTone(1)).toBe("warning");
  });

  test("marks a sold out size, and not an empty model nobody sells", () => {
    expect(stockTone(0)).toBe("danger");
    expect(stockTone(0, true)).toBe("danger");
  });
});
