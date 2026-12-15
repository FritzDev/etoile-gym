"use server";

import { z } from "zod";
import {
  type AccountSummary,
  parseAccountFilters,
  readAccountsPages,
} from "@/lib/accounts/accounts";
import { checkAccess } from "@/lib/auth/session";
import {
  type ModelListItem,
  parseModelFilters,
  readModelPages,
} from "@/lib/catalogue/catalogue";
import { categorySchema } from "@/lib/catalogue/catalogue-schemas";
import {
  type CategorySummary,
  parseCategoryFilters,
  readCategoryPages,
} from "@/lib/catalogue/category-list";
import {
  type ColourSummary,
  parseColourFilters,
  readColoursPages,
} from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import {
  type CursorValueType,
  decodePageCursor,
  type PageCursor,
  type PageSlice,
} from "@/lib/core/pagination";
import { reservationStatusSchema } from "@/lib/reservations/admin-reservation-schemas";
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
import { teamIdSchema } from "@/lib/teams/team-schemas";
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
const modelStateSchema = z.enum(["all", "active", "archived"]);
const myReservationTabSchema = z.enum(["current", "past"]);

const accountsFiltersSchema = z.object({
  search: searchSchema,
  role: roleSchema,
  state: stateSchema,
});
const searchStateFiltersSchema = z.object({
  search: searchSchema,
  state: stateSchema,
});
const teamAccountsFiltersSchema = z.object({ teamId: teamIdSchema });
const stateOnlyFiltersSchema = z.object({ state: stateSchema });
const modelsFiltersSchema = z.object({
  search: searchSchema,
  category: categorySchema.nullable(),
  state: modelStateSchema,
});
const adminReservationsFiltersSchema = z.object({
  search: searchSchema,
  status: reservationStatusSchema.nullable(),
  teamId: teamIdSchema.nullable(),
});
const myReservationsFiltersSchema = z.object({ tab: myReservationTabSchema });
const lossesFiltersSchema = z.object({ search: searchSchema });

const nameKey: CursorValueType[] = ["string"];
const dateKey: CursorValueType[] = ["date"];
const colourKey: CursorValueType[] = ["number", "string"];
// The categories share the colours' cursor shape: a sort order then a name key.
const categoryKey = colourKey;
const lossKey: CursorValueType[] = ["date", "string", "number"];

async function readListPage<T extends { id: string }, Filters>(
  input: unknown,
  filtersSchema: z.ZodType<Filters>,
  keyTypes: readonly CursorValueType[],
  read: (filters: Filters, cursor: PageCursor) => Promise<PageSlice<T>>,
): Promise<ListPageResult<T>> {
  const parsed = z
    .object({ cursor: cursorSchema, filters: filtersSchema })
    .safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = decodePageCursor(
    parsed.data.cursor,
    keyTypes.length,
    keyTypes,
  );
  if (cursor === null) {
    return { status: "invalid" };
  }
  const page = await read(parsed.data.filters, cursor);
  return { status: "ok", items: page.items, nextCursor: page.nextCursor };
}

// The accounts, one page at a time. An admin only.
export async function loadAccountsPage(
  input: unknown,
): Promise<ListPageResult<AccountSummary>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  return readListPage(
    input,
    accountsFiltersSchema,
    nameKey,
    (filters, cursor) => {
      const parsed = parseAccountFilters({
        q: filters.search,
        role: filters.role,
        state: filters.state,
      });
      return readAccountsPages(db, parsed, 1, cursor);
    },
  );
}

// The teams, one page at a time. An admin only.
export async function loadTeamsPage(
  input: unknown,
): Promise<ListPageResult<TeamSummary>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  return readListPage(
    input,
    searchStateFiltersSchema,
    nameKey,
    (filters, cursor) => {
      const parsed = parseTeamFilters({
        q: filters.search,
        state: filters.state,
      });
      return readTeamsPages(db, parsed, 1, cursor);
    },
  );
}

// The members of one team, one page at a time. An admin only.
export async function loadTeamAccountsPage(
  input: unknown,
): Promise<ListPageResult<TeamAccount>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  return readListPage(
    input,
    teamAccountsFiltersSchema,
    nameKey,
    (filters, cursor) => readTeamAccountsPages(db, filters, 1, cursor),
  );
}

// The colours, one page at a time. An admin only.
export async function loadColoursPage(
  input: unknown,
): Promise<ListPageResult<ColourSummary>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  return readListPage(
    input,
    searchStateFiltersSchema,
    colourKey,
    (filters, cursor) => {
      const parsed = parseColourFilters({
        q: filters.search,
        state: filters.state,
      });
      return readColoursPages(db, parsed, 1, cursor);
    },
  );
}

// The categories, one page at a time. An admin only.
export async function loadCategoriesPage(
  input: unknown,
): Promise<ListPageResult<CategorySummary>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  return readListPage(
    input,
    stateOnlyFiltersSchema,
    categoryKey,
    (filters, cursor) => {
      const parsed = parseCategoryFilters({ state: filters.state });
      return readCategoryPages(db, parsed, 1, cursor);
    },
  );
}

// The models of the admin catalogue, one page at a time. An admin only.
export async function loadModelsPage(
  input: unknown,
): Promise<ListPageResult<ModelListItem>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  return readListPage(
    input,
    modelsFiltersSchema,
    nameKey,
    (filters, cursor) => {
      const parsed = parseModelFilters({
        q: filters.search,
        category: filters.category ?? undefined,
        state: filters.state,
      });
      return readModelPages(db, parsed, 1, cursor);
    },
  );
}

// The admin reservations, one page at a time. An admin only.
export async function loadAdminReservationsPage(
  input: unknown,
): Promise<ListPageResult<AdminReservation>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  return readListPage(
    input,
    adminReservationsFiltersSchema,
    dateKey,
    (filters, cursor) => {
      const parsed = parseAdminReservationFilters({
        q: filters.search,
        status: filters.status ?? "all",
        team: filters.teamId ?? undefined,
      });
      return readAdminReservationsPages(db, parsed, 1, cursor);
    },
  );
}

// The coach's own reservations, one page at a time. A coach only.
export async function loadMyReservationsPage(
  input: unknown,
): Promise<ListPageResult<MyReservation>> {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const coachId = access.user.id;
  return readListPage(
    input,
    myReservationsFiltersSchema,
    dateKey,
    (filters, cursor) => {
      const parsed = parseMyReservationFilters({ tab: filters.tab });
      return readMyReservationsPages(db, { coachId }, parsed, 1, cursor);
    },
  );
}

// The losses, one page at a time. An admin only.
export async function loadLossesPage(
  input: unknown,
): Promise<ListPageResult<LossPageItem>> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: "refused" };
  }
  return readListPage(
    input,
    lossesFiltersSchema,
    lossKey,
    (filters, cursor) => {
      const parsed = parseLossFilters({ q: filters.search });
      return readLossesPages(db, parsed, 1, cursor);
    },
  );
}
