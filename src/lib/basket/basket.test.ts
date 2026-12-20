import { describe, expect, test, vi } from "vitest";
import {
  addableQuantity,
  addBasketLine,
  applyConfirmation,
  applyConfirmationToStoredBasket,
  BASKET_CHANGED_EVENT,
  type Basket,
  basketLineQuantity,
  basketLineSchema,
  basketStorageKey,
  basketWithSubmissionId,
  emptyBasket,
  largestBasketLineCount,
  maximumBasketLineQuantity,
  parseBasket,
  readBasket,
  reconcileBasketTeam,
  removeBasketLine,
  setBasketQuantity,
  setBasketTeamId,
  writeBasket,
} from "@/lib/basket/basket";
import { largestVariantLabelLength } from "@/lib/catalogue/sizes";

const first = "01970000-0000-7000-8000-000000000001";
const second = "01970000-0000-7000-8000-000000000002";
const submission = "01970000-0000-7000-8000-0000000000aa";

const line = (variantId: string, quantity = 1) => ({
  variantId,
  articleModelName: "Tutus d’été",
  label: "7 ans",
  quantity,
});

const teamId = "01970000-0000-7000-8000-0000000000bb";

const basket = (lines = [line(first, 3)]): Basket => ({
  lines,
  teamId,
  submissionId: null,
});

function fakeStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

describe("the basket in memory", () => {
  test("starts empty", () => {
    expect(emptyBasket()).toEqual({
      lines: [],
      teamId: null,
      submissionId: null,
    });
  });

  test("reads only a valid stored basket", () => {
    expect(parseBasket(null)).toEqual(emptyBasket());
    expect(parseBasket({ lines: [] })).toEqual(emptyBasket());
    // A basket stored before teams were a list has no usable team: the coach
    // picks one, and its lines are kept.
    expect(parseBasket({ ...basket(), teamId: undefined })).toEqual({
      ...basket(),
      teamId: null,
    });
    expect(parseBasket({ ...basket(), lines: [line("not-a-uuid")] })).toEqual(
      basket([]),
    );
    expect(parseBasket(basket())).toEqual(basket());
  });

  test("bounds the stored label at the longest a size and colour can derive", () => {
    const longest = {
      ...line(first),
      label: "a".repeat(largestVariantLabelLength),
    };
    expect(basketLineSchema.safeParse(longest).success).toBe(true);
    expect(
      basketLineSchema.safeParse({
        ...line(first),
        label: "a".repeat(largestVariantLabelLength + 1),
      }).success,
    ).toBe(false);
  });

  test("drops one bad stored line but keeps the others and their submission", () => {
    const stored = {
      ...basket([line(first), { ...line(second), quantity: 0 }]),
      submissionId: submission,
    };

    expect(parseBasket(stored)).toEqual({
      ...basket([line(first)]),
      submissionId: submission,
    });
  });

  test("explains a bad quantity in French", () => {
    for (const [quantity, message] of [
      [0, "La quantité doit être supérieure à 0."],
      // AddToBasket reads the field with Number(): an emptied field is 0.
      [Number(""), "La quantité doit être supérieure à 0."],
      [1.5, "La quantité doit être un nombre entier."],
      [Number.NaN, "Saisissez une quantité."],
    ] as const) {
      const parsed = basketLineSchema.safeParse({ ...line(first), quantity });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe(message);
      }
    }
  });

  test("merges two lines of the same size", () => {
    expect(parseBasket(basket([line(first, 2), line(first, 3)])).lines).toEqual(
      [line(first, 5)],
    );
  });

  test("adding a size keeps one line per size", () => {
    expect(addBasketLine(emptyBasket(), line(first)).lines).toEqual([
      line(first),
    ]);
    expect(
      addBasketLine(basket([line(first, 2)]), line(first, 3)).lines,
    ).toEqual([line(first, 5)]);
    expect(
      addBasketLine(basket([line(first, 2)]), line(second, 1)).lines,
    ).toEqual([line(first, 2), line(second, 1)]);
  });

  test("stops at the number of lines a confirmation accepts", () => {
    const many = Array.from({ length: largestBasketLineCount }, (_, index) =>
      line(`01970000-0000-7000-8000-${String(index).padStart(12, "0")}`),
    );
    const full = basket(many);

    expect(
      addBasketLine(full, line("01970000-0000-7000-8000-999999999999")).lines,
    ).toHaveLength(largestBasketLineCount);
  });

  test("counts what the basket already holds for a size", () => {
    expect(basketLineQuantity(basket(), first)).toBe(3);
    expect(basketLineQuantity(basket(), second)).toBe(0);
  });

  test("caps adding at what is available minus what the basket holds", () => {
    expect(addableQuantity(basket([line(first, 3)]), first, 5)).toBe(2);
    // The stock dropped below the line: nothing more may be added.
    expect(addableQuantity(basket([line(first, 3)]), first, 2)).toBe(0);
    expect(addableQuantity(emptyBasket(), first, 0)).toBe(0);
  });

  test("never lets a line fall below one when the stock is known", () => {
    expect(maximumBasketLineQuantity(4)).toBe(4);
    expect(maximumBasketLineQuantity(1)).toBe(1);
    // Zero is reached by removing the line, not by typing in its field.
    expect(maximumBasketLineQuantity(0)).toBe(1);
  });

  test("changes a quantity only to a positive integer", () => {
    expect(setBasketQuantity(basket(), first, 4).lines).toEqual([
      line(first, 4),
    ]);
    expect(setBasketQuantity(basket(), first, 0)).toEqual(basket());
    expect(setBasketQuantity(basket(), first, 1.5)).toEqual(basket());
    expect(setBasketQuantity(basket(), second, 4)).toEqual(basket());
  });

  test("removes a line and keeps the rest", () => {
    expect(
      removeBasketLine(basket([line(first), line(second)]), first).lines,
    ).toEqual([line(second)]);
  });

  test("keeps the team and the submission id", () => {
    expect(setBasketTeamId(basket(), first).teamId).toBe(first);
    expect(setBasketTeamId(basket(), null).teamId).toBeNull();
    expect(basketWithSubmissionId(basket(), submission).submissionId).toBe(
      submission,
    );
    expect(basketWithSubmissionId(basket(), null).submissionId).toBeNull();
  });

  test("keeps a valid team, clears one no longer offered, and chooses none by default", () => {
    expect(reconcileBasketTeam(emptyBasket(), [first, second])).toEqual({
      basket: emptyBasket(),
      cleared: false,
    });
    // A single offered team is still not chosen for the coach.
    expect(reconcileBasketTeam(emptyBasket(), [first])).toEqual({
      basket: emptyBasket(),
      cleared: false,
    });
    expect(reconcileBasketTeam(basket(), [teamId, second])).toEqual({
      basket: basket(),
      cleared: false,
    });
    expect(reconcileBasketTeam(basket(), [teamId])).toEqual({
      basket: basket(),
      cleared: false,
    });
    expect(reconcileBasketTeam(basket(), [second])).toEqual({
      basket: { ...basket(), teamId: null },
      cleared: true,
    });
  });
});

describe("a basket stored before the article rename", () => {
  // The name of a line was stored under "costumeModelName".
  const stored = (name: Record<string, unknown>) => ({
    lines: [{ variantId: first, label: "7 ans", quantity: 2, ...name }],
    teamId,
    submissionId: submission,
  });

  test("is still read, with the name under its new key", () => {
    const parsed = parseBasket(stored({ costumeModelName: "Tutus d’été" }));

    expect(parsed.lines).toEqual([
      {
        variantId: first,
        articleModelName: "Tutus d’été",
        label: "7 ans",
        quantity: 2,
      },
    ]);
    expect(parsed.teamId).toBe(teamId);
    expect(parsed.submissionId).toBe(submission);
  });

  test("is written with both keys, so the previous build can read it", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    store.set(
      basketStorageKey("user-1"),
      JSON.stringify(stored({ costumeModelName: "Tutus d’été" })),
    );

    writeBasket(storage, "user-1", readBasket(storage, "user-1"));

    const written = JSON.parse(store.get(basketStorageKey("user-1")) ?? "{}");
    expect(written.lines).toEqual([
      {
        variantId: first,
        articleModelName: "Tutus d’été",
        costumeModelName: "Tutus d’été",
        label: "7 ans",
        quantity: 2,
      },
    ]);
    expect(parseBasket(written)).toEqual(
      parseBasket(stored({ costumeModelName: "Tutus d’été" })),
    );
  });

  test("keeps the new key when both are present", () => {
    const parsed = parseBasket(
      stored({
        costumeModelName: "Old name",
        articleModelName: "New name",
      }),
    );

    expect(parsed.lines[0]?.articleModelName).toBe("New name");
  });

  test("still drops a line with no name at all", () => {
    expect(parseBasket(stored({})).lines).toEqual([]);
  });
});

describe("what a confirmation leaves in the basket", () => {
  test("booked lines leave, and lines the answer does not name stay", () => {
    const result = applyConfirmation(basket([line(first, 3), line(second)]), [
      {
        status: "booked",
        variantId: first,
        label: "7 ans",
        quantity: 3,
      },
    ]);

    expect(result.lines).toEqual([line(second)]);
  });

  test("a booked line keeps the quantity added while the answer was lost", () => {
    const result = applyConfirmation(basket([line(first, 5)]), [
      {
        status: "booked",
        variantId: first,
        label: "7 ans",
        quantity: 2,
      },
    ]);

    expect(result.lines).toEqual([line(first, 3)]);
  });

  test("a short line stays with what is left", () => {
    const result = applyConfirmation(basket([line(first, 3)]), [
      {
        status: "short",
        variantId: first,
        label: "7 ans",
        requested: 3,
        available: 2,
      },
    ]);

    expect(result.lines).toEqual([line(first, 2)]);
  });

  test("a short line with nothing left leaves the basket", () => {
    const result = applyConfirmation(basket([line(first, 3)]), [
      {
        status: "short",
        variantId: first,
        label: "7 ans",
        requested: 3,
        available: 0,
      },
    ]);

    expect(result.lines).toEqual([]);
  });

  test("an archived or unknown size leaves the basket", () => {
    for (const status of ["archived", "not-found"] as const) {
      const outcome =
        status === "archived"
          ? { status, variantId: first, label: "7 ans" }
          : { status, variantId: first };
      expect(
        applyConfirmation(basket([line(first), line(second)]), [outcome]).lines,
      ).toEqual([line(second)]);
    }
  });
});

describe("the basket on the phone", () => {
  test("one key per account", () => {
    expect(basketStorageKey("coach-1")).toBe("basket:v1:coach-1");
    expect(basketStorageKey("coach-2")).not.toBe(basketStorageKey("coach-1"));
  });

  test("applies an answer to what the phone holds now, not to its older snapshot", () => {
    const storage = fakeStorage();
    const submitted = basketWithSubmissionId(
      basket([line(first, 2)]),
      submission,
    );
    writeBasket(storage, "coach-1", submitted);
    // Another page adds a size while the confirmation's request is in flight.
    writeBasket(storage, "coach-1", {
      ...submitted,
      lines: [...submitted.lines, line(second)],
    });

    const updated = applyConfirmationToStoredBasket(
      submitted,
      storage,
      "coach-1",
      [{ status: "booked", variantId: first, label: "7 ans", quantity: 2 }],
    );

    expect(updated.lines).toEqual([line(second)]);
    expect(updated.submissionId).toBeNull();
    expect(readBasket(storage, "coach-1")).toEqual(updated);
  });

  test("writes and reads a basket back", () => {
    const storage = fakeStorage();

    writeBasket(storage, "coach-1", basket());
    expect(readBasket(storage, "coach-1")).toEqual(basket());
    // Another account on the same phone sees an empty basket.
    expect(readBasket(storage, "coach-2")).toEqual(emptyBasket());
  });

  test("a missing, broken or blocked storage gives an empty basket", () => {
    expect(readBasket(fakeStorage(), "coach-1")).toEqual(emptyBasket());
    expect(
      readBasket(fakeStorage({ "basket:v1:coach-1": "{not json" }), "coach-1"),
    ).toEqual(emptyBasket());
    const blocked = {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
    };
    expect(readBasket(blocked, "coach-1")).toEqual(emptyBasket());
    expect(() => writeBasket(blocked, "coach-1", basket())).not.toThrow();
  });

  test("tells the shell when a basket is written", () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });

    writeBasket(fakeStorage(), "coach-1", basket());

    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    const event = dispatchEvent.mock.calls[0]?.[0] as Event | undefined;
    expect(event).toBeInstanceOf(Event);
    expect(event?.type).toBe(BASKET_CHANGED_EVENT);
    vi.unstubAllGlobals();
  });
});
