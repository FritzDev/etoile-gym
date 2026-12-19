// The French words of the photo screens. The app is in French; identifiers and
// database values stay English (CLAUDE.md, "Language").
import type {
  PhotoRefusal,
  RemovePhotoResult,
  UploadPhotoResult,
} from "@/lib/photos/action-results";
import { maxUploadBytes } from "@/lib/photos/limits";

export const personNotice =
  "Aucune photo ne doit montrer une personne. Cadrez l’article seul.";

// The screens state the size in Mo, with a French comma and only the decimals
// that matter. Rounding up would promise more than the server accepts.
function uploadLimitInMo() {
  return (maxUploadBytes / (1024 * 1024))
    .toFixed(2)
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}

export const photoFormatsNotice = `JPEG, PNG, WebP ou AVIF, ${uploadLimitInMo()} Mo maximum.`;

export const photoTooLargeMessage = `La photo doit faire ${uploadLimitInMo()} Mo maximum.`;

export const photoInvalidMessage = "Ce fichier n’est pas une image valide.";

export const photoUnsupportedMessage =
  "Choisissez une photo JPEG, PNG, WebP ou AVIF.";

export const photoSavedMessage = "Photo enregistrée.";

export const photoRemovedMessage = "Photo supprimée.";

export type PhotoRefusalStatus =
  | PhotoRefusal["status"]
  | Exclude<
      UploadPhotoResult["status"],
      "updated" | "invalid-fields" | "not-found"
    >
  | Exclude<RemovePhotoResult["status"], "removed" | "not-found">
  | "not-found";

const refusals: Record<PhotoRefusalStatus, string> = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found": "Cet article est introuvable.",
  "no-photo": "Cet article n’a pas de photo.",
  "signed-out": "Votre session a pris fin. Reconnectez-vous.",
  forbidden: "Vous n’avez plus accès à cette page.",
};

export function photoRefusalMessage(status: PhotoRefusalStatus) {
  return refusals[status];
}
