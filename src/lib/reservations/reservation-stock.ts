// Putting a reservation's stock back on its variants ("Stock rules" in
// docs/TECHNICAL_PLAN.md; docs/DECISIONS.md, 010 and 028). Shared by a coach's
// cancellation and line removal and by an admin's cancellation. Server only.
// The caller holds the reservation row's lock and runs in one transaction, so
// the lines read here cannot change while stock goes back.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

type Client = PrismaClient | Prisma.TransactionClient;

// What the open lines took goes back (stock rule 7). A removed line already
// gave its quantity back, so it is not here.
export async function restoreReservationStock(
  client: Client,
  reservationId: string,
) {
  const lines = await client.reservationLine.findMany({
    where: { reservationId, removedAt: null },
    select: { variantId: true, quantity: true },
  });
  await restoreStock(client, lines);
}

// A relative increment, never a read written back (stock rule 2). Stock rule
// 4: every stock change follows one order, by variant id, so simultaneous
// operations cannot deadlock on the variant rows. Byte order is the same for
// every caller: localeCompare would follow the server's locale instead.
export async function restoreStock(
  client: Client,
  lines: { variantId: string; quantity: number }[],
) {
  const ordered = [...lines].sort((a, b) =>
    a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0,
  );
  for (const { variantId, quantity } of ordered) {
    await client.variant.update({
      where: { id: variantId },
      data: { availableQty: { increment: quantity } },
    });
  }
}
