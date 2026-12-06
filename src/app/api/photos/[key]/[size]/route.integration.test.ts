// The photo route: access first, then the stored object, with the cache rules
// of decision 032.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/photos/[key]/[size]/route";
import { db } from "@/lib/core/db";
import { parseStorageEnv } from "@/lib/core/env";
import { storageKey } from "@/lib/photos/photo-url";
import { createPhotoStorage, type StorageConfig } from "@/lib/photos/storage";
import {
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../../../../tests/support/empty-database";

const incoming = vi.hoisted(() => ({ cookie: "" }));
const perRequest = new AsyncLocalStorage<string>();
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: perRequest.getStore() ?? incoming.cookie }),
}));

function config(): StorageConfig {
  const env = parseStorageEnv(process.env);
  return {
    endpoint: env.STORAGE_ENDPOINT,
    region: env.STORAGE_REGION,
    bucket: env.STORAGE_BUCKET,
    accessKeyId: env.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
  };
}

const storage = createPhotoStorage(config());

function context(key: string, size: string) {
  return {
    params: Promise.resolve({ key, size }),
  } as unknown as RouteContext<"/api/photos/[key]/[size]">;
}

async function signedIn() {
  incoming.cookie = "";
  const user = await createAccount({ role: "COACH" });
  const response = await sendSignIn(user.email, user.password, {
    ip: `198.22.0.${Math.floor(Math.random() * 250) + 1}`,
  });
  incoming.cookie = cookieOf(response);
}

beforeEach(async () => {
  incoming.cookie = "";
  await emptyDatabase(db);
});

describe("the photo route", () => {
  test("serves a stored photo only to a signed-in account", async () => {
    const key = randomUUID();
    const body = new TextEncoder().encode("photo");
    await storage.put(storageKey(key, "thumb"), body, "image/webp");

    const refused = await GET(
      new Request("http://localhost"),
      context(key, "thumb"),
    );
    expect(refused.status).toBe(404);
    expect(refused.headers.get("Cache-Control")).toBe("no-store");

    await signedIn();
    const answer = await GET(
      new Request("http://localhost"),
      context(key, "thumb"),
    );
    expect(answer.status).toBe(200);
    expect(answer.headers.get("Content-Type")).toBe("image/webp");
    expect(answer.headers.get("Cache-Control")).toBe(
      "private, max-age=31536000, immutable",
    );
    expect(answer.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(body);
  });

  test("answers 404 without caching for a missing or invalid photo", async () => {
    await signedIn();

    for (const [key, size] of [
      [randomUUID(), "thumb"],
      ["not-a-uuid", "thumb"],
      [randomUUID(), "original"],
    ] as const) {
      const answer = await GET(
        new Request("http://localhost"),
        context(key, size),
      );
      expect(answer.status).toBe(404);
      expect(answer.headers.get("Cache-Control")).toBe("no-store");
    }
  });
});
