// How the losses screen groups its lines: once by costume model, once by team.
// The query already orders the lines by return date, then the way the
// catalogue orders costumes (src/lib/reservations/returns.ts); these groups
// keep their lines in that order and only add what a card says. A card groups
// the loaded lines by identity, not by name: two models can share a name, and
// only an id tells them apart. The list is paginated, so every figure only
// counts the lines it was given.
import type { LossPageItem } from "@/lib/reservations/returns";

export type LossCostumeGroup = {
  costumeModelId: string;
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
    let group = groups.get(line.costumeModelId);
    if (!group) {
      group = {
        costumeModelId: line.costumeModelId,
        costumeModelName: line.costumeModelName,
        labels: [],
        missingQty: 0,
        lines: [],
      };
      groups.set(line.costumeModelId, group);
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
  teamId: string;
  teamName: string;
  missingQty: number;
  lines: LossPageItem[];
};

export function groupLossesByTeam(items: LossPageItem[]): LossTeamGroup[] {
  const groups = new Map<string, LossTeamGroup>();
  for (const line of items) {
    let group = groups.get(line.teamId);
    if (!group) {
      group = {
        teamId: line.teamId,
        teamName: line.teamName,
        missingQty: 0,
        lines: [],
      };
      groups.set(line.teamId, group);
    }
    group.missingQty += line.missingQty;
    group.lines.push(line);
  }
  return [...groups.values()];
}
