import { describe, expect, test } from "vitest";
import {
  photoKeySchema,
  photoSizeSchema,
  photoUrl,
  storageKey,
} from "@/lib/photos/photo-url";

const key = "018f3c2a-0000-7000-8000-000000000001";

describe("photo keys", () => {
  test("share the key and differ by their size", () => {
    expect(storageKey(key, "thumb")).toBe(`photos/${key}-thumb.webp`);
    expect(storageKey(key, "full")).toBe(`photos/${key}-full.webp`);
  });

  test("reach the app route, never the storage", () => {
    expect(photoUrl(key, "thumb")).toBe(`/api/photos/${key}/thumb`);
    expect(photoUrl(key, "full")).toBe(`/api/photos/${key}/full`);
    expect(photoUrl(key, "full")).not.toContain("http");
  });

  test("accepts only a UUID and the two known sizes", () => {
    expect(photoKeySchema.safeParse(key).success).toBe(true);
    expect(photoKeySchema.safeParse("../../secret").success).toBe(false);
    expect(photoSizeSchema.safeParse("thumb").success).toBe(true);
    expect(photoSizeSchema.safeParse("original").success).toBe(false);
  });
});
