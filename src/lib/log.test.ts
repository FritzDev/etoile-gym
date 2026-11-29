import { afterEach, expect, test, vi } from "vitest";
import { describeError, logError } from "@/lib/log";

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
