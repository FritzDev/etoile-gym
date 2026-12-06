// The French words of the photo screens. The app is in French; identifiers and
// database values stay English (CLAUDE.md, "Language").
import type {
  PhotoRefusal,
  RemovePhotoResult,
  UploadPhotoResult,
} from "@/lib/photos/action-results";
import { maxUploadBytes } from "@/lib/photos/limits";

export const personNotice =
  "Aucune photo ne doit montrer une personne. Cadrez le costume seul.";

export const photoFormatsNotice = `JPEG, PNG, WebP ou AVIF, ${Math.round(
  maxUploadBytes / (1024 * 1024),
)} Mo maximum.`;

export const photoTooLargeMessage = `La photo doit faire ${Math.round(
  maxUploadBytes / (1024 * 1024),
)} Mo maximum.`;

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
  "not-found": "Ce costume est introuvable.",
  "no-photo": "Ce costume n’a pas de photo.",
  "signed-out": "Votre session a pris fin. Reconnectez-vous.",
  forbidden: "Vous n’avez plus accès à cette page.",
};

export function photoRefusalMessage(status: PhotoRefusalStatus) {
  return refusals[status];
}
