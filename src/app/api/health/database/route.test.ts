import { afterEach, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/health/database/route";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/core/db", () => ({ db: { $queryRaw: query } }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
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

  test("retries once when the first attempt fails, as a waking database does", async () => {
    vi.useFakeTimers();
    query
      .mockRejectedValueOnce(
        Object.assign(new Error("P1001"), { code: "P1001" }),
      )
      .mockResolvedValueOnce([{ "?column?": 1 }]);

    const pending = GET();
    await vi.advanceTimersByTimeAsync(500);
    const response = await pending;

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(query).toHaveBeenCalledTimes(2);
  });

  test("answers 503 when the query hangs, without waiting for the platform timeout", async () => {
    vi.useFakeTimers();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    query.mockReturnValue(new Promise(() => {}));

    const pending = GET();
    await vi.advanceTimersByTimeAsync(8000);
    const response = await pending;

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect(query).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith(
      "Database health check failed: HealthCheckTimeoutError",
    );
  });

  test("answers 503 without the error when the database fails, logging only its kind", async () => {
    vi.useFakeTimers();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    query.mockRejectedValue(
      new TypeError("connect postgresql://user:do-not-print@db.invalid/app"),
    );

    const pending = GET();
    await vi.advanceTimersByTimeAsync(500);
    const response = await pending;

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect(query).toHaveBeenCalledTimes(2);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith(
      "Database health check failed: TypeError",
    );
    expect(logged.mock.calls.flat().join(" ")).not.toContain("do-not-print");
  });
});
