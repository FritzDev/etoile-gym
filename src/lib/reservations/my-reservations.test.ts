// The raise's bounded retry of a failed decrement, tested without
// PostgreSQL: the fake client answers the raise's own statements, so the
// loop's decisions are the only thing under test.
import { describe, expect, test, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { changeMyReservationLine } from "@/lib/reservations/my-reservations";

// A client whose database answers the raise's statements: the reservation is
// RESERVED and the coach's own, the team is linked and active, the booking
// window is open, nothing is archived, and the conditional decrement answers
// whatever the test scripts, with a re-read of the script's stock.
function raiseClient({
  decrements,
  reRead,
}: {
  decrements: number[];
  reRead: number;
}) {
  const answers = [...decrements];
  const updateMany = vi.fn(async () => ({
    count: answers.shift() ?? 0,
  }));
  const client = {
    $queryRaw: vi.fn(async (strings: readonly string[]) => {
      const sql = strings.join("");
      if (sql.includes("FOR UPDATE")) {
        return [{ teamId: "team-1" }];
      }
      if (sql.includes('"_CoachTeams"')) {
        return [{ name: "Équipe une" }];
      }
      if (sql.includes('"BookingWindow"')) {
        return [
          {
            opensAt: new Date(0),
            closesAt: new Date(4_102_444_800_000),
            closedAt: null,
            now: new Date(),
          },
        ];
      }
      if (sql.includes("statement_timestamp")) {
        return [{ now: new Date() }];
      }
      if (sql.includes('FOR SHARE OF "m"')) {
        return [{ archivedAt: null, modelArchivedAt: null }];
      }
      if (sql.includes('FROM "ArticleVariant"')) {
        return [{ availableQty: reRead, archivedAt: null }];
      }
      throw new Error(`unexpected query: ${sql}`);
    }),
    reservationLine: {
      findFirst: vi.fn(async () => ({ variantId: "variant-1", quantity: 2 })),
    },
    variant: { updateMany },
    $executeRaw: vi.fn(async () => 1),
  } as unknown as PrismaClient;
  return { client, updateMany };
}

const input = {
  coachId: "coach-1",
  reservationId: "reservation-1",
  lineId: "line-1",
  quantity: 3,
};

describe("changeMyReservationLine's decrement retries", () => {
  test("a failed decrement is tried again when the re-read still covers it", async () => {
    const { client, updateMany } = raiseClient({
      decrements: [0, 1],
      reRead: 1,
    });

    const result = await changeMyReservationLine(client, input);

    expect(result).toEqual({ status: "changed" });
    expect(updateMany).toHaveBeenCalledTimes(2);
  });

  test("a short answer waits for the attempts, even when the re-read keeps showing stock", async () => {
    const { client, updateMany } = raiseClient({
      decrements: [0, 0, 0],
      reRead: 1,
    });

    const result = await changeMyReservationLine(client, input);

    expect(result).toEqual({ status: "short" });
    expect(updateMany).toHaveBeenCalledTimes(3);
  });

  test("a re-read below the difference answers short at once", async () => {
    const { client, updateMany } = raiseClient({
      decrements: [0],
      reRead: 0,
    });

    const result = await changeMyReservationLine(client, input);

    expect(result).toEqual({ status: "short" });
    expect(updateMany).toHaveBeenCalledTimes(1);
  });
});
