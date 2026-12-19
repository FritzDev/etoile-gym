// The admin reservations engine on a real PostgreSQL: the grouped, filtered
// and searchable list, the handout screen's read, checkout and cancellation
// ("Stock rules" in docs/TECHNICAL_PLAN.md; docs/DECISIONS.md, 010 and 028).
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { db } from "@/lib/core/db";
import { decodePageCursor, type PageCursor } from "@/lib/core/pagination";
import {
  type CancelReservationResult,
  type CheckOutReservationResult,
  cancelReservation,
  checkOutReservation,
  countAdminReservations,
  parseAdminReservationFilters,
  readAdminReservation,
  readAdminReservationsPages,
} from "@/lib/reservations/admin-reservations";
import { changeMyReservationLine } from "@/lib/reservations/my-reservations";
import {
  createArticleModel,
  createReservation,
  createVariant,
} from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

// What the Server Actions do: each change is one transaction.
const cancel = (input: Parameters<typeof cancelReservation>[1]) =>
  db.$transaction((tx) => cancelReservation(tx, input));
const checkOut = (input: Parameters<typeof checkOutReservation>[1]) =>
  db.$transaction((tx) => checkOutReservation(tx, input));

// What the handout screen sends: the version its read of the reservation
// showed.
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

const availableOf = async (id: string) =>
  (await db.variant.findUniqueOrThrow({ where: { id } })).availableQty;

const reservationOf = (id: string) =>
  db.reservation.findUniqueOrThrow({ where: { id } });

const linesOf = (id: string) =>
  db.reservationLine.findMany({ where: { reservationId: id } });

describe("the admin list", () => {
  test("reads every reservation with its coach, teams and lines, newest first", async () => {
    const aline = await createUser("Aline Martin");
    const bruno = await createUser("Bruno Petit");
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 9 });
    const pirates = await createReservation(db, aline.id, {
      teamName: "Poussines — pirates",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const acros = await createReservation(db, aline.id, {
      teamName: "Benjamins — acros",
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const stars = await createReservation(db, bruno.id, {
      teamName: "Minimes — étoiles",
      lines: [{ variantId: variant.id, quantity: 3 }],
    });
    for (const [index, reservation] of [pirates, acros, stars].entries()) {
      await db.reservation.update({
        where: { id: reservation.id },
        data: { createdAt: new Date(Date.UTC(2026, 0, 1, 10, index)) },
      });
    }
    // A deactivated team is read with the coach, marked as such: only the
    // person summary hides it (docs/DECISIONS.md, 042).
    await db.team.create({
      data: {
        name: "Anciennes — archives",
        deactivatedAt: new Date(),
        coaches: { connect: { id: aline.id } },
      },
    });

    const page = await readAdminReservationsPages(
      db,
      parseAdminReservationFilters({ status: "all" }),
      1,
      null,
      10,
    );

    expect(page.items.map(({ teamName }) => teamName)).toEqual([
      "Minimes — étoiles",
      "Benjamins — acros",
      "Poussines — pirates",
    ]);
    expect(page.items[2]).toMatchObject({
      coachName: "Aline Martin",
      coachRole: "COACH",
      coachTeams: [
        { name: "Anciennes — archives", deactivated: true },
        { name: "Benjamins — acros", deactivated: false },
        { name: "Poussines — pirates", deactivated: false },
      ],
    });
    expect(page.items[2]?.lines).toEqual([
      {
        id: expect.any(String),
        variantId: variant.id,
        quantity: 2,
        returnedQty: null,
        removedAt: null,
        articleModelName: "Short d'exemple",
        label: "7 ans",
      },
    ]);
  });

  test("orders tied lines by list rank, then label, as the other screens do", async () => {
    const coach = await createUser("Aline Martin");
    const model = await db.articleModel.create({
      data: { name: "Zorro d'exemple", categoryId: startingCategoryIds.BOTTOM },
    });
    const variant = (data: NonNullable<Parameters<typeof createVariant>[1]>) =>
      createVariant(db, { articleModelId: model.id, sortOrder: 0, ...data });
    const seven = await variant({ sizeType: "AGE", sizeValue: "7" });
    const ten = await variant({ sizeType: "AGE", sizeValue: "10" });
    const child = await variant({
      sizeType: "ONE_SIZE",
      sizeValue: "CHILD",
    });
    const adult = await variant({
      sizeType: "ONE_SIZE",
      sizeValue: "ADULT",
    });
    const reservation = await createReservation(db, coach.id, {
      lines: [ten, child, seven, adult].map(({ id: variantId }) => ({
        variantId,
        quantity: 1,
      })),
    });

    const listed = await readAdminReservation(db, reservation.id);

    expect(listed?.lines.map(({ label }) => label)).toEqual([
      "TU adulte",
      "TU enfant",
      "7 ans",
      "10 ans",
    ]);
  });

  test("filters by status", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 9 });
    const reserved = await createReservation(db, coach.id, {
      teamName: "Poussines — pirates",
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const checkedOut = await createReservation(db, coach.id, {
      teamName: "Benjamins — acros",
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    await checkOut({
      reservationId: checkedOut.id,
      adminId: admin.id,
      version: await versionOf(checkedOut.id),
    });

    const idsOf = async (status: "RESERVED" | "CHECKED_OUT" | null) =>
      (
        await readAdminReservationsPages(
          db,
          parseAdminReservationFilters({
            status: status === null ? "all" : status,
          }),
          1,
          null,
          10,
        )
      ).items.map(({ id }) => id);

    expect(await idsOf("RESERVED")).toEqual([reserved.id]);
    expect(await idsOf("CHECKED_OUT")).toEqual([checkedOut.id]);
    expect(await idsOf(null)).toHaveLength(2);
  });

  test("searches by coach, team or article, ignoring case", async () => {
    const aline = await createUser("Aline Martin");
    const bruno = await createUser("Bruno Petit");
    const model = await db.articleModel.create({
      data: {
        name: "Tutu étoilé",
        categoryId: startingCategoryIds.DRESS_JUMPSUIT,
      },
    });
    const variant = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "8",
      totalQty: 9,
    });
    const alines = await createReservation(db, aline.id, {
      teamName: "Poussines — pirates",
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const brunos = await createReservation(db, bruno.id, {
      teamName: "Minimes — étoiles",
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    // An article the coach removed: the handout will never ask for it, so a
    // search for its name must not bring the team back.
    const camille = await createUser("Camille Roux");
    const removedModel = await db.articleModel.create({
      data: {
        name: "Tutu rose",
        categoryId: startingCategoryIds.DRESS_JUMPSUIT,
      },
    });
    const removedVariant = await createVariant(db, {
      articleModelId: removedModel.id,
      sizeValue: "6",
      totalQty: 2,
    });
    const camilles = await createReservation(db, camille.id, {
      teamName: "Cadettes — jungle",
      lines: [{ variantId: removedVariant.id, quantity: 1 }],
    });
    await db.reservationLine.updateMany({
      where: { reservationId: camilles.id },
      data: { removedAt: new Date() },
    });

    const idsFor = async (search: string) =>
      (
        await readAdminReservationsPages(
          db,
          parseAdminReservationFilters({ status: "all", q: search }),
          1,
          null,
          10,
        )
      ).items.map(({ id }) => id);

    expect(await idsFor("aline")).toEqual([alines.id]);
    expect(await idsFor("PIRATES")).toEqual([alines.id]);
    expect(new Set(await idsFor("tutu"))).toEqual(
      new Set([alines.id, brunos.id]),
    );
    expect(await idsFor("tutu rose")).toEqual([]);
    expect(await idsFor("inconnu")).toEqual([]);
  });

  test("reads one reservation for the handout, and no page for an unknown id", async () => {
    const coach = await createUser("Aline Martin");
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      teamName: "Poussines — pirates",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });

    const read = await readAdminReservation(db, reservation.id);

    expect(read).toMatchObject({
      id: reservation.id,
      status: "RESERVED",
      teamName: "Poussines — pirates",
      coachId: coach.id,
      coachName: "Aline Martin",
      coachRole: "COACH",
      coachTeams: [
        {
          id: expect.any(String),
          name: "Poussines — pirates",
          deactivated: false,
        },
      ],
      checkedOutAt: null,
      checkedOutByName: null,
      // The version the handout screen sends back with a checkout.
      updatedAt: expect.any(Date),
    });
    expect(read?.lines).toHaveLength(1);
    expect(await readAdminReservation(db, randomUUID())).toBeNull();
  });
});

describe("checking out", () => {
  test("records the date and the admin, and keeps the stock held", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });

    const result = await checkOut({
      reservationId: reservation.id,
      adminId: admin.id,
      version: await versionOf(reservation.id),
    });

    expect(result).toEqual({ status: "checked-out" });
    const row = await reservationOf(reservation.id);
    expect(row.status).toBe("CHECKED_OUT");
    expect(row.checkedOutAt).toEqual(expect.any(Date));
    expect(row.checkedOutById).toBe(admin.id);
    expect(await availableOf(variant.id)).toBe(3);
    const read = await readAdminReservation(db, reservation.id);
    expect(read?.checkedOutByName).toBe("Admin Exemple");
  });

  test("a second checkout changes nothing, not even the date or the admin", async () => {
    const coach = await createUser("Aline Martin");
    const first = await createUser("Premier Admin", "ADMIN");
    const second = await createUser("Second Admin", "ADMIN");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 3 }],
    });
    const version = await versionOf(reservation.id);
    await checkOut({
      reservationId: reservation.id,
      adminId: first.id,
      version,
    });
    const before = await reservationOf(reservation.id);
    await new Promise((resolve) => setTimeout(resolve, 20));

    const again = await checkOut({
      reservationId: reservation.id,
      adminId: second.id,
      version,
    });

    expect(again).toEqual({ status: "not-reserved" });
    const after = await reservationOf(reservation.id);
    expect(after.checkedOutAt).toEqual(before.checkedOutAt);
    expect(after.checkedOutById).toBe(first.id);
    expect(after.updatedAt).toEqual(before.updatedAt);
  });

  test("an unknown reservation says not found", async () => {
    const admin = await createUser("Admin Exemple", "ADMIN");

    expect(
      await checkOut({
        reservationId: randomUUID(),
        adminId: admin.id,
        version: new Date().toISOString(),
      }),
    ).toEqual({ status: "not-found" });
  });

  test("refuses a reservation that is no longer RESERVED, even with the version it was read at", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    // The version the admin's page showed, read before the cancellation
    // moved both the status and the clock: the status names the refusal.
    const version = await versionOf(reservation.id);
    await cancel({ reservationId: reservation.id });

    const results: CheckOutReservationResult[] = [
      await checkOut({
        reservationId: reservation.id,
        adminId: admin.id,
        version,
      }),
    ];

    expect(results).toEqual([{ status: "not-reserved" }]);
    expect((await reservationOf(reservation.id)).status).toBe("CANCELLED");
  });

  test("refuses a stale page: the coach's line change after the handout was read checks nothing out", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    // What the admin's page showed, read before the coach changed a line.
    const read = await readAdminReservation(db, reservation.id);
    if (!read) {
      throw new Error("the reservation needs its read");
    }
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs its line");
    }

    // The coach lowers the line's quantity after the page was read, as their
    // own screen does: the reservation stays RESERVED and its clock moves.
    await db.$transaction((tx) =>
      changeMyReservationLine(tx, {
        coachId: coach.id,
        reservationId: reservation.id,
        lineId: line.id,
        quantity: 1,
      }),
    );

    const result = await checkOut({
      reservationId: reservation.id,
      adminId: admin.id,
      version: read.updatedAt.toISOString(),
    });

    expect(result).toEqual({ status: "stale" });
    // Nothing was checked out: the old page's quantity would have made the
    // return count pieces the coach never took.
    const row = await reservationOf(reservation.id);
    expect(row.status).toBe("RESERVED");
    expect(row.checkedOutAt).toBeNull();
    expect(row.checkedOutById).toBeNull();
    // The lowered quantity's stock is back, and the checkout holds nothing.
    expect(await availableOf(variant.id)).toBe(4);
    // The page the admin reloads carries the new version, and that one
    // checks out.
    expect(
      await checkOut({
        reservationId: reservation.id,
        adminId: admin.id,
        version: await versionOf(reservation.id),
      }),
    ).toEqual({ status: "checked-out" });
  });

  test("checks out on a connection whose TimeZone is not UTC", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const version = await versionOf(reservation.id);

    // The version must name the same instant whatever the connection's
    // TimeZone: a session set to Paris must not shift the comparison and
    // answer stale to a checkout the page still allows.
    const result = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL TimeZone = 'Europe/Paris'`;
      return checkOutReservation(tx, {
        reservationId: reservation.id,
        adminId: admin.id,
        version,
      });
    });

    expect(result).toEqual({ status: "checked-out" });
    expect((await reservationOf(reservation.id)).status).toBe("CHECKED_OUT");
    expect(await availableOf(variant.id)).toBe(3);
  });
});

describe("cancelling", () => {
  test("puts the open lines' stock back and keeps the lines in the history", async () => {
    const coach = await createUser("Aline Martin");
    const first = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const second = await createVariant(db, { sizeValue: "XS", totalQty: 3 });
    const reservation = await createReservation(db, coach.id, {
      lines: [
        { variantId: first.id, quantity: 2 },
        { variantId: second.id, quantity: 1 },
      ],
    });

    const result = await cancel({ reservationId: reservation.id });

    expect(result).toEqual({ status: "cancelled" });
    const row = await reservationOf(reservation.id);
    expect(row.status).toBe("CANCELLED");
    expect(row.cancelledAt).toEqual(expect.any(Date));
    expect(await availableOf(first.id)).toBe(5);
    expect(await availableOf(second.id)).toBe(3);
    const lines = await linesOf(reservation.id);
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line.removedAt).toBeNull();
    }
  });

  test("does not put back the stock of an already removed line", async () => {
    const coach = await createUser("Aline Martin");
    const first = await createVariant(db, { sizeValue: "M", totalQty: 4 });
    const second = await createVariant(db, { sizeValue: "L", totalQty: 4 });
    const reservation = await createReservation(db, coach.id, {
      lines: [
        { variantId: first.id, quantity: 1 },
        { variantId: second.id, quantity: 2 },
      ],
    });
    const lines = await linesOf(reservation.id);
    const removed = lines.find(({ variantId }) => variantId === first.id);
    if (!removed) {
      throw new Error("the reservation needs its first line");
    }
    await db.reservationLine.update({
      where: { id: removed.id },
      data: { removedAt: new Date() },
    });
    await db.variant.update({
      where: { id: first.id },
      data: { availableQty: { increment: removed.quantity } },
    });

    await cancel({ reservationId: reservation.id });

    expect(await availableOf(first.id)).toBe(4);
    expect(await availableOf(second.id)).toBe(4);
  });

  test("a second cancel changes nothing", async () => {
    const coach = await createUser("Aline Martin");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 3 }],
    });

    const first = await cancel({ reservationId: reservation.id });
    const second = await cancel({ reservationId: reservation.id });

    expect(first).toEqual({ status: "cancelled" });
    expect(second).toEqual({ status: "not-reserved" });
    expect(await availableOf(variant.id)).toBe(5);
  });

  test("cancels a checked-out reservation only by refusing it", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    await checkOut({
      reservationId: reservation.id,
      adminId: admin.id,
      version: await versionOf(reservation.id),
    });

    const result: CancelReservationResult = await cancel({
      reservationId: reservation.id,
    });

    expect(result).toEqual({ status: "not-reserved" });
    expect((await reservationOf(reservation.id)).status).toBe("CHECKED_OUT");
    // The checkout still holds the stock: only a return releases it.
    expect(await availableOf(variant.id)).toBe(3);
  });

  test("an unknown reservation says not found", async () => {
    expect(await cancel({ reservationId: randomUUID() })).toEqual({
      status: "not-found",
    });
  });

  test("works even once booking is closed", async () => {
    const coach = await createUser("Aline Martin");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(Date.now() - 7_200_000),
        closesAt: new Date(Date.now() - 3_600_000),
      },
    });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });

    expect(await cancel({ reservationId: reservation.id })).toEqual({
      status: "cancelled",
    });
    expect(await availableOf(variant.id)).toBe(5);
  });
});

describe("the admin reservations list pages", () => {
  test("reads two reservations at a time, newest first, without a duplicate", async () => {
    const coach = await createUser("Aline Martin");
    for (const name of ["Équipe A", "Équipe B", "Équipe C"]) {
      await createReservation(db, coach.id, { teamName: name });
    }

    const filters = parseAdminReservationFilters({ status: "all" });
    const first = await readAdminReservationsPages(db, filters, 1, null, 2);
    expect(first.items).toHaveLength(2);
    const cursor = decodePageCursor(first.nextCursor, 1);
    expect(cursor).not.toBeNull();

    const second = await readAdminReservationsPages(db, filters, 1, cursor, 2);
    expect(second.items).toHaveLength(1);
    const downloaded = [...first.items, ...second.items].map(({ id }) => id);
    expect(new Set(downloaded).size).toBe(3);
    expect(new Set(downloaded)).toEqual(
      new Set(
        (await db.reservation.findMany({ select: { id: true } })).map(
          ({ id }) => id,
        ),
      ),
    );
  });

  test("pages every reservation once on a connection whose TimeZone is not UTC", async () => {
    const coach = await createUser("Aline Martin");
    const reservations = [];
    for (const [index, teamName] of [
      "Équipe A",
      "Équipe B",
      "Équipe C",
    ].entries()) {
      const reservation = await createReservation(db, coach.id, { teamName });
      await db.reservation.update({
        where: { id: reservation.id },
        data: {
          createdAt: new Date(Date.UTC(2026, 0, 1, 10, -index * 10)),
        },
      });
      reservations.push(reservation);
    }
    const filters = parseAdminReservationFilters({ status: "all" });

    // The cursor must name the same instant whatever the connection's
    // TimeZone: a session set to Paris must not shift the comparison and
    // skip a reservation between two pages.
    const { downloaded, firstPageCursor } = await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL TimeZone = 'Europe/Paris'`;
        const ids: string[] = [];
        let cursor: PageCursor | null = null;
        let firstPageCursor: PageCursor | null = null;
        do {
          const page = await readAdminReservationsPages(
            tx,
            filters,
            1,
            cursor,
            2,
          );
          ids.push(...page.items.map(({ id }) => id));
          cursor = decodePageCursor(page.nextCursor, 1);
          firstPageCursor ??= cursor;
        } while (cursor !== null);
        return { downloaded: ids, firstPageCursor };
      },
    );

    expect(downloaded).toHaveLength(reservations.length);
    expect(new Set(downloaded)).toEqual(
      new Set(reservations.map(({ id }) => id)),
    );
    expect(firstPageCursor?.key[0]).toEqual(
      new Date(Date.UTC(2026, 0, 1, 9, 50)),
    );
  });

  test("filters by status, team and search", async () => {
    const aline = await createUser("Aline Martin");
    const bruno = await createUser("Bruno Petit");
    const first = await createReservation(db, aline.id, {
      teamName: "Poussines pirates",
    });
    const second = await createReservation(db, bruno.id, {
      teamName: "Benjamins acros",
    });
    await db.reservation.update({
      where: { id: second.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
      },
    });
    const team = await db.team.findFirstOrThrow({
      where: { name: "Poussines pirates" },
    });

    const cancelled = await readAdminReservationsPages(
      db,
      parseAdminReservationFilters({ status: "CANCELLED" }),
    );
    expect(cancelled.items.map(({ id }) => id)).toEqual([second.id]);

    const ofTeam = await readAdminReservationsPages(
      db,
      parseAdminReservationFilters({ status: "all", team: team.id }),
    );
    expect(ofTeam.items.map(({ id }) => id)).toEqual([first.id]);

    const search = await readAdminReservationsPages(
      db,
      parseAdminReservationFilters({ status: "all", q: "bruno" }),
    );
    expect(search.items.map(({ id }) => id)).toEqual([second.id]);
  });

  test("searches names without their accents, as the other lists do", async () => {
    const coach = await createUser("Éléonore Dupré");
    const model = await createArticleModel(db, { name: "Tutu étoilé" });
    const variant = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
      totalQty: 2,
    });
    const reservation = await createReservation(db, coach.id, {
      teamName: "Poussines étoilées",
      lines: [{ variantId: variant.id, quantity: 1 }],
    });

    for (const q of ["eleonore", "etoilees", "tutu etoile"]) {
      const found = await readAdminReservationsPages(
        db,
        parseAdminReservationFilters({ status: "all", q }),
      );
      expect(
        found.items.map(({ id }) => id),
        q,
      ).toEqual([reservation.id]);
    }
  });
});

describe("the admin reservations counts", () => {
  test("counts every status, following the search and team, never the status filter", async () => {
    const aline = await createUser("Aline Martin");
    const bruno = await createUser("Bruno Petit");
    const admin = await createUser("Admin Exemple", "ADMIN");
    await createReservation(db, aline.id, {
      teamName: "Poussines pirates",
    });
    const acros = await createReservation(db, aline.id, {
      teamName: "Benjamins acros",
    });
    await createReservation(db, bruno.id, {
      teamName: "Minimes étoiles",
    });
    await db.reservation.update({
      where: { id: acros.id },
      data: {
        status: "CHECKED_OUT",
        checkedOutAt: new Date(),
        checkedOutById: admin.id,
      },
    });
    const team = await db.team.findFirstOrThrow({
      where: { name: "Minimes étoiles" },
    });

    // The status filter is the chip that was chosen: it never hides the other
    // chips' counts.
    expect(
      await countAdminReservations(
        db,
        parseAdminReservationFilters({ status: "RESERVED" }),
      ),
    ).toEqual({
      RESERVED: 2,
      CHECKED_OUT: 1,
      RETURNED: 0,
      CANCELLED: 0,
    });

    expect(
      await countAdminReservations(
        db,
        parseAdminReservationFilters({ status: "all", q: "aline" }),
      ),
    ).toEqual({
      RESERVED: 1,
      CHECKED_OUT: 1,
      RETURNED: 0,
      CANCELLED: 0,
    });

    expect(
      await countAdminReservations(
        db,
        parseAdminReservationFilters({ status: "all", team: team.id }),
      ),
    ).toEqual({
      RESERVED: 1,
      CHECKED_OUT: 0,
      RETURNED: 0,
      CANCELLED: 0,
    });

    expect(
      await countAdminReservations(
        db,
        parseAdminReservationFilters({ status: "all", q: "inconnu" }),
      ),
    ).toEqual({
      RESERVED: 0,
      CHECKED_OUT: 0,
      RETURNED: 0,
      CANCELLED: 0,
    });
  });
});
