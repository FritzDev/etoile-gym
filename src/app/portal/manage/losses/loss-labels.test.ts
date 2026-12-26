import { describe, expect, test } from "vitest";
import {
  missingPiecesLabel,
  sizeListLabel,
  teamLossDetail,
} from "@/app/portal/manage/losses/loss-labels";
import type { LossPageItem } from "@/lib/reservations/returns";

function line(overrides: {
  id: string;
  articleModelName: string;
  label?: string;
  missingQty?: number;
  teamName?: string;
}): LossPageItem {
  const quantity = 2;
  const missingQty = overrides.missingQty ?? 1;
  const teamName = overrides.teamName ?? "Poussines";
  return {
    id: overrides.id,
    lineId: overrides.id,
    reservationId: `reservation-${teamName}`,
    teamId: teamName,
    teamName,
    coachName: "Camille Exemple",
    returnedAt: new Date("2026-06-01T10:00:00.000Z"),
    returnedByName: "Dominique Exemple",
    articleModelId: overrides.articleModelName,
    articleModelName: overrides.articleModelName,
    photoKey: null,
    label: overrides.label ?? "S",
    quantity,
    returnedQty: quantity - missingQty,
    missingQty,
    sortOrder: 0,
  };
}

describe("the labels", () => {
  test("names one size or several", () => {
    expect(sizeListLabel(["S"])).toBe("Taille S");
    expect(sizeListLabel(["6 ans", "8 ans"])).toBe("Tailles 6 ans, 8 ans");
    expect(sizeListLabel(["Rouge", "Bleu"])).toBe("Rouge, Bleu");
    expect(sizeListLabel([])).toBe("");
  });

  test("agrees the missing piece with its quantity", () => {
    expect(missingPiecesLabel(1)).toBe("1 pièce manquante");
    expect(missingPiecesLabel(3)).toBe("3 pièces manquantes");
  });

  test("writes a team's detail in the order its lines came", () => {
    expect(
      teamLossDetail({
        teamId: "team-poussines",
        teamName: "Poussines",
        missingQty: 3,
        lines: [
          line({
            id: "1",
            articleModelName: "Tutus rouges",
            label: "8 ans",
            missingQty: 2,
          }),
          line({
            id: "2",
            articleModelName: "Jupes dorées",
            label: "XS",
            missingQty: 1,
          }),
        ],
      }),
    ).toBe("Tutus rouges · 8 ans (2), Jupes dorées · XS (1)");
  });
});
