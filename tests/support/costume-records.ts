// Invented records for the tests of the costume data model. They are written
// through Prisma, to set a test up: the writes under test use SQL.
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../../src/generated/prisma/client.ts";
import type { SizeType } from "../../src/generated/prisma/enums.ts";

export function createCoach(client: PrismaClient) {
  return client.user.create({
    data: {
      name: "Camille Exemple",
      email: `coach-${randomUUID()}@example.com`,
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
  }: {
    costumeModelId?: string;
    label?: string;
    sizeType?: SizeType;
    sortOrder?: number;
    totalQty?: number;
    availableQty?: number;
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
    },
  });
}

export function createReservation(client: PrismaClient, coachId: string) {
  return client.reservation.create({
    data: {
      coachId,
      teamName: "Équipe d'exemple",
      submissionId: randomUUID(),
      confirmationResult: {},
    },
  });
}
