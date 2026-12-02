// Invented records for the tests of the costume data model. They are written
// through Prisma, to set a test up: the writes under test use SQL.
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../../src/generated/prisma/client.ts";
import type { Color, SizeType } from "../../src/generated/prisma/enums.ts";

export function createCoach(client: PrismaClient) {
  return client.user.create({
    data: {
      name: "Camille Exemple",
      email: `coach-${randomUUID()}@example.com`,
    },
  });
}

// The team a reservation points to. The same invented name gives the same
// team, so two reservations of one team share it, as the app does.
export async function createTeam(
  client: PrismaClient,
  {
    name = "Équipe d'exemple",
    coachIds = [],
  }: { name?: string; coachIds?: string[] } = {},
) {
  const existing = await client.team.findFirst({ where: { name } });
  if (existing) {
    return existing;
  }
  return client.team.create({
    data: {
      name,
      coaches:
        coachIds.length === 0
          ? undefined
          : { connect: coachIds.map((id) => ({ id })) },
    },
  });
}

export function createCostumeModel(client: PrismaClient) {
  return client.costumeModel.create({
    data: { name: "Short d'exemple", category: "BOTTOM" },
  });
}

export async function createVariant(
  client: PrismaClient,
  {
    costumeModelId,
    label = "S",
    sizeType = "CUSTOM",
    sortOrder = 0,
    totalQty = 3,
    availableQty = totalQty,
    colors = [],
  }: {
    costumeModelId?: string;
    label?: string;
    sizeType?: SizeType;
    sortOrder?: number;
    totalQty?: number;
    availableQty?: number;
    colors?: Color[];
  } = {},
) {
  return client.variant.create({
    data: {
      costumeModelId: costumeModelId ?? (await createCostumeModel(client)).id,
      label,
      sizeType,
      sortOrder,
      totalQty,
      availableQty,
      colors: { create: colors.map((color) => ({ color })) },
    },
  });
}

// A reservation with its lines, holding the stock those lines hold, the way
// a confirmation leaves it: what the tests of cancelling and removing start
// from.
export async function createReservation(
  client: PrismaClient,
  coachId: string,
  {
    teamName = "Équipe d'exemple",
    lines = [],
  }: {
    teamName?: string;
    lines?: { variantId: string; quantity: number }[];
  } = {},
) {
  const team = await createTeam(client, {
    name: teamName,
    coachIds: [coachId],
  });
  const reservation = await client.reservation.create({
    data: {
      coachId,
      teamId: team.id,
      teamName,
      submissionId: randomUUID(),
      confirmationResult: {},
      lines: { create: lines },
    },
  });
  for (const { variantId, quantity } of lines) {
    await client.variant.update({
      where: { id: variantId },
      data: { availableQty: { decrement: quantity } },
    });
  }
  return reservation;
}
