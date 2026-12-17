import { describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/health/route";

const connection = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("next/server", () => ({ connection }));

const query = vi.hoisted(() =>
  vi.fn(async () => {
    throw new Error("the health route must not query the database");
  }),
);
vi.mock("@/lib/core/db", () => ({ db: { $queryRaw: query } }));

describe("GET /api/health", () => {
  test("answers 200 signed out with a fixed body and runs no query", async () => {
    const response = await GET();

    expect(connection).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
    expect(query).not.toHaveBeenCalled();
  });
});
