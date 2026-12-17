import { afterEach, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/health/database/route";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/core/db", () => ({ db: { $queryRaw: query } }));

afterEach(() => {
  vi.restoreAllMocks();
  query.mockReset();
});

describe("GET /api/health/database", () => {
  test("answers 200 when the database answers the query", async () => {
    query.mockResolvedValue([{ "?column?": 1 }]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
    expect(query).toHaveBeenCalledTimes(1);
  });

  test("answers 503 without the error when the database fails, logging only its kind", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    query.mockRejectedValue(
      new TypeError("connect postgresql://user:do-not-print@db.invalid/app"),
    );

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith(
      "Database health check failed: TypeError",
    );
    expect(logged.mock.calls.flat().join(" ")).not.toContain("do-not-print");
  });
});
