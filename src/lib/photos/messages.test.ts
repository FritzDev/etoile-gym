import { describe, expect, test } from "vitest";
import { maxUploadBytes } from "@/lib/photos/limits";
import {
  type PhotoRefusalStatus,
  photoFormatsNotice,
  photoRefusalMessage,
  photoSavedMessage,
  photoTooLargeMessage,
} from "@/lib/photos/messages";

// The number the screen says, converted back to bytes.
function statedLimitInBytes(message: string) {
  const match = /(\d+(?:,\d+)?) Mo maximum\./.exec(message);
  expect(match).not.toBeNull();
  return Number((match?.[1] ?? "0").replace(",", ".")) * 1024 * 1024;
}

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

  test.each([
    ["the upload help", photoFormatsNotice],
    ["the size refusal", photoTooLargeMessage],
  ])("%s states the real upload limit", (_case, message) => {
    const stated = statedLimitInBytes(message);
    // Never promise more than the server accepts, and stay within the tenth of
    // a MiB that the message can show.
    expect(stated).toBeLessThanOrEqual(maxUploadBytes);
    expect(maxUploadBytes - stated).toBeLessThan(0.1 * 1024 * 1024);
  });
});
