// How the losses screen groups its lines: once by costume model, once by team.
// The query already orders the lines by return date, then the way the
// catalogue orders costumes (src/lib/reservations/returns.ts); these groups
// keep their lines in that order and only add what a card says. A card groups
// the loaded lines by the name it shows, as the board does: the name is what
// an admin reads, and the list is paginated.
import { pieceCount } from "@/lib/catalogue/costume-labels";
import type { LossPageItem } from "@/lib/reservations/returns";

export type LossCostumeGroup = {
  costumeModelName: string;
  // The distinct sizes of the card, in the order the lines came.
  labels: string[];
  missingQty: number;
  lines: LossPageItem[];
};

export function groupLossesByCostume(
  items: LossPageItem[],
): LossCostumeGroup[] {
  const groups = new Map<string, LossCostumeGroup>();
  for (const line of items) {
    let group = groups.get(line.costumeModelName);
    if (!group) {
      group = {
        costumeModelName: line.costumeModelName,
        labels: [],
        missingQty: 0,
        lines: [],
      };
      groups.set(line.costumeModelName, group);
    }
    group.missingQty += line.missingQty;
    if (!group.labels.includes(line.label)) {
      group.labels.push(line.label);
    }
    group.lines.push(line);
  }
  return [...groups.values()];
}

export type LossTeamGroup = {
  teamName: string;
  missingQty: number;
  lines: LossPageItem[];
};

export function groupLossesByTeam(items: LossPageItem[]): LossTeamGroup[] {
  const groups = new Map<string, LossTeamGroup>();
  for (const line of items) {
    let group = groups.get(line.teamName);
    if (!group) {
      group = {
        teamName: line.teamName,
        missingQty: 0,
        lines: [],
      };
      groups.set(line.teamName, group);
    }
    group.missingQty += line.missingQty;
    group.lines.push(line);
  }
  return [...groups.values()];
}

// « Taille S » for one size, « Tailles 6 ans, 8 ans » for several.
export function sizeListLabel(labels: string[]) {
  if (labels.length === 0) {
    return "";
  }
  return `${labels.length === 1 ? "Taille" : "Tailles"} ${labels.join(", ")}`;
}

// « 1 pièce manquante », « 3 pièces manquantes »: the count names the status,
// so its danger tone is never the only sign (docs/DECISIONS.md, 041).
export function missingPiecesLabel(quantity: number) {
  return `${pieceCount(quantity)} manquante${quantity > 1 ? "s" : ""}`;
}

// A team's losses in one sentence: « Tutus rouges · 8 ans (2), Jupes dorées ·
// XS (1) ».
export function teamLossDetail(group: LossTeamGroup) {
  return group.lines
    .map(
      (line) => `${line.costumeModelName} · ${line.label} (${line.missingQty})`,
    )
    .join(", ");
}
