import { describe, expect, test } from "vitest";
import {
  COMMON_PASSWORDS,
  containsAccountInfo,
  hasRepeatedPattern,
  hasSequentialPattern,
  isCommonPassword,
  scorePassword,
} from "@/lib/auth/password-strength";

describe("isCommonPassword", () => {
  test.each([
    "password",
    "PASSWORD",
    "P@ssw0rd",
    "p@ssw0rd2026",
    "MotDePasse2026",
    "pass-word",
    "p.a.s.s.w.o.r.d",
    "passw0rd!",
    "p@ssw0rd!2026",
  ])("refuses the common password %j", (password) => {
    expect(isCommonPassword(password)).toBe(true);
  });

  test.each([
    "Hibou-Lanterne-42",
    "mnpzrtvxwqab2026",
    "----",
    "mnpzrtvxwqab",
    "camille2026",
  ])("accepts the invented password %j", (password) => {
    expect(isCommonPassword(password)).toBe(false);
  });

  test("has no duplicate, blank or whitespace entries", () => {
    expect(new Set(COMMON_PASSWORDS).size).toBe(COMMON_PASSWORDS.length);
    expect(
      COMMON_PASSWORDS.every(
        (word) =>
          word.length > 0 &&
          word === word.trim() &&
          word === word.toLowerCase() &&
          !/\s/.test(word),
      ),
    ).toBe(true);
  });
});

describe("hasRepeatedPattern", () => {
  test.each([
    "aaaaaaaaaaaa",
    "abcabcabcabc",
    "abababababab",
    "AbAbAbAb",
    "xyabcabcabc",
  ])("refuses %j", (password) => {
    expect(hasRepeatedPattern(password)).toBe(true);
  });

  test.each(["aaa", "mnpzrtvxwqab", "ababxy", "ababac"])(
    "accepts %j",
    (password) => {
      expect(hasRepeatedPattern(password)).toBe(false);
    },
  );
});

describe("hasSequentialPattern", () => {
  test.each([
    "123456789012",
    "abcdefghijkl",
    "987654321098",
    "xqwerty",
    "poiuytrewq",
    "abcdefghijABCD",
  ])("refuses %j", (password) => {
    expect(hasSequentialPattern(password)).toBe(true);
  });

  test.each([
    "mnpzrtvxwqab",
    "abdc",
    "abac",
    "Hibou-Lanterne-42",
    "my-property-is-mine-2026",
  ])("accepts %j", (password) => {
    expect(hasSequentialPattern(password)).toBe(false);
  });
});

describe("containsAccountInfo", () => {
  const account = {
    name: "Camille Exemple",
    email: "sacha.dupont@example.com",
  };

  test.each([
    "CAMILLE-2026",
    "camilleexemple-2026",
    "c4mille-2026",
    "sacha-2026",
    "sachadupont-2026",
  ])("refuses %j", (password) => {
    expect(containsAccountInfo(password, account)).toBe(true);
  });

  test.each(["Hibou-Lanterne-42", "camille-2026"])(
    "accepts %j when it is not part of the account",
    (password) => {
      expect(containsAccountInfo(password, { name: "Noa" })).toBe(false);
    },
  );

  test("ignores an account with no usable name or email", () => {
    expect(containsAccountInfo("Hibou-Lanterne-42", {})).toBe(false);
  });

  test.each([
    [{ name: "Eva Martin" }, "chevalier-royal-blanc-2026"],
    [{ name: "Roy Martin" }, "chevalier-royal-blanc-2026"],
    [{ name: "Max Dupont" }, "maximum-clipper-2026"],
    [{ name: "Roy" }, "chevalier-royal-blanc-2026"],
  ])(
    "accepts %j when the short name only appears inside a word: %j",
    (shortAccount, password) => {
      expect(containsAccountInfo(password, shortAccount)).toBe(false);
    },
  );

  test("refuses a short whole name used as a token", () => {
    expect(containsAccountInfo("roy-2026-secret", { name: "Roy" })).toBe(true);
  });
});

describe("scorePassword", () => {
  test("scores an empty password 0", () => {
    expect(scorePassword("")).toBe(0);
  });

  test.each([
    "Password2026",
    "p@ssw0rd2026",
    "aaaaaaaaaaaa",
    "123456789012",
    "court",
  ])("scores the weak password %j 1", (password) => {
    expect(scorePassword(password)).toBe(1);
  });

  test("scores 12 lowercase characters 2", () => {
    expect(scorePassword("mnpzrtvxwqab")).toBe(2);
  });

  test("scores 12 characters with two character classes 3", () => {
    expect(scorePassword("mnpzrtvxwqab3")).toBe(3);
  });

  test("scores 16 lowercase characters 3", () => {
    expect(scorePassword("mnpzrtvxwqabklmp")).toBe(3);
  });

  test("scores 20 characters 4", () => {
    expect(scorePassword("mnpzrtvxwqabklmpzrvt")).toBe(4);
  });

  test("scores 16 characters with two classes 4", () => {
    expect(scorePassword("Mnpzrtvxwqabklmp")).toBe(4);
  });

  test("scores 12 characters with three classes 4", () => {
    expect(scorePassword("Mnpzrtvxwqab3")).toBe(4);
  });

  test("uses the given minimum length", () => {
    expect(scorePassword("mnpzrtvxwqab", 13)).toBe(1);
  });

  test("scores a 10,000-character password 1 without scanning it", () => {
    let seed = 1;
    let long = "";
    for (let index = 0; index < 10_000; index += 1) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      long += String.fromCharCode(97 + (seed % 26));
    }

    const started = performance.now();
    expect(scorePassword(long)).toBe(1);
    expect(performance.now() - started).toBeLessThan(200);
  });
});
