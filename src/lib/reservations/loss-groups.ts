// How the losses screen groups its lines: once by article model, once by team.
// The query already orders the lines by return date, then the way the
// catalogue orders articles (src/lib/reservations/returns.ts); these groups
// keep their lines in that order and only add what a card says. A card groups
// the loaded lines by identity, not by name: two models can share a name, and
// only an id tells them apart. The list is paginated, so every figure only
// counts the lines it was given.
import type { LossPageItem } from "@/lib/reservations/returns";

export type LossArticleGroup = {
  articleModelId: string;
  articleModelName: string;
  photoKey: string | null;
  // The distinct sizes of the card, in the order the lines came.
  labels: string[];
  missingQty: number;
  lines: LossPageItem[];
};

export function groupLossesByArticle(
  items: LossPageItem[],
): LossArticleGroup[] {
  const groups = new Map<string, LossArticleGroup>();
  for (const line of items) {
    let group = groups.get(line.articleModelId);
    if (!group) {
      group = {
        articleModelId: line.articleModelId,
        articleModelName: line.articleModelName,
        photoKey: line.photoKey,
        labels: [],
        missingQty: 0,
        lines: [],
      };
      groups.set(line.articleModelId, group);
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
