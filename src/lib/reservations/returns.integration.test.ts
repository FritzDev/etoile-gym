// The return engine on a real PostgreSQL: recording what came back, what a
// refusal leaves alone, and the list of all losses ("Stock rules" in
// docs/TECHNICAL_PLAN.md, rules 4, 6 and 8; docs/DECISIONS.md, 010 and 028).
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { db } from "@/lib/core/db";
import { decodePageCursor, type PageCursor } from "@/lib/core/pagination";
import {
  checkOutReservation,
  readAdminReservation,
} from "@/lib/reservations/admin-reservations";
import {
  createReservation,
  createVariant,
} from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";
import { readWholeList } from "../../../tests/support/whole-list";
import { parseLossFilters, readLossesPages, recordReturn } from "./returns";

beforeEach(() => emptyDatabase(db));

const allLosses = (filters: ReturnType<typeof parseLossFilters>) =>
  readWholeList((pageSize) => readLossesPages(db, filters, 1, null, pageSize));

// What the Server Actions do: each change is one transaction.
const checkOut = (input: Parameters<typeof checkOutReservation>[1]) =>
  db.$transaction((tx) => checkOutReservation(tx, input));
const record = (input: Parameters<typeof recordReturn>[1]) =>
  db.$transaction((tx) => recordReturn(tx, input));

// What the handout screen sends with a checkout.
const versionOf = async (reservationId: string) =>
  (
    await db.reservation.findUniqueOrThrow({
      where: { id: reservationId },
    })
  ).updatedAt.toISOString();

function createUser(name: string, role: "COACH" | "ADMIN" = "COACH") {
  return db.user.create({
    data: {
      name,
      email: `${role.toLowerCase()}-${randomUUID()}@example.com`,
      role,
    },
  });
}

const variantOf = async (id: string) =>
  db.variant.findUniqueOrThrow({ where: { id } });

const lineOf = async (id: string) =>
  db.reservationLine.findUniqueOrThrow({ where: { id } });

// A checked-out reservation with one line per variant, holding the stock its
// lines hold, the way a checkout leaves it. Three variants are booked for 2,
// 3 and 1 pieces; a fourth line is removed before the handout, its stock
// already back.
async function checkedOutReservation(coachId: string, adminId: string) {
  const quantities = [2, 3, 1];
  const variants = [];
  for (const [sortOrder, quantity] of quantities.entries()) {
    const variant = await createVariant(db, {
      sizeValue: String(sortOrder + 2),
      totalQty: 10,
      availableQty: 10,
    });
    variants.push({ ...variant, quantity });
  }
  // A line that was removed before the handout: its stock went back then.
  const gone = await createVariant(db, { sizeValue: "L", totalQty: 10 });
  const reservation = await createReservation(db, coachId, {
    teamName: "Poussines — pirates",
    lines: [
      ...variants.map(({ id, quantity }) => ({
        variantId: id,
        quantity,
      })),
      { variantId: gone.id, quantity: 4 },
    ],
  });
  const [removedLine] = await db.reservationLine.findMany({
    where: { reservationId: reservation.id, variantId: gone.id },
  });
  if (!removedLine) {
    throw new Error("the removed line is missing");
  }
  await db.reservationLine.update({
    where: { id: removedLine.id },
    data: { removedAt: new Date() },
  });
  await db.variant.update({
    where: { id: gone.id },
    data: { availableQty: { increment: 4 } },
  });
  await checkOut({
    reservationId: reservation.id,
    adminId,
    version: await versionOf(reservation.id),
  });
  const lines = await db.reservationLine.findMany({
    where: { reservationId: reservation.id, removedAt: null },
    orderBy: { variantId: "asc" },
  });
  return { variants, gone, reservation, lines };
}

describe("recording a return", () => {
  // The answers keyed by what was booked: the 2-piece line comes back one
  // short, the 3-piece line whole, the 1-piece line not at all.
  const answerFor = (quantity: number) =>
    quantity === 2 ? 1 : quantity === 3 ? 3 : 0;
  const answersOf = (lines: { id: string; quantity: number }[]) =>
    lines.map(({ id, quantity }) => ({
      lineId: id,
      returnedQty: answerFor(quantity),
    }));

  test("closes the reservation, sets a returned quantity on every line that was not removed, and settles the stock once", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const { variants, gone, reservation, lines } = await checkedOutReservation(
      coach.id,
      admin.id,
    );
    if (lines.length !== 3) {
      throw new Error("the reservation needs three open lines");
    }

    const result = await record({
      reservationId: reservation.id,
      adminId: admin.id,
      lines: answersOf(lines),
    });

    expect(result).toEqual({ status: "returned" });
    const row = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(row.status).toBe("RETURNED");
    expect(row.returnedAt).toEqual(expect.any(Date));
    expect(row.returnedById).toBe(admin.id);
    // Returned quantities are set only by a return, on every line that was
    // not removed (docs/DECISIONS.md, 028).
    for (const { id, quantity } of lines) {
      expect(await lineOf(id)).toMatchObject({
        returnedQty: answerFor(quantity),
      });
    }
    const removedLine = await db.reservationLine.findFirstOrThrow({
      where: { reservationId: reservation.id, removedAt: { not: null } },
    });
    expect(removedLine.returnedQty).toBeNull();

    // Stock rule 8: available goes up by what came back, total goes down by
    // the rest. The removed line's variant is untouched.
    for (const { id, quantity } of variants) {
      expect(await variantOf(id)).toMatchObject({
        availableQty: 10 - quantity + answerFor(quantity),
        totalQty: 10 - (quantity - answerFor(quantity)),
      });
    }
    expect(await variantOf(gone.id)).toMatchObject({
      availableQty: 10,
      totalQty: 10,
    });
  }, 30_000);

  test("a return of everything restores the stock and loses nothing", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const { variants, reservation, lines } = await checkedOutReservation(
      coach.id,
      admin.id,
    );

    const result = await record({
      reservationId: reservation.id,
      adminId: admin.id,
      lines: lines.map(({ id, quantity }) => ({
        lineId: id,
        returnedQty: quantity,
      })),
    });

    expect(result).toEqual({ status: "returned" });
    for (const { id } of variants) {
      expect(await variantOf(id)).toMatchObject({
        availableQty: 10,
        totalQty: 10,
      });
    }
  }, 30_000);

  test("the history afterwards shows the missing quantities, the date and the admin", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const { reservation, lines } = await checkedOutReservation(
      coach.id,
      admin.id,
    );

    await record({
      reservationId: reservation.id,
      adminId: admin.id,
      lines: answersOf(lines),
    });

    const history = await readAdminReservation(db, reservation.id);
    if (!history) {
      throw new Error("the reservation is missing");
    }
    expect(history.status).toBe("RETURNED");
    expect(history.returnedAt).toEqual(expect.any(Date));
    expect(history.returnedByName).toBe("Admin Exemple");
    const missing = history.lines.filter(
      ({ returnedQty, quantity }) =>
        returnedQty !== null && returnedQty < quantity,
    );
    expect(missing.map(({ label }) => label)).toEqual(["2 ans", "4 ans"]);
    expect(
      missing.map(({ quantity, returnedQty }) => [quantity, returnedQty]),
    ).toEqual([
      [2, 1],
      [1, 0],
    ]);
  }, 30_000);
});

describe("a refused return", () => {
  test("says not found for a reservation that never existed", async () => {
    const admin = await createUser("Admin Exemple", "ADMIN");

    expect(
      await record({
        reservationId: randomUUID(),
        adminId: admin.id,
        lines: [{ lineId: randomUUID(), returnedQty: 1 }],
      }),
    ).toEqual({ status: "not-found" });
  });

  test("refuses a reservation that is not checked out, changing nothing", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reserved = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [line] = await db.reservationLine.findMany({
      where: { reservationId: reserved.id },
    });
    if (!line) {
      throw new Error("the reservation needs a line");
    }

    const result = await record({
      reservationId: reserved.id,
      adminId: admin.id,
      lines: [{ lineId: line.id, returnedQty: 2 }],
    });

    expect(result).toEqual({ status: "not-checked-out" });
    expect(
      (await db.reservation.findUniqueOrThrow({ where: { id: reserved.id } }))
        .status,
    ).toBe("RESERVED");
    expect((await lineOf(line.id)).returnedQty).toBeNull();
    expect((await variantOf(variant.id)).availableQty).toBe(3);
  }, 30_000);

  test("refuses a second return of the same reservation", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const { reservation, lines } = await checkedOutReservation(
      coach.id,
      admin.id,
    );
    await record({
      reservationId: reservation.id,
      adminId: admin.id,
      lines: lines.map(({ id, quantity }) => ({
        lineId: id,
        returnedQty: quantity,
      })),
    });

    expect(
      await record({
        reservationId: reservation.id,
        adminId: admin.id,
        lines: lines.map(({ id, quantity }) => ({
          lineId: id,
          returnedQty: quantity,
        })),
      }),
    ).toEqual({ status: "not-checked-out" });
    // The first return's answers stand.
    for (const { id, quantity } of lines) {
      expect((await lineOf(id)).returnedQty).toBe(quantity);
    }
  }, 30_000);

  test.each([
    [
      "an answer is missing for one open line",
      (lines: { id: string; quantity: number }[]) => [
        { lineId: lines[0]?.id ?? "", returnedQty: 1 },
      ],
    ],
    [
      "an answer names a line that is not on the reservation",
      (lines: { id: string; quantity: number }[]) => [
        ...lines.map(({ id, quantity }) => ({
          lineId: id,
          returnedQty: quantity,
        })),
        { lineId: randomUUID(), returnedQty: 0 },
      ],
    ],
    [
      "an answer is beyond what was booked",
      (lines: { id: string; quantity: number }[]) => [
        { lineId: lines[0]?.id ?? "", returnedQty: 99 },
        ...lines
          .slice(1)
          .map(({ id, quantity }) => ({ lineId: id, returnedQty: quantity })),
      ],
    ],
    [
      "the same line is answered twice",
      (lines: { id: string; quantity: number }[]) => [
        { lineId: lines[0]?.id ?? "", returnedQty: 1 },
        { lineId: lines[0]?.id ?? "", returnedQty: 2 },
        ...lines
          .slice(1)
          .map(({ id, quantity }) => ({ lineId: id, returnedQty: quantity })),
      ],
    ],
    ["no line is answered at all", () => []],
  ])(
    "refuses a return where %s, changing nothing",
    async (_case, buildLines) => {
      const coach = await createUser("Aline Martin");
      const admin = await createUser("Admin Exemple", "ADMIN");
      const { variants, reservation, lines } = await checkedOutReservation(
        coach.id,
        admin.id,
      );

      const result = await record({
        reservationId: reservation.id,
        adminId: admin.id,
        lines: buildLines(lines),
      });

      expect(result).toEqual({ status: "invalid-lines" });
      expect(
        (
          await db.reservation.findUniqueOrThrow({
            where: { id: reservation.id },
          })
        ).status,
      ).toBe("CHECKED_OUT");
      for (const { id } of lines) {
        expect((await lineOf(id)).returnedQty).toBeNull();
      }
      for (const { id, quantity } of variants) {
        expect(await variantOf(id)).toMatchObject({
          availableQty: 10 - quantity,
          totalQty: 10,
        });
      }
    },
    30_000,
  );
});

describe("the list of all losses", () => {
  test("lists what did not come back, with the team, the coach, the date and the admin", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const { reservation, lines } = await checkedOutReservation(
      coach.id,
      admin.id,
    );
    // The 2-piece line comes back one short, the 3-piece line whole, the
    // 1-piece line not at all.
    const answerFor = (quantity: number) =>
      quantity === 2 ? 1 : quantity === 3 ? 3 : 0;
    await record({
      reservationId: reservation.id,
      adminId: admin.id,
      lines: lines.map(({ id, quantity }) => ({
        lineId: id,
        returnedQty: answerFor(quantity),
      })),
    });

    const losses = await allLosses(parseLossFilters({}));

    // The fully returned line lost nothing and stays out.
    expect(losses).toHaveLength(2);
    expect(losses.map(({ label, missingQty }) => [label, missingQty])).toEqual([
      ["2 ans", 1],
      ["4 ans", 1],
    ]);
    expect(losses[0]).toMatchObject({
      teamName: "Poussines — pirates",
      coachName: "Aline Martin",
      returnedAt: expect.any(Date),
      returnedByName: "Admin Exemple",
    });
  }, 30_000);

  test("is empty while nothing has been returned, or nothing was lost", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const { reservation, lines } = await checkedOutReservation(
      coach.id,
      admin.id,
    );

    expect(await allLosses(parseLossFilters({}))).toEqual([]);
    await record({
      reservationId: reservation.id,
      adminId: admin.id,
      lines: lines.map(({ id, quantity }) => ({
        lineId: id,
        returnedQty: quantity,
      })),
    });

    expect(await allLosses(parseLossFilters({}))).toEqual([]);
  }, 30_000);
});

describe("the losses list pages", () => {
  test("pages every loss once on a connection whose TimeZone is not UTC", async () => {
    const admin = await createUser("Admin Exemple", "ADMIN");
    const coach = await createUser("Aline Martin");
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 30 });
    const lineIds: string[] = [];
    for (const [index, teamName] of [
      "Poussines A",
      "Poussines B",
      "Poussines C",
    ].entries()) {
      const reservation = await createReservation(db, coach.id, {
        teamName,
        lines: [{ variantId: variant.id, quantity: 1 }],
      });
      await checkOut({
        reservationId: reservation.id,
        adminId: admin.id,
        version: await versionOf(reservation.id),
      });
      const [line] = await db.reservationLine.findMany({
        where: { reservationId: reservation.id },
      });
      if (!line) {
        throw new Error("the reservation needs a line");
      }
      await record({
        reservationId: reservation.id,
        adminId: admin.id,
        lines: [{ lineId: line.id, returnedQty: 0 }],
      });
      await db.reservation.update({
        where: { id: reservation.id },
        data: {
          returnedAt: new Date(Date.UTC(2026, 0, 1, 10, -index * 10)),
        },
      });
      lineIds.push(line.id);
    }

    // The cursor must name the same instant whatever the connection's
    // TimeZone: a session set to Paris must not shift the comparison and
    // skip a loss between two pages.
    const { downloaded, firstPageCursor } = await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL TimeZone = 'Europe/Paris'`;
        const ids: string[] = [];
        let cursor: PageCursor | null = null;
        let firstPageCursor: PageCursor | null = null;
        do {
          const page = await readLossesPages(
            tx,
            parseLossFilters({}),
            1,
            cursor,
            2,
          );
          ids.push(...page.items.map(({ id }) => id));
          cursor = decodePageCursor(page.nextCursor, 3, [
            "date",
            "string",
            "number",
          ]);
          firstPageCursor ??= cursor;
        } while (cursor !== null);
        return { downloaded: ids, firstPageCursor };
      },
    );

    expect(downloaded).toHaveLength(lineIds.length);
    expect(new Set(downloaded)).toEqual(new Set(lineIds));
    expect(firstPageCursor?.key[0]).toEqual(
      new Date(Date.UTC(2026, 0, 1, 9, 50)),
    );
  }, 60_000);

  test("reads two lines at a time without a duplicate, and searches the coach", async () => {
    const admin = await createUser("Admin Exemple", "ADMIN");
    for (const name of ["Aline Martin", "Bruno Petit"]) {
      const coach = await createUser(name);
      const { reservation, lines } = await checkedOutReservation(
        coach.id,
        admin.id,
      );
      await record({
        reservationId: reservation.id,
        adminId: admin.id,
        lines: lines.map(({ id }) => ({ lineId: id, returnedQty: 0 })),
      });
    }

    const first = await readLossesPages(db, parseLossFilters({}), 1, null, 2);
    expect(first.items).toHaveLength(2);
    const cursor = decodePageCursor(first.nextCursor, 3, [
      "date",
      "string",
      "number",
    ]);
    expect(cursor).not.toBeNull();

    const second = await readLossesPages(
      db,
      parseLossFilters({}),
      1,
      cursor,
      2,
    );
    expect(second.items).toHaveLength(2);
    const downloaded = [...first.items, ...second.items].map(({ id }) => id);
    expect(new Set(downloaded).size).toBe(4);

    const search = await readLossesPages(db, parseLossFilters({ q: "bruno" }));
    expect(search.items).toHaveLength(3);
    expect(search.items.every(({ coachName }) => coachName === "Bruno Petit"));
  }, 60_000);

  test("keeps a long return's lines in the screen's order across a page boundary", async () => {
    const admin = await createUser("Admin Exemple", "ADMIN");
    const coach = await createUser("Aline Martin");
    // One line per model, booked for one piece each, then all lost: a single
    // return whose lines span more than one page.
    const variants = [];
    for (const name of [
      "Zèbre à paillettes",
      "Abeille dorée",
      "Mésange bleue",
    ]) {
      const model = await db.articleModel.create({
        data: { name, categoryId: startingCategoryIds.TOP },
      });
      variants.push(
        await createVariant(db, {
          articleModelId: model.id,
          sizeValue: "7",
          totalQty: 3,
          availableQty: 3,
        }),
      );
    }
    const reservation = await createReservation(db, coach.id, {
      teamName: "Poussines — pirates",
      lines: variants.map(({ id }) => ({ variantId: id, quantity: 1 })),
    });
    await checkOut({
      reservationId: reservation.id,
      adminId: admin.id,
      version: await versionOf(reservation.id),
    });
    const lines = await db.reservationLine.findMany({
      where: { reservationId: reservation.id },
    });
    await record({
      reservationId: reservation.id,
      adminId: admin.id,
      lines: lines.map(({ id }) => ({ lineId: id, returnedQty: 0 })),
    });

    const first = await readLossesPages(db, parseLossFilters({}), 1, null, 2);
    const cursor = decodePageCursor(first.nextCursor, 3, [
      "date",
      "string",
      "number",
    ]);
    const second = await readLossesPages(
      db,
      parseLossFilters({}),
      1,
      cursor,
      2,
    );
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(1);
    // The model order the screen shows, not the line ids' order.
    expect(
      [...first.items, ...second.items].map(
        ({ articleModelName }) => articleModelName,
      ),
    ).toEqual(["Abeille dorée", "Mésange bleue", "Zèbre à paillettes"]);
  }, 60_000);
});
