import { describe, expect, test } from "vitest";
import {
  activationSchema,
  emailSchema,
  nameSchema,
  newPasswordSchema,
  signInSchema,
} from "@/lib/auth/auth-schemas";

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
  test.each([10, 128])("accepts %i characters", (length) => {
    expect(newPasswordSchema.safeParse("a".repeat(length)).success).toBe(true);
  });

  test.each([
    [9, "au moins 10 caractères"],
    [129, "au plus 128 caractères"],
  ])("rejects %i characters with a French message", (length, message) => {
    const result = newPasswordSchema.safeParse("a".repeat(length));

    expect(result.error?.issues[0]?.message).toContain(message);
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
