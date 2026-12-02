// The reservation engine: confirming a basket ("Stock rules" in
// docs/TECHNICAL_PLAN.md; docs/DECISIONS.md, 005, 006, 007 and 028). Server
// only. The Server Action checks the session, the role and validates the input
// before calling this function, and wraps it in one transaction (stock rule 3).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { SizeType } from "@/generated/prisma/enums";
import {
  type BookingWindowStatus,
  bookingWindowStatus,
} from "@/lib/booking/booking-window";
import { sortColours } from "@/lib/catalogue/colors";
import { joinColourNames, toVariantLabel } from "@/lib/catalogue/sizes";
import {
  type BasketLineInput,
  type LineOutcome,
  storedConfirmationSchema,
} from "@/lib/reservations/confirmation-schemas";

type Client = PrismaClient | Prisma.TransactionClient;

export type ConfirmBasketOutcome =
  // At least one line was booked: the reservation exists, with its answer.
  | { status: "booked"; reservationId: string; lines: LineOutcome[] }
  // The same submission id had already booked: the stored answer again.
  | { status: "already-booked"; reservationId: string; lines: LineOutcome[] }
  // No line could be booked: nothing is stored and nothing changed.
  | { status: "nothing-booked"; lines: LineOutcome[] }
  // New reservations are time-boxed: outside the window nothing is booked,
  // for admins too. The window is the one the screens show the state of.
  | { status: "window-closed"; window: BookingWindowStatus }
  // The team is unknown, deactivated, or not one of the coach's teams:
  // nothing is booked and no stock changes (docs/DECISIONS.md, 034).
  | { status: "team-unavailable" };

// Byte order, the same for every confirmation: localeCompare would follow the
// server's locale instead (stock rule 4 needs one order, not a nice one).
const byVariantId = (a: BasketLineInput, b: BasketLineInput) =>
  a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0;

export async function confirmBasket(
  client: Client,
  {
    coachId,
    teamId,
    submissionId,
    lines,
  }: {
    // The signed-in account that books: no caller takes it from the input.
    coachId: string;
    teamId: string;
    submissionId: string;
    lines: BasketLineInput[];
  },
): Promise<ConfirmBasketOutcome> {
  // Two identical calls wait for each other before either touches stock, so
  // the second can never answer that everything is short because the first
  // took it (docs/DECISIONS.md, 028). The lock goes with the transaction and
  // needs no key of its own: it is hashed from the coach and the submission id.
  // $executeRaw, not $queryRaw: the lock returns void, which no reader can
  // deserialize, and the command reads nothing anyway.
  await client.$executeRaw`
    SELECT pg_advisory_xact_lock(
      hashtextextended(${coachId} || ':' || ${submissionId}::text, 0))`;

  // A repeated submission id books once (stock rule 5): the stored answer of
  // the first reservation comes back, whatever the window says by now.
  const existing = await client.reservation.findUnique({
    where: { coachId_submissionId: { coachId, submissionId } },
    select: { id: true, confirmationResult: true },
  });
  if (existing) {
    const stored = storedConfirmationSchema.safeParse(
      existing.confirmationResult,
    );
    if (!stored.success) {
      throw new Error("The stored confirmation result does not parse");
    }
    return {
      status: "already-booked",
      reservationId: existing.id,
      lines: stored.data.lines,
    };
  }

  // The team must be the coach's own and still active. Its row is locked FOR
  // SHARE, so a deactivation waits for a booking in flight: the reservation
  // takes the name it checked. An unknown, deactivated or foreign team books
  // nothing and touches no stock (docs/DECISIONS.md, 034).
  const [team] = await client.$queryRaw<{ name: string }[]>`
    SELECT "t"."name" AS "name"
    FROM "Team" "t"
    JOIN "_CoachTeams" "ct" ON "ct"."A" = "t"."id"
    WHERE "t"."id" = ${teamId} AND "ct"."B" = ${coachId}
      AND "t"."deactivatedAt" IS NULL
    FOR SHARE OF "t"`;
  if (!team) {
    return { status: "team-unavailable" };
  }

  // The window row is read under lock and stays locked until the transaction
  // ends, so an admin closing booking waits for confirmations in flight.
  const window = await bookingWindowStatus(client, { lock: true });
  if (window.state !== "open") {
    return { status: "window-closed", window };
  }

  // Stock rule 4: one order for every confirmation, by variant id, so
  // simultaneous ones cannot deadlock on the variant rows.
  const ordered = [...lines].sort(byVariantId);
  const outcomes = new Map<string, LineOutcome>();
  for (const line of ordered) {
    outcomes.set(line.variantId, await bookLine(client, line));
  }
  // The answer keeps the basket's own order, not the booking order. Every
  // line has an outcome: the loop above visited each one once.
  const answer = lines.map(
    ({ variantId }) => outcomes.get(variantId) as LineOutcome,
  );

  // Stock rule 3: if no line succeeds, no reservation is created. A submission
  // that booked nothing stores nothing and may be evaluated again (rule 5).
  const booked = ordered.filter(
    (line) => outcomes.get(line.variantId)?.status === "booked",
  );
  if (booked.length === 0) {
    return { status: "nothing-booked", lines: answer };
  }

  const reservation = await client.reservation.create({
    data: {
      coachId,
      teamId,
      // The name at booking time: renaming the team later does not rewrite
      // this reservation's history.
      teamName: team.name,
      submissionId,
      // What this confirmation answered, returned again for the same
      // submission id (stock rule 5). The whole answer is stored — short,
      // archived and not-found lines included — so a later reader sees every
      // line's outcome, not only the booked ones.
      confirmationResult: { lines: answer },
      // Only booked lines become reservation lines: a line that stayed in
      // the basket took no stock.
      lines: {
        create: booked.map(({ variantId, quantity }) => ({
          variantId,
          quantity,
        })),
      },
    },
    select: { id: true },
  });
  return {
    status: "booked",
    reservationId: reservation.id,
    lines: answer,
  };
}

// One line: a conditional decrement that decides, never a read written back
// (stock rules 2 and 3). The model row is locked FOR SHARE before the stock
// update and stays locked until the transaction ends, so archiving the model
// waits, and a booking that waited for another transaction still sees the
// model as it was (docs/DECISIONS.md, 028). The variant row itself is not
// locked, so an admin can raise its stock while a confirmation runs.
async function bookLine(
  client: Client,
  { variantId, quantity }: BasketLineInput,
): Promise<LineOutcome> {
  const [row] = await client.$queryRaw<
    {
      sizeValue: string | null;
      sizeType: SizeType;
      colors: { id: string; name: string; sortOrder: number }[];
      modelArchivedAt: Date | null;
    }[]
  >`
    SELECT "v"."sizeValue" AS "sizeValue", "v"."sizeType" AS "sizeType",
      "m"."archivedAt" AS "modelArchivedAt",
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', "c"."id", 'name', "c"."name", 'sortOrder', "c"."sortOrder"))
        FROM "VariantColor" "vc"
        JOIN "Colour" "c" ON "c"."id" = "vc"."colourId"
        WHERE "vc"."variantId" = "v"."id"
      ), '[]'::jsonb) AS "colors"
    FROM "Variant" "v"
    JOIN "CostumeModel" "m" ON "m"."id" = "v"."costumeModelId"
    WHERE "v"."id" = ${variantId}
    FOR SHARE OF "m"`;
  if (!row) {
    return { status: "not-found", variantId };
  }
  // The screens' order (sort order, French name, id), never the database's
  // collation: the label here must read as it does on the other screens (L25).
  const label =
    row.sizeType === "COLOR"
      ? joinColourNames(sortColours(row.colors).map(({ name }) => name))
      : toVariantLabel({
          sizeType: row.sizeType,
          sizeValue: row.sizeValue,
          colours: [],
        });

  // Each pass is one decision: the update is authoritative, re-checking stock
  // and archive under its own lock, whatever the read above saw.
  for (let attempt = 0; ; attempt += 1) {
    const update = await client.variant.updateMany({
      where: {
        id: variantId,
        availableQty: { gte: quantity },
        archivedAt: null,
        costumeModel: { archivedAt: null },
      },
      data: { availableQty: { decrement: quantity } },
    });
    if (update.count === 1) {
      return { status: "booked", variantId, label, quantity };
    }

    // Not booked: say why, with what is left to try.
    const [left] = await client.$queryRaw<
      { availableQty: number; archivedAt: Date | null }[]
    >`
      SELECT "availableQty", "archivedAt" FROM "Variant" WHERE "id" = ${variantId}`;
    if (!left) {
      return { status: "not-found", variantId };
    }
    if (left.archivedAt !== null || row.modelArchivedAt !== null) {
      return { status: "archived", variantId, label };
    }
    if (left.availableQty >= quantity && attempt < 2) {
      // This re-read is a new statement, so under READ COMMITTED it can see
      // stock an admin added and committed after the failed decrement: a
      // single pass would answer "short" while showing more available than
      // requested, and that answer is stored and replayed. The decrement
      // decides again, a bounded number of times.
      continue;
    }
    return {
      status: "short",
      variantId,
      label,
      requested: quantity,
      // Never more than just below the request: if the attempts are spent the
      // re-read can still show stock that appeared meanwhile, and a short
      // answer must not contradict itself.
      available: Math.min(left.availableQty, quantity - 1),
    };
  }
}
