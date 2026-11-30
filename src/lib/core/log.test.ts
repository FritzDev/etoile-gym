import { afterEach, expect, test, vi } from "vitest";
import { describeError, logError, safeLogLine } from "@/lib/core/log";

afterEach(() => vi.restoreAllMocks());

function secretError() {
  return Object.assign(new TypeError("token=do-not-print"), {
    code: "P2002",
    meta: { query: "do-not-print" },
  });
}

test("names the kind of error and its code", () => {
  expect(describeError(secretError())).toBe("TypeError (P2002)");
  expect(describeError(new RangeError("do-not-print"))).toBe("RangeError");
});

test.each(["do-not-print", { password: "do-not-print" }, undefined])(
  "says nothing about a thrown value that is not an error: %j",
  (value) => {
    expect(describeError(value)).toBe("unknown error");
  },
);

test("never logs the message or the fields of an error", () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});

  logError("activation failed", secretError());

  expect(spy.mock.calls).toEqual([["activation failed: TypeError (P2002)"]]);
});

test.each([
  ["Invalid password", "Invalid password"],
  ["User not found: coach@example.com", "User not found: <email>"],
  [
    "Cannot reach postgresql://someone:do-not-print@db.invalid/app now",
    "Cannot reach <url> now",
  ],
  [`Bad token ${"a1B2".repeat(8)}`, "Bad token <redacted>"],
  [`Hash ${"ab".repeat(16)}:${"cd".repeat(64)}`, "Hash <redacted>"],
  ["First line\ntoken=do-not-print", "First line"],
  ["\nInvalid invocation:\n{ token: do-not-print }", "Invalid invocation:"],
])("removes private values from a library message: %j", (message, safe) => {
  expect(safeLogLine(message)).toBe(safe);
});

test("keeps a library message short", () => {
  expect(safeLogLine("word ".repeat(100))).toHaveLength(200);
});
