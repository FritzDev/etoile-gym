// The basket lives on the phone, not in the database: it holds no stock
// (docs/DECISIONS.md, 005). It survives a reload and belongs to one account,
// so a shared phone shows each coach their own.
//
// This module is shared by the browser and the tests. It only manipulates what
// it is given: reading and writing the browser's storage is done through the
// small functions at the end, so a test can supply its own storage.
import { z } from "zod";
import type { LineOutcome } from "@/lib/reservations/confirmation-schemas";

// PostgreSQL stores quantities as int4: a larger number would fail the write.
const largestInteger = 2_147_483_647;
// The confirmation refuses more lines than this, so the basket never holds more.
export const largestBasketLineCount = 100;

export const basketLineSchema = z.object({
  variantId: z.uuid(),
  // What the basket shows when the basket screen is opened offline.
  costumeModelName: z.string().min(1).max(200),
  label: z.string().min(1).max(50),
  quantity: z.number().int().min(1).max(largestInteger),
});

export const basketSchema = z.object({
  lines: z.array(basketLineSchema).max(largestBasketLineCount),
  teamName: z.string().max(100),
  // Kept until the confirmation receives an answer (stock rule 5). A reload
  // after a lost connection must retry with the same one.
  submissionId: z.uuid().nullable(),
});

export type BasketLine = z.infer<typeof basketLineSchema>;
export type Basket = z.infer<typeof basketSchema>;

// The basket screen asks the server about the ids it holds. A basket holds at
// most 100 lines, so a longer list is a broken request, not a bigger basket.
export const basketAvailabilityInputSchema = z.object({
  variantIds: z.array(z.uuid()).max(100),
});

export function emptyBasket(): Basket {
  return { lines: [], teamName: "", submissionId: null };
}

// What the browser stored is data from outside: anything unexpected falls back
// to an empty basket rather than breaking the screen. Duplicate lines cannot be
// confirmed, so a hand-edited copy is merged instead of refused.
export function parseBasket(value: unknown): Basket {
  const parsed = basketSchema.safeParse(value);
  if (!parsed.success) {
    return emptyBasket();
  }
  return { ...parsed.data, lines: mergeDuplicateLines(parsed.data.lines) };
}

function mergeDuplicateLines(lines: BasketLine[]): BasketLine[] {
  const byVariant = new Map<string, BasketLine>();
  for (const line of lines) {
    const existing = byVariant.get(line.variantId);
    byVariant.set(
      line.variantId,
      existing
        ? {
            ...line,
            quantity: Math.min(
              existing.quantity + line.quantity,
              largestInteger,
            ),
          }
        : line,
    );
  }
  return [...byVariant.values()];
}

// Adding the same size twice adds the quantities: the coach sees one line per
// size, which is what confirmation accepts.
export function addBasketLine(basket: Basket, line: BasketLine): Basket {
  const existing = basket.lines.find(
    (stored) => stored.variantId === line.variantId,
  );
  if (!existing) {
    if (basket.lines.length >= largestBasketLineCount) {
      return basket;
    }
    return { ...basket, lines: [...basket.lines, line] };
  }
  return {
    ...basket,
    lines: basket.lines.map((stored) =>
      stored.variantId === line.variantId
        ? {
            ...line,
            quantity: Math.min(stored.quantity + line.quantity, largestInteger),
          }
        : stored,
    ),
  };
}

export function setBasketQuantity(
  basket: Basket,
  variantId: string,
  quantity: number,
): Basket {
  if (!Number.isInteger(quantity) || quantity < 1) {
    return basket;
  }
  return {
    ...basket,
    lines: basket.lines.map((line) =>
      line.variantId === variantId
        ? { ...line, quantity: Math.min(quantity, largestInteger) }
        : line,
    ),
  };
}

export function removeBasketLine(basket: Basket, variantId: string): Basket {
  return {
    ...basket,
    lines: basket.lines.filter((line) => line.variantId !== variantId),
  };
}

export function setBasketTeamName(basket: Basket, teamName: string): Basket {
  return { ...basket, teamName };
}

// The phone creates one submission id per confirmation and keeps it until an
// answer arrives (stock rule 5). Once an answer is applied, lines left in the
// basket go later under a new id.
export function basketWithSubmissionId(
  basket: Basket,
  submissionId: string | null,
): Basket {
  return { ...basket, submissionId };
}

// What the first answer says each line became: booked lines leave the basket;
// a short line stays with what is left (docs/DECISIONS.md, 006), and leaves
// when nothing is left; archived and unknown sizes cannot be booked again.
// Lines the answer does not mention (the basket was edited while the request
// was lost) stay as they are.
export function applyConfirmation(
  basket: Basket,
  outcomes: LineOutcome[],
): Basket {
  const byVariant = new Map(
    outcomes.map((outcome) => [outcome.variantId, outcome]),
  );
  const lines = basket.lines.flatMap((line): BasketLine[] => {
    const outcome = byVariant.get(line.variantId);
    if (!outcome || outcome.status === "booked") {
      return outcome ? [] : [line];
    }
    if (outcome.status === "short") {
      return outcome.available > 0
        ? [{ ...line, quantity: Math.min(line.quantity, outcome.available) }]
        : [];
    }
    return [];
  });
  return { ...basket, lines };
}

// --- Storage -----------------------------------------------------------------

type BasketStorage = Pick<Storage, "getItem" | "setItem">;

// Per account: a phone can be handed from one coach to another.
export function basketStorageKey(userId: string) {
  return `basket:v1:${userId}`;
}

export function readBasket(storage: BasketStorage, userId: string): Basket {
  try {
    const stored = storage.getItem(basketStorageKey(userId));
    return stored === null ? emptyBasket() : parseBasket(JSON.parse(stored));
  } catch {
    // Storage can be blocked, or hold something that is not JSON.
    return emptyBasket();
  }
}

export function writeBasket(
  storage: BasketStorage,
  userId: string,
  basket: Basket,
) {
  try {
    storage.setItem(basketStorageKey(userId), JSON.stringify(basket));
  } catch {
    // Storage can be blocked or full: only persistence is lost.
  }
}
