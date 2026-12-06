import { describe, expect, test } from "vitest";
import {
  type PhotoRefusalStatus,
  photoRefusalMessage,
  photoSavedMessage,
} from "@/lib/photos/messages";

const statuses: PhotoRefusalStatus[] = [
  "invalid",
  "failed",
  "not-found",
  "no-photo",
  "signed-out",
  "forbidden",
];

describe("photo messages", () => {
  test.each(statuses)("words the %s refusal", (status) => {
    expect(photoRefusalMessage(status)).toMatch(/\S/);
  });

  test("words the success", () => {
    expect(photoSavedMessage).toBe("Photo enregistrée.");
  });
});
