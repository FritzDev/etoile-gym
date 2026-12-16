// The words the losses screen writes for one line and its groups. Only that
// screen shows them, so they stay in its folder (CLAUDE.md, Layout).
import { pieceCount } from "@/lib/catalogue/costume-labels";
import type { LossTeamGroup } from "@/lib/reservations/loss-groups";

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
