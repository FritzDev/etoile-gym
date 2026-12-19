// The basket lives on the phone, not in the database: it holds no stock
// (docs/DECISIONS.md, 005). It survives a reload and belongs to one account,
// so a shared phone shows each coach their own.
//
// This module is shared by the browser and the tests. It only manipulates what
// it is given: reading and writing the browser's storage is done through the
// small functions at the end, so a test can supply its own storage.
import { z } from "zod";
import { largestVariantLabelLength } from "@/lib/catalogue/sizes";
import {
  basketLineInputSchema,
  type LineOutcome,
  largestBasketLineCount,
  largestQuantity,
} from "@/lib/reservations/confirmation-schemas";

export { largestBasketLineCount };

// The basket's line adds what it shows offline to the line a confirmation
// accepts, so both agree on the quantity rules and their French messages.
export const basketLineSchema = basketLineInputSchema.extend({
  // What the basket shows when the basket screen is opened offline. The cap
  // follows the longest size label.
  articleModelName: z.string().min(1).max(200),
  label: z.string().min(1).max(largestVariantLabelLength),
});

const teamIdSchema = z.uuid().nullable();
const submissionIdSchema = z.uuid().nullable();

export const basketSchema = z.object({
  lines: z.array(basketLineSchema).max(largestBasketLineCount),
  // The chosen team of the coach. The name is never typed or stored here: the
  // server checks the id and copies the name at booking (decision 034).
  teamId: teamIdSchema,
  // Kept until the confirmation receives an answer (stock rule 5). A reload
  // after a lost connection must retry with the same one.
  submissionId: submissionIdSchema,
});

export type BasketLine = z.infer<typeof basketLineSchema>;
export type Basket = z.infer<typeof basketSchema>;

// The basket screen asks the server about the ids it holds. A basket holds at
// most 100 lines, so a longer list is a broken request, not a bigger basket.
export const basketAvailabilityInputSchema = z.object({
  variantIds: z.array(z.uuid()).max(largestBasketLineCount),
});

export function emptyBasket(): Basket {
  return { lines: [], teamId: null, submissionId: null };
}

// What the browser stored is data from outside: an invalid field falls back to
// its empty value, and an invalid line is dropped alone, so one hand-edited
// line cannot wipe the others or a submission id that prevents double booking.
// Duplicate lines cannot be confirmed, so a hand-edited copy is merged instead
// of refused.
export function parseBasket(value: unknown): Basket {
  if (typeof value !== "object" || value === null) {
    return emptyBasket();
  }
  const stored = value as Record<string, unknown>;
  const lines: BasketLine[] = [];
  if (Array.isArray(stored.lines)) {
    for (const item of stored.lines) {
      if (lines.length >= largestBasketLineCount) {
        break;
      }
      const parsed = basketLineSchema.safeParse(renameLegacyLineKey(item));
      if (parsed.success) {
        lines.push(parsed.data);
      }
    }
  }
  const teamId = teamIdSchema.safeParse(stored.teamId);
  const submissionId = submissionIdSchema.safeParse(stored.submissionId);
  return {
    lines: mergeDuplicateLines(lines),
    teamId: teamId.success ? teamId.data : null,
    submissionId: submissionId.success ? submissionId.data : null,
  };
}

// A basket stored before the costume models became article models holds the
// name of each line under its old key. The key stays readable so that basket is
// not lost, and it is written next to the new one on every save, so the
// previous build, which may still be served after a rollback or in an open
// tab, can read what this one stores (docs/DECISIONS.md, 077).
const legacyArticleModelNameKey = "costumeModelName";

function renameLegacyLineKey(item: unknown): unknown {
  if (
    typeof item !== "object" ||
    item === null ||
    !(legacyArticleModelNameKey in item) ||
    "articleModelName" in item
  ) {
    return item;
  }
  const { [legacyArticleModelNameKey]: name, ...rest } = item as Record<
    string,
    unknown
  >;
  return { ...rest, articleModelName: name };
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
              largestQuantity,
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
            quantity: Math.min(
              stored.quantity + line.quantity,
              largestQuantity,
            ),
          }
        : stored,
    ),
  };
}

// What the basket already holds for one size. A basket has one line per size,
// so the answer is the line's quantity or nothing.
export function basketLineQuantity(basket: Basket, variantId: string): number {
  return (
    basket.lines.find((line) => line.variantId === variantId)?.quantity ?? 0
  );
}

// How many more of one size may be added, from the stock the screen knows:
// what is available minus what the basket already holds. A size whose stock
// dropped below the basket's line offers nothing more.
export function addableQuantity(
  basket: Basket,
  variantId: string,
  availableQty: number,
): number {
  return Math.max(0, availableQty - basketLineQuantity(basket, variantId));
}

// The most a line may be set to when its stock is known. One is the floor: a
// line is removed with the bin, never set to zero.
export function maximumBasketLineQuantity(availableQty: number): number {
  return Math.max(1, availableQty);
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
        ? { ...line, quantity: Math.min(quantity, largestQuantity) }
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

export function setBasketTeamId(basket: Basket, teamId: string | null): Basket {
  return { ...basket, teamId };
}

// What the coach may still book for: a team removed from the coach, or
// deactivated, leaves the basket without a team and the screen asks for
// another one (docs/DECISIONS.md, 034). No team is chosen by default, not even
// with a single team (docs/DECISIONS.md, 068).
export function reconcileBasketTeam(
  basket: Basket,
  availableTeamIds: string[],
): { basket: Basket; cleared: boolean } {
  if (basket.teamId !== null && !availableTeamIds.includes(basket.teamId)) {
    return { basket: { ...basket, teamId: null }, cleared: true };
  }
  return { basket, cleared: false };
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

// What the first answer says each line became: a booked line loses what was
// actually booked and keeps the rest, so an edit made while the answer was lost
// is not dropped; a short line stays with what is left (docs/DECISIONS.md, 006),
// and leaves when nothing is left; archived and unknown sizes cannot be booked
// again. Lines the answer does not mention (the basket was edited while the
// request was lost) stay as they are.
export function applyConfirmation(
  basket: Basket,
  outcomes: LineOutcome[],
): Basket {
  const byVariant = new Map(
    outcomes.map((outcome) => [outcome.variantId, outcome]),
  );
  const lines = basket.lines.flatMap((line): BasketLine[] => {
    const outcome = byVariant.get(line.variantId);
    if (!outcome) {
      return [line];
    }
    if (outcome.status === "booked") {
      const left = line.quantity - outcome.quantity;
      return left > 0 ? [{ ...line, quantity: left }] : [];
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

// The answer applies to what the phone holds now, not to the basket as it was
// when Confirm was tapped: another page may have added a size while the request
// was in flight, and that size must not be overwritten by the older snapshot.
export function applyConfirmationToStoredBasket(
  basket: Basket,
  storage: BasketStorage | null,
  userId: string,
  outcomes: LineOutcome[],
): Basket {
  const current = storage ? readBasket(storage, userId) : basket;
  const updated = basketWithSubmissionId(
    applyConfirmation(current, outcomes),
    null,
  );
  if (storage) {
    writeBasket(storage, userId, updated);
  }
  return updated;
}

// --- Storage -----------------------------------------------------------------

type BasketStorage = Pick<Storage, "getItem" | "setItem">;

// Per account: a phone can be handed from one coach to another.
export function basketStorageKey(userId: string) {
  return `basket:v1:${userId}`;
}

// The shell listens to this event to keep the tab bar's count current without a
// reload. A write in the same tab does not fire the browser's "storage" event.
export const BASKET_CHANGED_EVENT = "basket:changed";

export function readBasket(storage: BasketStorage, userId: string): Basket {
  try {
    const stored = storage.getItem(basketStorageKey(userId));
    return stored === null ? emptyBasket() : parseBasket(JSON.parse(stored));
  } catch {
    // Storage can be blocked, or hold something that is not JSON.
    return emptyBasket();
  }
}

// What is stored: each line also carries its name under the legacy key, for the
// build that may still run beside this one (docs/DECISIONS.md, 077).
export function serialiseBasket(basket: Basket): string {
  return JSON.stringify({
    ...basket,
    lines: basket.lines.map((line) => ({
      ...line,
      [legacyArticleModelNameKey]: line.articleModelName,
    })),
  });
}

export function writeBasket(
  storage: BasketStorage,
  userId: string,
  basket: Basket,
) {
  try {
    storage.setItem(basketStorageKey(userId), serialiseBasket(basket));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(BASKET_CHANGED_EVENT));
    }
  } catch {
    // Storage can be blocked or full: only persistence is lost.
  }
}
