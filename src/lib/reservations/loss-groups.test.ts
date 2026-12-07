import { describe, expect, test } from "vitest";
import {
  groupLossesByCostume,
  groupLossesByTeam,
} from "@/lib/reservations/loss-groups";
import type { LossPageItem } from "@/lib/reservations/returns";

function line(overrides: {
  id: string;
  costumeModelName: string;
  costumeModelId?: string;
  label?: string;
  missingQty?: number;
  teamName?: string;
  teamId?: string;
}): LossPageItem {
  const quantity = 2;
  const missingQty = overrides.missingQty ?? 1;
  const costumeModelId = overrides.costumeModelId ?? overrides.costumeModelName;
  const teamName = overrides.teamName ?? "Poussines";
  const teamId = overrides.teamId ?? teamName;
  return {
    id: overrides.id,
    lineId: overrides.id,
    reservationId: `reservation-${teamId}`,
    teamId,
    teamName,
    coachName: "Camille Exemple",
    returnedAt: new Date("2026-06-01T10:00:00.000Z"),
    returnedByName: "Dominique Exemple",
    costumeModelId,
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

  test("keeps two models that share a name as two cards", () => {
    const groups = groupLossesByCostume([
      line({
        id: "1",
        costumeModelName: "Tutus rouges",
        costumeModelId: "model-one",
        label: "8 ans",
      }),
      line({
        id: "2",
        costumeModelName: "Tutus rouges",
        costumeModelId: "model-two",
        label: "10 ans",
        missingQty: 2,
      }),
    ]);

    expect(groups.map(({ costumeModelId }) => costumeModelId)).toEqual([
      "model-one",
      "model-two",
    ]);
    expect(groups.map(({ missingQty }) => missingQty)).toEqual([1, 2]);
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

  test("keeps two teams that share a name as two rows", () => {
    const groups = groupLossesByTeam([
      line({
        id: "1",
        costumeModelName: "Tutus rouges",
        teamName: "Poussines",
        teamId: "team-one",
      }),
      line({
        id: "2",
        costumeModelName: "Jupes dorées",
        teamName: "Poussines",
        teamId: "team-two",
        missingQty: 2,
      }),
    ]);

    expect(groups.map(({ teamId }) => teamId)).toEqual([
      "team-one",
      "team-two",
    ]);
    expect(groups.map(({ missingQty }) => missingQty)).toEqual([1, 2]);
  });
});
