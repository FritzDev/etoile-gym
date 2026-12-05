"use server";

import { z } from "zod";
import {
  type AccountSummary,
  parseAccountFilters,
  readAccountsPages,
} from "@/lib/accounts/accounts";
import { checkAccess } from "@/lib/auth/session";
import {
  type ModelSummary,
  parseModelFilters,
  readArchivedModelsPages,
} from "@/lib/catalogue/catalogue";
import {
  type CatalogueListItem,
  readCataloguePage,
} from "@/lib/catalogue/catalogue-browse";
import {
  type ColourSummary,
  parseColourFilters,
  readColoursPages,
} from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import { type CursorValueType, decodePageCursor } from "@/lib/core/pagination";
import {
  type AdminReservation,
  parseAdminReservationFilters,
  readAdminReservationsPages,
} from "@/lib/reservations/admin-reservations";
import {
  type MyReservation,
  parseMyReservationFilters,
  readMyReservationsPages,
} from "@/lib/reservations/my-reservations";
import {
  type LossPageItem,
  parseLossFilters,
  readLossesPages,
} from "@/lib/reservations/returns";
import {
  parseTeamFilters,
  readTeamAccountsPages,
  readTeamsPages,
  type TeamAccount,
  type TeamSummary,
} from "@/lib/teams/teams";

export type ListPageResult<T> =
  | { status: "ok"; items: T[]; nextCursor: string | null }
  | { status: "refused" | "invalid" };

const cursorSchema = z.string().min(1).max(2048);
const searchSchema = z.string().max(100);
const roleSchema = z.enum(["all", "ADMIN", "COACH"]);
const stateSchema = z.enum(["all", "active", "deactivated"]);
const statusSchema = z.enum([
  "RESERVED",
  "CHECKED_OUT",
  "RETURNED",
  "CANCELLED",
]);
const categorySchema = z.enum(["BOTTOM", "TOP", "DRESS_JUMPSUIT"]).nullable();
const uuidSchema = z.uuid();

const nameKey: CursorValueType[] = ["string"];
const dateKey: CursorValueType[] = ["date"];
const colourKey: CursorValueType[] = ["number", "string"];
const lossKey: CursorValueType[] = ["date", "string", "number"];

function cursorOf(raw: string, keyTypes: readonly CursorValueType[]) {
  return decodePageCursor(raw, keyTypes.length, keyTypes);
}

// The accounts, one page at a time. An admin only.
export async function loadAccountsPage(
  input: unknown,
): Promise<ListPageResult<AccountSummary>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = z
    .object({
      cursor: cursorSchema,
      filters: z.object({ search: searchSchema, role: roleSchema }),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = cursorOf(parsed.data.cursor, nameKey);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const filters = parseAccountFilters({
    q: parsed.data.filters.search,
    role: parsed.data.filters.role,
  });
  const page = await readAccountsPages(db, filters, 1, cursor);
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}

// The teams, one page at a time. An admin only.
export async function loadTeamsPage(
  input: unknown,
): Promise<ListPageResult<TeamSummary>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = z
    .object({
      cursor: cursorSchema,
      filters: z.object({ search: searchSchema, state: stateSchema }),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = cursorOf(parsed.data.cursor, nameKey);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const filters = parseTeamFilters({
    q: parsed.data.filters.search,
    state: parsed.data.filters.state,
  });
  const page = await readTeamsPages(db, filters, 1, cursor);
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}

// The members of one team, one page at a time. An admin only.
export async function loadTeamAccountsPage(
  input: unknown,
): Promise<ListPageResult<TeamAccount>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = z
    .object({
      cursor: cursorSchema,
      filters: z.object({ teamId: uuidSchema, search: searchSchema }),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = cursorOf(parsed.data.cursor, nameKey);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const page = await readTeamAccountsPages(db, parsed.data.filters, 1, cursor);
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}

// The colours, one page at a time. An admin only.
export async function loadColoursPage(
  input: unknown,
): Promise<ListPageResult<ColourSummary>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = z
    .object({
      cursor: cursorSchema,
      filters: z.object({ search: searchSchema, state: stateSchema }),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = cursorOf(parsed.data.cursor, colourKey);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const filters = parseColourFilters({
    q: parsed.data.filters.search,
    state: parsed.data.filters.state,
  });
  const page = await readColoursPages(db, filters, 1, cursor);
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}

// The active models of the admin catalogue, one page at a time. An admin only.
export async function loadModelsPage(
  input: unknown,
): Promise<ListPageResult<CatalogueListItem>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = z
    .object({
      cursor: cursorSchema,
      filters: z.object({ search: searchSchema, category: categorySchema }),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = cursorOf(parsed.data.cursor, nameKey);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const filters = parseModelFilters({
    q: parsed.data.filters.search,
    category: parsed.data.filters.category ?? undefined,
  });
  const page = await readCataloguePage(
    db,
    {
      ...filters,
      size: null,
      color: null,
      availability: "all",
    },
    cursor,
  );
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}

// The archived models of the admin catalogue, one page at a time. An admin
// only.
export async function loadArchivedModelsPage(
  input: unknown,
): Promise<ListPageResult<ModelSummary>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = z
    .object({
      cursor: cursorSchema,
      filters: z.object({ search: searchSchema, category: categorySchema }),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = cursorOf(parsed.data.cursor, nameKey);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const filters = parseModelFilters({
    q: parsed.data.filters.search,
    category: parsed.data.filters.category ?? undefined,
  });
  const page = await readArchivedModelsPages(db, filters, 1, cursor);
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}

// The admin reservations, one page at a time. An admin only.
export async function loadAdminReservationsPage(
  input: unknown,
): Promise<ListPageResult<AdminReservation>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = z
    .object({
      cursor: cursorSchema,
      filters: z.object({
        search: searchSchema,
        status: statusSchema.nullable(),
        teamId: uuidSchema.nullable(),
      }),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = cursorOf(parsed.data.cursor, dateKey);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const filters = parseAdminReservationFilters({
    q: parsed.data.filters.search,
    status: parsed.data.filters.status ?? "all",
    team: parsed.data.filters.teamId ?? undefined,
  });
  const page = await readAdminReservationsPages(db, filters, 1, cursor);
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}

// The coach's own reservations, one page at a time. A coach only.
export async function loadMyReservationsPage(
  input: unknown,
): Promise<ListPageResult<MyReservation>> {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = z
    .object({
      cursor: cursorSchema,
      filters: z.object({
        search: searchSchema,
        status: statusSchema.nullable(),
      }),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = cursorOf(parsed.data.cursor, dateKey);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const filters = parseMyReservationFilters({
    q: parsed.data.filters.search,
    status: parsed.data.filters.status ?? "",
  });
  const page = await readMyReservationsPages(
    db,
    { coachId: access.user.id },
    filters,
    1,
    cursor,
  );
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}

// The losses, one page at a time. An admin only.
export async function loadLossesPage(
  input: unknown,
): Promise<ListPageResult<LossPageItem>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = z
    .object({
      cursor: cursorSchema,
      filters: z.object({ search: searchSchema }),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = cursorOf(parsed.data.cursor, lossKey);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const filters = parseLossFilters({ q: parsed.data.filters.search });
  const page = await readLossesPages(db, filters, 1, cursor);
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}
