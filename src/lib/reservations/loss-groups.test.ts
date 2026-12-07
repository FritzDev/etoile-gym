import { describe, expect, test } from "vitest";
import {
  groupLossesByCostume,
  groupLossesByTeam,
  missingPiecesLabel,
  sizeListLabel,
  teamLossDetail,
} from "@/lib/reservations/loss-groups";
import type { LossPageItem } from "@/lib/reservations/returns";

function line(overrides: {
  id: string;
  costumeModelName: string;
  label?: string;
  missingQty?: number;
  teamName?: string;
}): LossPageItem {
  const quantity = 2;
  const missingQty = overrides.missingQty ?? 1;
  return {
    id: overrides.id,
    lineId: overrides.id,
    reservationId: `reservation-${overrides.teamName ?? "poussines"}`,
    teamName: overrides.teamName ?? "Poussines",
    coachName: "Camille Exemple",
    returnedAt: new Date("2026-06-01T10:00:00.000Z"),
    returnedByName: "Dominique Exemple",
    costumeModelName: overrides.costumeModelName,
    label: overrides.label ?? "S",
    quantity,
    returnedQty: quantity - missingQty,
    missingQty,
    sortOrder: 0,
  };
}

describe("groupLossesByCostume", () => {
  test("keeps the lines of a costume together, in their order", () => {
    const items = [
      line({ id: "1", costumeModelName: "Tutus rouges", label: "8 ans" }),
      line({ id: "2", costumeModelName: "Jupes dorées", label: "XS" }),
      line({ id: "3", costumeModelName: "Tutus rouges", label: "6 ans" }),
    ];

    const groups = groupLossesByCostume(items);

    expect(
      groups.map(({ costumeModelName, missingQty, labels }) => ({
        costumeModelName,
        missingQty,
        labels,
      })),
    ).toEqual([
      {
        costumeModelName: "Tutus rouges",
        missingQty: 2,
        labels: ["8 ans", "6 ans"],
      },
      { costumeModelName: "Jupes dorées", missingQty: 1, labels: ["XS"] },
    ]);
    expect(groups[0]?.lines.map(({ id }) => id)).toEqual(["1", "3"]);
  });

  test("adds what each line lost, and does not repeat a size", () => {
    const groups = groupLossesByCostume([
      line({ id: "1", costumeModelName: "Tutus rouges", missingQty: 2 }),
      line({ id: "2", costumeModelName: "Tutus rouges", missingQty: 1 }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      missingQty: 3,
      labels: ["S"],
    });
  });
});

describe("groupLossesByTeam", () => {
  test("keeps each team's lines together", () => {
    const items = [
      line({
        id: "1",
        costumeModelName: "Tutus rouges",
        teamName: "Poussines",
      }),
      line({ id: "2", costumeModelName: "Jupes dorées", teamName: "Minimes" }),
      line({ id: "3", costumeModelName: "Chemises", teamName: "Poussines" }),
    ];

    const groups = groupLossesByTeam(items);

    expect(
      groups.map(({ teamName, missingQty, lines }) => ({
        teamName,
        missingQty,
        ids: lines.map(({ id }) => id),
      })),
    ).toEqual([
      { teamName: "Poussines", missingQty: 2, ids: ["1", "3"] },
      { teamName: "Minimes", missingQty: 1, ids: ["2"] },
    ]);
  });

  test("writes a team's detail in the order its lines came", () => {
    const [group] = groupLossesByTeam([
      line({
        id: "1",
        costumeModelName: "Tutus rouges",
        label: "8 ans",
        missingQty: 2,
        teamName: "Poussines",
      }),
      line({
        id: "2",
        costumeModelName: "Jupes dorées",
        label: "XS",
        teamName: "Poussines",
      }),
    ]);

    expect(group && teamLossDetail(group)).toBe(
      "Tutus rouges · 8 ans (2), Jupes dorées · XS (1)",
    );
  });
});

describe("the labels", () => {
  test("names one size or several", () => {
    expect(sizeListLabel(["S"])).toBe("Taille S");
    expect(sizeListLabel(["6 ans", "8 ans"])).toBe("Tailles 6 ans, 8 ans");
    expect(sizeListLabel([])).toBe("");
  });

  test("agrees the missing piece with its quantity", () => {
    expect(missingPiecesLabel(1)).toBe("1 pièce manquante");
    expect(missingPiecesLabel(3)).toBe("3 pièces manquantes");
  });
});
