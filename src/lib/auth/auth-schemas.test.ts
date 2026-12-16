import { describe, expect, test } from "vitest";
import {
  activationSchema,
  emailSchema,
  nameSchema,
  newPasswordSchema,
  newPasswordSchemaFor,
  signInSchema,
} from "@/lib/auth/auth-schemas";

const block =
  "Hibou-Lanterne-42-Vif-Kmz-8190-Brume-Toit-64-Nuage-Sel-3702-Loup-Banc-";
const longValidPassword = block + block;

describe("emailSchema", () => {
  test("ignores case and surrounding spaces", () => {
    expect(emailSchema.parse("  Coach@Example.COM ")).toBe("coach@example.com");
  });

  test.each(["", "coach", "coach@", "@example.com"])("rejects %j", (value) => {
    expect(emailSchema.safeParse(value).success).toBe(false);
  });
});

describe("nameSchema", () => {
  test("trims the name", () => {
    expect(nameSchema.parse("  Camille Exemple ")).toBe("Camille Exemple");
  });

  test.each(["", "   ", "a".repeat(101)])("rejects %j", (value) => {
    expect(nameSchema.safeParse(value).success).toBe(false);
  });
});

describe("newPasswordSchema", () => {
  test.each([12, 128])("accepts %i characters", (length) => {
    const password = longValidPassword.slice(0, length);

    expect(newPasswordSchema.safeParse(password).success).toBe(true);
  });

  test.each([
    [11, "au moins 12 caractères"],
    [129, "au plus 128 caractères"],
  ])("rejects %i characters with a French message", (length, message) => {
    const result = newPasswordSchema.safeParse(
      `${longValidPassword}${"a".repeat(Math.max(0, length - longValidPassword.length))}`.slice(
        0,
        length,
      ),
    );

    expect(result.error?.issues[0]?.message).toContain(message);
  });

  test.each([
    ["Password2026", "trop courant"],
    ["P@ssw0rd2026", "trop courant"],
    ["aaaaaaaaaaaa", "répéter"],
    ["abcabcabcabc", "répéter"],
    ["123456789012", "suite"],
    ["abcdefghijkl", "suite"],
  ])("rejects the weak password %j in French", (password, message) => {
    const result = newPasswordSchema.safeParse(password);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain(message);
  });

  test("refuses the account's name and the part of its email before @", () => {
    const account = {
      name: "Camille Exemple",
      email: "sacha.dupont@example.com",
    };

    expect(
      newPasswordSchemaFor(account).safeParse("mon-camille-2026").error
        ?.issues[0]?.message,
    ).toContain("votre nom");
    expect(
      newPasswordSchemaFor(account).safeParse("sacha.dupont-2026").error
        ?.issues[0]?.message,
    ).toContain("votre nom");
    expect(
      newPasswordSchemaFor(account).safeParse("Hibou-Lanterne-42").success,
    ).toBe(true);
  });

  test("accepts ordinary words with short keyboard runs and short names inside them", () => {
    expect(
      newPasswordSchema.safeParse("my-property-is-mine-2026").success,
    ).toBe(true);
    expect(
      newPasswordSchemaFor({
        name: "Eva Martin",
        email: "eva.martin@example.com",
      }).safeParse("chevalier-royal-blanc-2026").success,
    ).toBe(true);
  });

  test("accepts a name and an email without a usable part", () => {
    const result = newPasswordSchemaFor({ name: "Li", email: "" }).safeParse(
      "Hibou-Lanterne-42",
    );

    expect(result.success).toBe(true);
  });

  test("keeps spaces: they are part of the password", () => {
    expect(newPasswordSchema.parse("  spaced  out  ")).toBe("  spaced  out  ");
  });
});

describe("signInSchema", () => {
  // An old or imported password may be shorter than today's minimum.
  test("does not apply the new password rules", () => {
    const result = signInSchema.safeParse({
      email: "coach@example.com",
      password: "short",
    });

    expect(result.success).toBe(true);
  });

  test("requires a password", () => {
    const result = signInSchema.safeParse({
      email: "coach@example.com",
      password: "",
    });

    expect(result.success).toBe(false);
  });
});

describe("activationSchema", () => {
  const token = "a".repeat(43);

  test("accepts a token and a password", () => {
    const input = { token, password: "a-long-password" };

    expect(activationSchema.parse(input)).toEqual(input);
  });

  test.each(["", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}=`])(
    "rejects a malformed token: %j",
    (value) => {
      const result = activationSchema.safeParse({
        token: value,
        password: "a-long-password",
      });

      expect(result.success).toBe(false);
    },
  );
});
