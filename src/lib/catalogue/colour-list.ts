// The colours (« Couleurs ») admins keep: create, rename, change the swatch
// and order, deactivate and reactivate. A colour is never deleted, because the
// costume models that have it keep it (docs/DECISIONS.md, 036 and 045). Server
// only. The Server Actions check the session and the role and validate the
// input before calling these.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  type ColourOption,
  type ColourRef,
  compareColours,
} from "@/lib/catalogue/colors";
import {
  defaultPageSize,
  firstListValue,
  type PageBatch,
  type PageCursor,
  parseListSearch,
  readLimit,
  takePageBatch,
} from "@/lib/core/pagination";

type Client = PrismaClient | Prisma.TransactionClient;

export type ColourSummary = ColourOption & {
  deactivated: boolean;
  // How many costume models, archived or not, carry the colour.
  modelCount: number;
};

// The order a new colour starts at, read from the whole list: the page on
// screen may not hold the highest one.
export async function nextColourSortOrder(client: Client) {
  const highest = await client.colour.aggregate({ _max: { sortOrder: true } });
  return (highest._max.sortOrder ?? -1) + 1;
}

export async function listColours(client: Client): Promise<ColourSummary[]> {
  const rows = await client.colour.findMany({
    select: {
      id: true,
      name: true,
      hex: true,
      sortOrder: true,
      deactivatedAt: true,
      _count: { select: { models: true } },
    },
  });
  return rows
    .map(({ deactivatedAt, _count, ...colour }) => ({
      ...colour,
      deactivated: deactivatedAt !== null,
      modelCount: _count.models,
    }))
    .sort(compareColours);
}

// --- Reading a page -----------------------------------------------------------

export type ColourStateFilter = "all" | "active" | "deactivated";

export type ColourFilters = {
  search: string;
  state: ColourStateFilter;
};

export type ColourFiltersInput = {
  [key: string]: string | string[] | undefined;
};

export function parseColourFilters(input: ColourFiltersInput): ColourFilters {
  const state = firstListValue(input.state);
  return {
    search: parseListSearch(input.q),
    // Active rows only unless the address asks otherwise (docs/DECISIONS.md,
    // 050): an admin list never loads the archived rows by default.
    state:
      state === "all" || state === "deactivated" ? state : ("active" as const),
  };
}

export function hasActiveColourFilters(filters: ColourFilters) {
  return filters.search !== "" || filters.state !== "active";
}

type ColourIdRow = { id: string; sortOrder: number; nameKey: string };

async function readColourIdRows(
  client: Client,
  filters: ColourFilters,
  cursor: PageCursor | null,
  take: number,
) {
  const conditions: Prisma.Sql[] = [];
  if (filters.search !== "") {
    conditions.push(Prisma.sql`strpos(
      "colour_name_key"(c."name"),
      "colour_name_key"(${filters.search})
    ) > 0`);
  }
  if (filters.state === "active") {
    conditions.push(Prisma.sql`c."deactivatedAt" IS NULL`);
  } else if (filters.state === "deactivated") {
    conditions.push(Prisma.sql`c."deactivatedAt" IS NOT NULL`);
  }
  if (cursor !== null) {
    const order = Number(cursor.key[0] ?? 0);
    const nameKey = String(cursor.key[1] ?? "");
    conditions.push(Prisma.sql`(
      c."sortOrder" > ${order}
      OR (
        c."sortOrder" = ${order}
        AND (
          "colour_name_key"(c."name") > ${nameKey}
          OR (
            "colour_name_key"(c."name") = ${nameKey}
            AND c."id" > ${cursor.id}
          )
        )
      )
    )`);
  }
  const where =
    conditions.length === 0
      ? Prisma.empty
      : Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
  return client.$queryRaw<ColourIdRow[]>(Prisma.sql`
    SELECT c."id", c."sortOrder",
      "colour_name_key"(c."name") AS "nameKey"
    FROM "Colour" c
    ${where}
    ORDER BY c."sortOrder", "colour_name_key"(c."name"), c."id"
    LIMIT ${take}
  `);
}

// The colours list, one page at a time, with the pages the address claims.
export async function readColoursPages(
  client: Client,
  filters: ColourFilters,
  pageCount = 1,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageBatch<ColourSummary>> {
  const take = pageSize * pageCount;
  const ids = await readColourIdRows(client, filters, cursor, readLimit(take));
  const rows = await client.colour.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    select: {
      id: true,
      name: true,
      hex: true,
      sortOrder: true,
      deactivatedAt: true,
      _count: { select: { models: true } },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const page = takePageBatch(ids, pageSize, pageCount, (row) => [
    row.sortOrder,
    row.nameKey,
  ]);
  return {
    items: page.items.flatMap(({ id }) => {
      const row = byId.get(id);
      return row
        ? [
            {
              id: row.id,
              name: row.name,
              hex: row.hex,
              sortOrder: row.sortOrder,
              deactivated: row.deactivatedAt !== null,
              modelCount: row._count.models,
            },
          ]
        : [];
    }),
    nextCursor: page.nextCursor,
    pages: page.pages,
  };
}

// What the costume model forms and the catalogue filter offer: the active
// colours only, in the list's order. A deactivated colour is still shown where
// it is history, never as a choice.
export async function listActiveColours(client: Client): Promise<ColourRef[]> {
  const colours = await client.colour.findMany({
    where: { deactivatedAt: null },
    select: { id: true, name: true, hex: true, sortOrder: true },
  });
  return colours
    .sort(compareColours)
    .map((colour) => ({ ...colour, active: true }));
}

// The name as the database compares it: ignoring case and accents.
async function findByName(client: Client, name: string) {
  const [colour] = await client.$queryRaw<
    { id: string; deactivatedAt: Date | null }[]
  >`
    SELECT "id", "deactivatedAt" FROM "Colour"
    WHERE "colour_name_key"("name") = "colour_name_key"(${name})
    LIMIT 1`;
  return colour ?? null;
}

// Two admins naming a colour at the same moment must not both pass the read
// below: the lock is taken on the name as the database compares it, so the
// second waits and then sees the first one's colour. $executeRaw, because the
// lock returns no column.
async function lockName(tx: Prisma.TransactionClient, name: string) {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(
      hashtext('etoile-gym:colour-name'),
      hashtext("colour_name_key"(${name})))`;
}

function hasCode(error: unknown, code: string) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

async function nameTakenByRace(client: Client, name: string, error: unknown) {
  const raced = await findByName(client, name);
  if (!raced) {
    throw error;
  }
  return {
    status: "name-taken" as const,
    deactivated: raced.deactivatedAt !== null,
    colourId: raced.id,
  };
}

export type CreateColourResult =
  | { status: "created"; colourId: string }
  | { status: "name-taken"; deactivated: boolean; colourId: string };

export async function createColour(
  client: PrismaClient,
  { name, hex, sortOrder }: { name: string; hex: string; sortOrder: number },
): Promise<CreateColourResult> {
  try {
    return await client.$transaction(async (tx) => {
      await lockName(tx, name);
      const existing = await findByName(tx, name);
      if (existing) {
        return {
          status: "name-taken" as const,
          deactivated: existing.deactivatedAt !== null,
          colourId: existing.id,
        };
      }
      const colour = await tx.colour.create({
        data: { name, hex, sortOrder },
        select: { id: true },
      });
      return { status: "created" as const, colourId: colour.id };
    });
  } catch (error) {
    if (!hasCode(error, "P2002")) {
      throw error;
    }
    return nameTakenByRace(client, name, error);
  }
}

export type UpdateColourResult =
  | { status: "updated" }
  | { status: "not-found" }
  | { status: "name-taken"; deactivated: boolean; colourId: string };

// One form carries the name, the swatch and the order: renaming a colour shows
// everywhere at once because every screen derives its label from this row.
export async function updateColour(
  client: PrismaClient,
  {
    colourId,
    name,
    hex,
    sortOrder,
  }: { colourId: string; name: string; hex: string; sortOrder: number },
): Promise<UpdateColourResult> {
  try {
    return await client.$transaction(async (tx) => {
      const colour = await tx.colour.findUnique({
        where: { id: colourId },
        select: { id: true },
      });
      if (!colour) {
        return { status: "not-found" as const };
      }
      await lockName(tx, name);
      const existing = await findByName(tx, name);
      if (existing && existing.id !== colourId) {
        return {
          status: "name-taken" as const,
          deactivated: existing.deactivatedAt !== null,
          colourId: existing.id,
        };
      }
      const changed = await tx.colour.updateMany({
        where: { id: colourId },
        data: { name, hex, sortOrder },
      });
      return changed.count === 1
        ? { status: "updated" as const }
        : { status: "not-found" as const };
    });
  } catch (error) {
    if (!hasCode(error, "P2002")) {
      throw error;
    }
    return nameTakenByRace(client, name, error);
  }
}

export type ColourStateResult =
  | { status: "deactivated" | "reactivated" }
  | { status: "not-found" | "already-deactivated" | "not-deactivated" };

// The conditional update names the expected state, so two admins acting at the
// same moment get one change and one refusal, the way teams do.
export async function setColourDeactivated(
  client: Client,
  { colourId, deactivated }: { colourId: string; deactivated: boolean },
): Promise<ColourStateResult> {
  const changed = await client.colour.updateMany({
    where: deactivated
      ? { id: colourId, deactivatedAt: null }
      : { id: colourId, deactivatedAt: { not: null } },
    data: { deactivatedAt: deactivated ? new Date() : null },
  });
  if (changed.count === 1) {
    return { status: deactivated ? "deactivated" : "reactivated" };
  }
  const colour = await client.colour.findUnique({
    where: { id: colourId },
    select: { deactivatedAt: true },
  });
  if (!colour) {
    return { status: "not-found" };
  }
  return {
    status: deactivated ? "already-deactivated" : "not-deactivated",
  };
}
