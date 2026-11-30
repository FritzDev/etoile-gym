import { describe, expect, test } from "vitest";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";

describe("normalizeCostumeText", () => {
  test.each([
    ["a zero-width space", "Tu\u200Btus", "Tutus"],
    ["a zero-width joiner", "Tu\u200Ctus", "Tutus"],
    ["a word joiner", "Tu\u2060tus", "Tutus"],
    ["a soft hyphen", "Tu\u00ADtus", "Tutus"],
    ["a byte-order mark", "\uFEFFTutus", "Tutus"],
    ["a decomposed accent", "e\u0301carlate", "écarlate"],
    ["a no-break space", "5\u00A0ans", "5 ans"],
    ["a narrow no-break space", "5\u202Fans", "5 ans"],
    ["a figure space", "5\u2007ans", "5 ans"],
    ["an ideographic space", "5\u3000ans", "5 ans"],
    ["a tab and line breaks", "\t5\nans\r\n", "5 ans"],
    ["several spaces", "  5   ans  ", "5 ans"],
    ["a next line character", "5\u0085ans", "5 ans"],
    ["a NUL character", "Tu\u0000tus", "Tutus"],
    ["another control character", "Tu\u0007tus", "Tutus"],
    ["a control character between two spaces", "A \u0001 B", "A B"],
    ["a NUL between spaces", "A \u0000  B", "A B"],
  ])("removes or folds %s", (_name, value, expected) => {
    expect(normalizeCostumeText(value)).toBe(expected);
  });

  test("keeps the spelling the database accepts", () => {
    expect(normalizeCostumeText("TU 4-5 ans")).toBe("TU 4-5 ans");
    expect(normalizeCostumeText("bleu marine")).toBe("bleu marine");
  });

  test("does nothing twice", () => {
    const once = normalizeCostumeText("  5\u00A0 ans\u200B ");

    expect(normalizeCostumeText(once)).toBe(once);
  });
});
