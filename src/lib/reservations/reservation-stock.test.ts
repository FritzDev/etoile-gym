// The one order every stock change follows (stock rule 4). Tested without
// PostgreSQL: the caller's client records the updates it receives.
import { describe, expect, test, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  restoreReservationStock,
  restoreStock,
} from "@/lib/reservations/reservation-stock";

function recordingClient(
  openLines: { variantId: string; quantity: number }[] = [],
) {
  const updates: {
    where: { id: string };
    data: { availableQty: { increment: number } };
  }[] = [];
  const client = {
    reservationLine: { findMany: vi.fn(async () => openLines) },
    variant: {
      update: vi.fn(
        async (args: {
          where: { id: string };
          data: { availableQty: { increment: number } };
        }) => {
          updates.push(args);
        },
      ),
    },
  } as unknown as PrismaClient;
  return { client, updates };
}

describe("restoreStock", () => {
  test("updates the variants in variant id order, whatever order it got", async () => {
    const { client, updates } = recordingClient();

    await restoreStock(client, [
      { variantId: "b", quantity: 2 },
      { variantId: "c", quantity: 1 },
      { variantId: "a", quantity: 3 },
    ]);

    expect(updates).toEqual([
      { where: { id: "a" }, data: { availableQty: { increment: 3 } } },
      { where: { id: "b" }, data: { availableQty: { increment: 2 } } },
      { where: { id: "c" }, data: { availableQty: { increment: 1 } } },
    ]);
  });

  test("keeps two lines of one variant together", async () => {
    const { client, updates } = recordingClient();

    await restoreStock(client, [
      { variantId: "a", quantity: 1 },
      { variantId: "a", quantity: 2 },
    ]);

    expect(updates.map(({ data }) => data.availableQty.increment)).toEqual([
      1, 2,
    ]);
  });

  test("updates nothing for no line", async () => {
    const { client, updates } = recordingClient();

    await restoreStock(client, []);

    expect(updates).toEqual([]);
  });
});

describe("restoreReservationStock", () => {
  test("reads the open lines of the reservation and puts them back", async () => {
    const { client, updates } = recordingClient([
      { variantId: "b", quantity: 2 },
      { variantId: "a", quantity: 1 },
    ]);

    await restoreReservationStock(client, "reservation-1");

    expect(client.reservationLine.findMany).toHaveBeenCalledWith({
      where: { reservationId: "reservation-1", removedAt: null },
      select: { variantId: true, quantity: true },
    });
    expect(updates.map(({ where }) => where.id)).toEqual(["a", "b"]);
  });
});
