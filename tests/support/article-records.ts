// Invented records for the tests of the article data model. They are written
// through Prisma, to set a test up: the writes under test use SQL.
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../../src/generated/prisma/client.ts";
import type { SizeType } from "../../src/generated/prisma/enums.ts";
import { startingCategoryIds } from "../../src/lib/catalogue/categories.ts";
import {
  type StartingColourKey,
  startingColourIds,
} from "../../src/lib/catalogue/colors.ts";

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

export async function createArticleModel(
  client: PrismaClient,
  {
    name = "Short d'exemple",
    category = "BOTTOM",
    colours = [],
    stockByColour = false,
  }: {
    name?: string;
    category?: "BOTTOM" | "TOP" | "DRESS_JUMPSUIT";
    // The keys of the starting colours, which emptyDatabase restores.
    colours?: StartingColourKey[];
    stockByColour?: boolean;
  } = {},
) {
  return client.articleModel.create({
    data: {
      name,
      stockByColour,
      categoryId: startingCategoryIds[category],
      colours: {
        create: colours.map((key) => ({ colourId: startingColourIds[key] })),
      },
    },
  });
}

const defaultSizeValues = {
  AGE: "7",
  LETTER: "S",
  NUMBER: "34",
  ONE_SIZE: "ADULT",
  CUSTOM: "CUSTOM",
  NONE: "NONE",
} as const;

// The callers that only name a size get the type its value belongs to.
function inferSizeType(sizeValue: string | undefined): SizeType {
  if (sizeValue === undefined || sizeValue === "CUSTOM") {
    return "CUSTOM";
  }
  if (sizeValue === "ADULT" || sizeValue === "CHILD") {
    return "ONE_SIZE";
  }
  if (/^\d+$/.test(sizeValue)) {
    const number = Number(sizeValue);
    return number >= 32 && number <= 50 && number % 2 === 0 ? "NUMBER" : "AGE";
  }
  return "LETTER";
}

export async function createVariant(
  client: PrismaClient,
  {
    articleModelId,
    sizeType,
    sizeValue,
    sortOrder = 0,
    totalQty = 3,
    availableQty = totalQty,
    colour,
  }: {
    articleModelId?: string;
    // The key of a starting colour: the variant counts its stock in it.
    colour?: StartingColourKey;
    sizeType?: SizeType;
    sizeValue?: string;
    sortOrder?: number;
    totalQty?: number;
    availableQty?: number;
  } = {},
) {
  const type = sizeType ?? inferSizeType(sizeValue);
  return client.variant.create({
    data: {
      articleModelId: articleModelId ?? (await createArticleModel(client)).id,
      sizeValue: sizeValue === undefined ? defaultSizeValues[type] : sizeValue,
      sizeType: type,
      colourId: colour === undefined ? null : startingColourIds[colour],
      sortOrder,
      totalQty,
      availableQty,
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
