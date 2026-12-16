import { expect, test } from "vitest";
import { mixedTargetRefusal } from "@/lib/inventory-import/target";

const local = "postgresql://u:p@localhost:5433/db";
const remote = "postgresql://u:p@db.example.com/db";

test("accepts two local or two remote targets", () => {
  expect(mixedTargetRefusal(local, "http://127.0.0.1:8333")).toBeNull();
  expect(mixedTargetRefusal(remote, "https://files.example.com")).toBeNull();
});

test("refuses a mix", () => {
  expect(mixedTargetRefusal(remote, "http://127.0.0.1:8333")).not.toBeNull();
  expect(mixedTargetRefusal(local, "https://files.example.com")).not.toBeNull();
});
